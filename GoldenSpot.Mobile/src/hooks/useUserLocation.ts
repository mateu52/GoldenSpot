import * as Location from 'expo-location';
import { useEffect, useState } from 'react';

export interface Coordinates {
  latitude: number;
  longitude: number;
}

/**
 * Asks for foreground location permission once and returns the phone's position,
 * or null if denied / unavailable. Used for "X km from you" on spot cards.
 */
export function useUserLocation(): Coordinates | null {
  const [coords, setCoords] = useState<Coordinates | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== 'granted') return;

        // A cached fix is instant; fall back to a fresh (balanced accuracy) one.
        const position =
          (await Location.getLastKnownPositionAsync()) ??
          (await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
        if (!cancelled && position) {
          setCoords({ latitude: position.coords.latitude, longitude: position.coords.longitude });
        }
      } catch {
        // Location services off or emulator without a fix: distances are simply not shown.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return coords;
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
