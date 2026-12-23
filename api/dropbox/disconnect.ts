import type { VercelRequest, VercelResponse } from '../../libs/server/src/vercel';
import { authenticateUser, AuthError, supabase } from '../../libs/server/src/auth';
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

/** Forgets the stored refresh token. Disconnecting has to happen server-side
 *  now that the browser no longer holds one. */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  /* Before anything else: a preflight from the native shell carries no
     Authorization header, and everything below expects one. */
  if (applyCors(req, res)) return;

  if (req.method !== 'POST') {
    return res.status(405).json({ message: 'Method not allowed' });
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

    const { error } = await supabase.from('dropbox_connections').delete().eq('user_id', userId);
    if (error) throw new Error(`Failed to disconnect Dropbox: ${error.message}`);

    return res.status(200).json({ disconnected: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Internal server error';
    console.error('Dropbox disconnect error:', error);
    if (!(error instanceof AuthError)) await report(error, { route: 'dropbox/disconnect' });
    return res.status(error instanceof AuthError ? 401 : 500).json({ message });
  }
}
