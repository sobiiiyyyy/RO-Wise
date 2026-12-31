import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * Where the API lives.
 *
 * Native apps have no Vite proxy: they call the Express server directly.
 *  1. EXPO_PUBLIC_API_URL wins when set (production or a LAN address).
 *  2. In development the Metro host is the machine running the API, so a phone
 *     on the same Wi-Fi reaches it without configuration.
 *  3. Platform fallback: Android emulators reach the host through 10.0.2.2.
 */
function resolveApiBase(): string {
  const explicit = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (explicit) return explicit.replace(/\/+$/, '');

  const hostUri = Constants.expoConfig?.hostUri;
  const host = hostUri?.split(':')[0];
  if (host && !(Platform.OS === 'android' && ['localhost', '127.0.0.1'].includes(host))) {
    return `http://${host}:4000/api/v1`;
  }

  if (Platform.OS === 'android') return 'http://10.0.2.2:4000/api/v1';
  return 'http://localhost:4000/api/v1';
}

export const API_BASE: string = resolveApiBase();

/** Tells the backend to return the refresh token in the body (see auth.controller.ts). */
export const CLIENT_HEADER = 'x-ro-client';
export const CLIENT_HEADER_VALUE = 'mobile';
