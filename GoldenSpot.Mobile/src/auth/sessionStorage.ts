import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import type { AuthResponse } from '../api/types';

/**
 * Where the session (JWT + user) is kept between app starts: the encrypted Keystore/Keychain via
 * expo-secure-store on Android/iOS, AsyncStorage on web (SecureStore has no web implementation).
 */
const KEY = 'goldenspot.auth';
const useSecureStore = Platform.OS !== 'web';

async function readRaw(): Promise<string | null> {
  if (!useSecureStore) return AsyncStorage.getItem(KEY);

  const secure = await SecureStore.getItemAsync(KEY);
  if (secure) return secure;

  // One-time migration: older app versions stored the session in plain AsyncStorage.
  const legacy = await AsyncStorage.getItem(KEY);
  if (legacy) {
    await SecureStore.setItemAsync(KEY, legacy);
    await AsyncStorage.removeItem(KEY);
  }
  return legacy;
}

/** The stored session, or null if there is none or it can't be read. */
export async function loadSession(): Promise<AuthResponse | null> {
  try {
    const raw = await readRaw();
    return raw ? (JSON.parse(raw) as AuthResponse) : null;
  } catch {
    return null;
  }
}

export async function saveSession(session: AuthResponse): Promise<void> {
  const raw = JSON.stringify(session);
  if (useSecureStore) await SecureStore.setItemAsync(KEY, raw);
  else await AsyncStorage.setItem(KEY, raw);
}

export async function clearSession(): Promise<void> {
  if (useSecureStore) await SecureStore.deleteItemAsync(KEY);
  // Also on native, in case a legacy copy is still there.
  await AsyncStorage.removeItem(KEY);
}
