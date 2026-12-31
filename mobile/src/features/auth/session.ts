import type { AuthUser } from '@ro-wise/shared';
import { API_BASE, CLIENT_HEADER, CLIENT_HEADER_VALUE } from '@/lib/apiBase';
import { clearRefreshToken, getRefreshToken, loadRefreshToken, saveRefreshToken } from '@/lib/sessionStore';

/** Response shape when the request carries `x-ro-client: mobile`. */
export interface MobileSession {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: AuthUser;
}

/**
 * Exchanges the stored refresh token for a fresh session.
 *
 * Single source for both boot restore and the RTK Query 401 handler. Concurrent
 * callers are coalesced by the caller (baseApi) so the server's replay detection
 * never sees two rotations for the same token.
 */
export async function refreshSession(): Promise<MobileSession | null> {
  const token = getRefreshToken() ?? (await loadRefreshToken());
  if (!token) return null;

  try {
    const response = await fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'content-type': 'application/json',
        [CLIENT_HEADER]: CLIENT_HEADER_VALUE,
      },
      body: JSON.stringify({ refreshToken: token }),
    });

    if (!response.ok) {
      // 401/403 means the token is dead (expired, revoked, replayed). A 5xx is
      // transient — keep the token so the next launch can try again.
      if (response.status === 401 || response.status === 403) await clearRefreshToken();
      return null;
    }

    const body = (await response.json()) as { data: MobileSession };
    await saveRefreshToken(body.data.refreshToken);
    return body.data;
  } catch {
    return null;
  }
}
