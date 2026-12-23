import type { VercelRequest, VercelResponse } from '../../libs/server/src/vercel';
import { authenticateUser, AuthError, supabase } from '../../libs/server/src/auth';
import { isDropboxConfigured, refreshAccessToken } from '../../libs/server/src/dropbox';
import { applyCors } from '../../libs/server/src/cors';
import {
  DROPBOX_IP_LIMIT,
  DROPBOX_LIMIT,
  RateLimiter,
  clientIp,
  tooManyRequests,
} from '../../libs/server/src/rate-limit';
import { report } from '../../libs/server/src/report';

/* Per address before the token check, per account after it (rate-limit.ts). */
const byAddress = new RateLimiter(DROPBOX_IP_LIMIT);
const byUser = new RateLimiter(DROPBOX_LIMIT);

/**
 * Hands the caller a fresh access token for their own Dropbox connection.
 *
 * Doubles as the "is Dropbox connected?" check — 404 means no connection. The
 * client cannot answer that from the database: dropbox_connections has no RLS
 * policy, deliberately.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  /* Before anything else: a preflight from the native shell carries no
     Authorization header, and everything below expects one. */
  if (applyCors(req, res)) return;

  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method not allowed' });
  }

  /* No app, no connection to make or refresh: 501, as Cloudinary answers,
     and nothing to report. */
  if (!isDropboxConfigured()) {
    return res.status(501).json({ message: 'Dropbox is not configured on the server' });
  }

  const ip = clientIp(req.headers, req.socket?.remoteAddress);
  if (!byAddress.allow(ip)) {
    return tooManyRequests(
      res,
      byAddress.retryAfterSeconds(ip),
      'Too many requests. Try again in a minute.'
    );
  }

  try {
    const userId = await authenticateUser(req);

    if (!byUser.allow(userId)) {
      return tooManyRequests(
        res,
        byUser.retryAfterSeconds(userId),
        'Too many Dropbox requests. Try again in a minute.'
      );
    }

    const { data, error } = await supabase
      .from('dropbox_connections')
      .select('refresh_token')
      .eq('user_id', userId)
      .limit(1);

    if (error) throw new Error(`Failed to read Dropbox connection: ${error.message}`);

    const rows = (data || []) as { refresh_token: string }[];
    const connection = rows[0];
    if (!connection) {
      return res.status(404).json({ message: 'Dropbox is not connected' });
    }

    let tokens;
    try {
      tokens = await refreshAccessToken(connection.refresh_token);
    } catch (refreshError) {
      // The user revoked access on Dropbox's side, or the token was rotated.
      // Drop the dead row so the app offers to reconnect instead of retrying.
      console.error('Dropbox refresh failed, clearing connection:', refreshError);
      await report(refreshError, { route: 'dropbox/token', userId, level: 'warning' });
      await supabase.from('dropbox_connections').delete().eq('user_id', userId);
      return res.status(404).json({ message: 'Dropbox session expired. Please reconnect.' });
    }

    return res.status(200).json({
      accessToken: tokens.accessToken,
      expiresIn: tokens.expiresIn ?? null,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Internal server error';
    console.error('Dropbox token error:', error);
    if (!(error instanceof AuthError)) await report(error, { route: 'dropbox/token' });
    return res.status(error instanceof AuthError ? 401 : 500).json({ message });
  }
}
