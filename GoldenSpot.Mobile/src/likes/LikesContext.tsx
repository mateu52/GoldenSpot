import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { getErrorMessage, spotsApi } from '../api/client';
import type { PhotoSpotResponse } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { notify } from '../utils/confirm';

export interface LikeState {
  liked: boolean;
  count: number;
}

interface LikesContextValue {
  /** The like state to show: the local (optimistic or last confirmed) one if there is any, else the spot's. */
  get: (spot: Pick<PhotoSpotResponse, 'id' | 'likesCount' | 'isLikedByMe'>) => LikeState;
  /** Flips the like at once and syncs with the API. Callers check the login first. */
  toggle: (spot: Pick<PhotoSpotResponse, 'id' | 'likesCount' | 'isLikedByMe'>) => void;
}

const LikesContext = createContext<LikesContextValue | null>(null);

/** Safety stop for the "server ended in another state than the last tap" correction loop. */
const MAX_SYNC_ROUNDS = 3;

/**
 * One like state per spot for the whole app, so the heart matches on the list, the map, the details and
 * the profiles without reloading. A tap updates the UI at once; requests for a spot never run in
 * parallel: taps during a request only change the wanted state, and when the request returns in a
 * different state another toggle is sent. On failure the last confirmed state comes back.
 */
export function LikesProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const [overrides, setOverrides] = useState<Record<number, LikeState>>({});
  const wanted = useRef(new Map<number, boolean>());
  const running = useRef(new Set<number>());
  /** Last state the server confirmed (to roll back to). */
  const confirmed = useRef(new Map<number, LikeState>());

  // Another user (or none): their likes are different.
  const userId = session?.userId ?? null;
  useEffect(() => {
    setOverrides({});
    wanted.current.clear();
    confirmed.current.clear();
  }, [userId]);

  const overridesRef = useRef(overrides);
  overridesRef.current = overrides;

  const get = useCallback<LikesContextValue['get']>(
    (spot) => overrides[spot.id] ?? { liked: spot.isLikedByMe, count: spot.likesCount },
    [overrides],
  );

  const sync = useCallback(async (spotId: number) => {
    running.current.add(spotId);
    try {
      for (let round = 0; round < MAX_SYNC_ROUNDS; round++) {
        const result = await spotsApi.toggleLike(spotId);
        const state = { liked: result.isLikedByMe, count: result.likesCount };
        confirmed.current.set(spotId, state);
        if (wanted.current.get(spotId) === result.isLikedByMe) {
          setOverrides((prev) => ({ ...prev, [spotId]: state }));
          return;
        }
      }
      // Still not where the last tap wanted it after several rounds: show what the server has.
      const last = confirmed.current.get(spotId);
      if (last) setOverrides((prev) => ({ ...prev, [spotId]: last }));
      wanted.current.delete(spotId);
    } catch (e) {
      // A 401 logs out globally (AuthContext) and that clears everything anyway.
      const last = confirmed.current.get(spotId);
      setOverrides((prev) => {
        const next = { ...prev };
        if (last) next[spotId] = last;
        else delete next[spotId];
        return next;
      });
      wanted.current.delete(spotId);
      notify('Nie udało się zapisać polubienia', getErrorMessage(e));
    } finally {
      running.current.delete(spotId);
    }
  }, []);

  const toggle = useCallback<LikesContextValue['toggle']>(
    (spot) => {
      const current = overridesRef.current[spot.id] ?? { liked: spot.isLikedByMe, count: spot.likesCount };
      if (!confirmed.current.has(spot.id)) confirmed.current.set(spot.id, current);
      const liked = !current.liked;
      const next = { liked, count: Math.max(0, current.count + (liked ? 1 : -1)) };
      wanted.current.set(spot.id, liked);
      setOverrides((prev) => ({ ...prev, [spot.id]: next }));
      if (!running.current.has(spot.id)) sync(spot.id);
    },
    [sync],
  );

  const value = useMemo(() => ({ get, toggle }), [get, toggle]);
  return <LikesContext.Provider value={value}>{children}</LikesContext.Provider>;
}

export function useLikes(): LikesContextValue {
  const value = useContext(LikesContext);
  if (!value) throw new Error('useLikes must be used inside LikesProvider');
  return value;
}
