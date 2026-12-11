import * as Location from 'expo-location';
import { useEffect, useState } from 'react';

export interface Coordinates {
  latitude: number;
  longitude: number;
}

export type LocationStatus = 'pending' | 'granted' | 'denied' | 'unavailable';

export interface UserLocation {
  /** The phone's position, or null until known / when denied or unavailable. */
  coords: Coordinates | null;
  /** Why `coords` is null: still asking/locating, permission denied, or no fix (GPS off, emulator). */
  status: LocationStatus;
}

/**
 * Asks for foreground location permission once and returns the phone's position. Used for distances on
 * spot cards and the distance filter / "nearest first" sort of the spot list.
 */
export function useUserLocation(): UserLocation {
  const [coords, setCoords] = useState<Coordinates | null>(null);
  const [status, setStatus] = useState<LocationStatus>('pending');

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (permission.status !== 'granted') {
          if (!cancelled) setStatus('denied');
          return;
        }

        // A cached fix is instant; fall back to a fresh (balanced accuracy) one.
        const position =
          (await Location.getLastKnownPositionAsync()) ??
          (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
        if (cancelled) return;
        if (position) {
          setCoords({ latitude: position.coords.latitude, longitude: position.coords.longitude });
          setStatus('granted');
        } else {
          setStatus('unavailable');
        }
      } catch {
        // Location services off or emulator without a fix: distances are simply not shown.
        if (!cancelled) setStatus('unavailable');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return { coords, status };
}

export type LocateResult =
  | { status: 'ok'; coords: Coordinates; accuracy: number | null }
  | { status: 'denied' }
  | { status: 'error' };

/**
 * One-off fresh GPS fix (asks for permission if needed). Used by "Wyśrodkuj na mnie" and the
 * GPS button when adding a spot, where a stale cached position would be wrong.
 */
export async function locateOnce(accuracy = Location.Accuracy.High): Promise<LocateResult> {
  try {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') return { status: 'denied' };
    const position = await Location.getCurrentPositionAsync({ accuracy });
    return {
      status: 'ok',
      coords: { latitude: position.coords.latitude, longitude: position.coords.longitude },
      accuracy: position.coords.accuracy ?? null,
    };
  } catch {
    return { status: 'error' };
  }
}
