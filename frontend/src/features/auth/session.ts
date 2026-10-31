import type { AuthUser } from '@ro-wise/shared';
import { API_BASE } from '@/lib/apiBase';

/**
 * Session transport.
 *
 * The access token lives in memory only (see authSlice). The refresh token lives in
 * an httpOnly cookie that JavaScript cannot read. So after a page reload the only
 * way to learn whether a session exists is to ask the API to refresh it — that is
 * what `fetchSession` does, once, at application boot.
 */

export interface SessionPayload {
  accessToken: string;
  expiresIn: number;
  user: AuthUser;
}

export async function fetchSession(): Promise<SessionPayload | null> {
  try {
    const response = await fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: { accept: 'application/json' },
    });

    if (!response.ok) return null;

    const body = (await response.json()) as { data: SessionPayload };
    return body.data;
  } catch {
    // Network failure is indistinguishable from "no session" to the user, and both
    // mean the same thing: show the login screen.
    return null;
  }
}
