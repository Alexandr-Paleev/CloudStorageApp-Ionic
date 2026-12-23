import type { VercelRequest, VercelResponse } from '../../libs/server/src/vercel';
import { authenticateUser, AuthError, supabase } from '../../libs/server/src/auth';
import { getAppUrl } from '../../libs/server/src/app-url';
import { assertSameOrigin, exchangeCode, isDropboxConfigured } from '../../libs/server/src/dropbox';
import { applyCors } from '../../libs/server/src/cors';
import {
  DROPBOX_IP_LIMIT,
  DROPBOX_LIMIT,
  RateLimiter,
  clientIp,
  tooManyRequests,
} from '../../libs/server/src/rate-limit';
import { report } from '../../libs/server/src/report';
import { bodyOf } from '../../libs/server/src/route';

/* Per address before the token check, per account after it (rate-limit.ts). */
const byAddress = new RateLimiter(DROPBOX_IP_LIMIT);
const byUser = new RateLimiter(DROPBOX_LIMIT);

/**
 * Exchanges the OAuth code for tokens and keeps the refresh token here.
 *
 * The browser gets the access token back and nothing else: it is short-lived
 * and needed for direct-to-Dropbox uploads, while the refresh token — the one
 * that would hand an attacker permanent access — never reaches the client.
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

    const { code, codeVerifier, redirectUri } = bodyOf(req);

    if (
      typeof code !== 'string' ||
      !code ||
      typeof codeVerifier !== 'string' ||
      !codeVerifier ||
      typeof redirectUri !== 'string' ||
      !redirectUri
    ) {
      return res.status(400).json({ message: 'code, codeVerifier and redirectUri are required' });
    }

    assertSameOrigin(redirectUri, getAppUrl(req));

    const tokens = await exchangeCode(code, codeVerifier, redirectUri);

    if (!tokens.refreshToken) {
      // Without token_access_type=offline Dropbox returns no refresh token, and
      // the connection would silently die in a few hours.
      return res.status(502).json({ message: 'Dropbox returned no refresh token' });
    }

    const { error } = await supabase.from('dropbox_connections').upsert(
      {
        user_id: userId,
        refresh_token: tokens.refreshToken,
        account_id: tokens.accountId ?? null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    );

    if (error) throw new Error(`Failed to store Dropbox connection: ${error.message}`);

    return res.status(200).json({
      accessToken: tokens.accessToken,
      expiresIn: tokens.expiresIn ?? null,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Internal server error';
    console.error('Dropbox callback error:', error);
    if (!(error instanceof AuthError)) await report(error, { route: 'dropbox/callback' });
    return res.status(error instanceof AuthError ? 401 : 500).json({ message });
  }
}
