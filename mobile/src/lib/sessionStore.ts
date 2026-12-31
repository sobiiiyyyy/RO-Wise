import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * Durable session transport.
 *
 * Only the refresh token is persisted, in the platform keystore (Keychain /
 * Android Keystore via expo-secure-store). The access token stays in Redux memory,
 * mirroring the web client. On web (Expo web preview) localStorage stands in.
 */
const REFRESH_KEY = 'ro_wise_refresh_token';

let memoryToken: string | null = null;

function webStorage(): Storage | null {
  if (Platform.OS !== 'web') return null;
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export async function loadRefreshToken(): Promise<string | null> {
  if (memoryToken) return memoryToken;
  try {
    const web = webStorage();
    memoryToken = web ? web.getItem(REFRESH_KEY) : await SecureStore.getItemAsync(REFRESH_KEY);
  } catch {
    memoryToken = null;
  }
  return memoryToken;
}

/** Synchronous read for the request layer (populated by load/save). */
export function getRefreshToken(): string | null {
  return memoryToken;
}

export async function saveRefreshToken(token: string): Promise<void> {
  memoryToken = token;
  try {
    const web = webStorage();
    if (web) web.setItem(REFRESH_KEY, token);
    else await SecureStore.setItemAsync(REFRESH_KEY, token);
  } catch {
    // Persistence is best-effort; the in-memory token still works for this run.
  }
}

export async function clearRefreshToken(): Promise<void> {
  memoryToken = null;
  try {
    const web = webStorage();
    if (web) web.removeItem(REFRESH_KEY);
    else await SecureStore.deleteItemAsync(REFRESH_KEY);
  } catch {
    // Nothing else to clear.
  }
}

/** Test helper — resets the module-level mirror between cases. */
export function resetRefreshTokenMemory(): void {
  memoryToken = null;
}
