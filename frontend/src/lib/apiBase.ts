/**
 * The API base URL, in one place.
 *
 * In development the Vite proxy forwards `/api` to the Express server, so the
 * default is a relative path: the browser sees one origin, cookies behave exactly
 * as they will in production, and there is no CORS preflight on every call.
 */
export const API_BASE: string = import.meta.env.VITE_API_URL ?? '/api/v1';
