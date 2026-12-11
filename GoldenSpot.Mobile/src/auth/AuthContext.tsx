import axios from 'axios';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { authApi, setAuthToken, setUnauthorizedHandler } from '../api/client';
import type { AuthResponse, LoginRequest, RegisterRequest } from '../api/types';
import { clearSession, loadSession, saveSession } from './sessionStorage';

interface AuthContextValue {
  /** null when logged out. */
  session: AuthResponse | null;
  /** true until the stored session has been read from storage. */
  restoring: boolean;
  /** true after the app logged the user out because the session expired or the API rejected the token. */
  sessionExpired: boolean;
  login: (body: LoginRequest) => Promise<void>;
  register: (body: RegisterRequest) => Promise<void>;
  logout: () => Promise<void>;
  /** Replaces the session with one returned by the API (after a username or password change). */
  updateSession: (next: AuthResponse) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function isExpired(session: AuthResponse): boolean {
  return new Date(session.expiresAt).getTime() <= Date.now();
}

// setTimeout overflows above ~24.8 days; longer sessions are re-checked when the app comes to the foreground.
const MAX_TIMER_MS = 2 ** 31 - 1;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthResponse | null>(null);
  const [restoring, setRestoring] = useState(true);
  const [sessionExpired, setSessionExpired] = useState(false);
  /** The token currently in use, so late responses for an older session can't log out a newer one. */
  const tokenRef = useRef<string | null>(null);

  const applySession = useCallback(async (next: AuthResponse | null) => {
    tokenRef.current = next?.token ?? null;
    setAuthToken(next?.token ?? null);
    setSession(next);
    try {
      if (next) await saveSession(next);
      else await clearSession();
    } catch {
      // Storage failures only cost persistence across restarts; the in-memory session still works.
    }
  }, []);

  /** Logs out because the session is no longer valid (not because the user asked). */
  const expire = useCallback(
    async (token: string | null) => {
      if (!token || token !== tokenRef.current) return;
      setSessionExpired(true);
      await applySession(null);
    },
    [applySession],
  );

  // Restore the stored session, then confirm it with the API in the background. The UI doesn't wait
  // for that check, so the app opens normally without a network connection.
  useEffect(() => {
    (async () => {
      const stored = await loadSession();
      const valid = stored && !isExpired(stored) ? stored : null;
      await applySession(valid);
      setRestoring(false);
      if (!valid) return;

      try {
        const me = await authApi.me();
        if (tokenRef.current !== valid.token) return; // logged out or in again meanwhile
        await applySession({ ...valid, userId: me.userId, username: me.username, email: me.email, isAdmin: me.isAdmin });
      } catch (e) {
        // 401 is handled by the interceptor below; 404 means the account is gone. Network errors keep the session.
        if (axios.isAxiosError(e) && e.response?.status === 404) await expire(valid.token);
      }
    })();
  }, [applySession, expire]);

  // Any API call rejected with 401 while we sent a token: the session is dead, log out.
  useEffect(() => {
    setUnauthorizedHandler((rejectedToken) => void expire(rejectedToken));
    return () => setUnauthorizedHandler(null);
  }, [expire]);

  // Log out when the token expires while the app is open, and re-check when it returns from the background.
  useEffect(() => {
    if (!session) return;
    const token = session.token;
    const check = () => {
      if (isExpired(session)) void expire(token);
    };
    const ms = new Date(session.expiresAt).getTime() - Date.now();
    const timer = ms < MAX_TIMER_MS ? setTimeout(check, Math.max(ms, 0)) : undefined;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => {
      if (timer) clearTimeout(timer);
      sub.remove();
    };
  }, [session, expire]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      restoring,
      sessionExpired,
      login: async (body) => {
        const next = await authApi.login(body);
        setSessionExpired(false);
        await applySession(next);
      },
      register: async (body) => {
        const next = await authApi.register(body);
        setSessionExpired(false);
        await applySession(next);
      },
      logout: async () => {
        setSessionExpired(false);
        await applySession(null);
      },
      updateSession: (next) => applySession(next),
    }),
    [session, restoring, sessionExpired, applySession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>.');
  return ctx;
}
