import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { authApi, setAuthToken } from '../api/client';
import type { AuthResponse, LoginRequest, RegisterRequest } from '../api/types';

const STORAGE_KEY = 'goldenspot.auth';

interface AuthContextValue {
  /** null when logged out. */
  session: AuthResponse | null;
  /** true until the stored session has been read from AsyncStorage. */
  restoring: boolean;
  login: (body: LoginRequest) => Promise<void>;
  register: (body: RegisterRequest) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function isExpired(session: AuthResponse): boolean {
  return new Date(session.expiresAt).getTime() <= Date.now();
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthResponse | null>(null);
  const [restoring, setRestoring] = useState(true);

  const applySession = useCallback(async (next: AuthResponse | null) => {
    setAuthToken(next?.token ?? null);
    setSession(next);
    if (next) await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    else await AsyncStorage.removeItem(STORAGE_KEY);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(STORAGE_KEY);
        const stored = raw ? (JSON.parse(raw) as AuthResponse) : null;
        await applySession(stored && !isExpired(stored) ? stored : null);
      } catch {
        await applySession(null);
      } finally {
        setRestoring(false);
      }
    })();
  }, [applySession]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      restoring,
      login: async (body) => applySession(await authApi.login(body)),
      register: async (body) => applySession(await authApi.register(body)),
      logout: () => applySession(null),
    }),
    [session, restoring, applySession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>.');
  return ctx;
}
