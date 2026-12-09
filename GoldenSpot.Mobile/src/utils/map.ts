import type { MapStyleElement, Region } from 'react-native-maps';

import type { Coordinates } from '../hooks/useUserLocation';

/** Whole of Poland: the fallback when there are no spots and no GPS permission. */
export const POLAND_REGION: Region = {
  latitude: 52.07,
  longitude: 19.48,
  latitudeDelta: 6.8,
  longitudeDelta: 8.5,
};

/** Street-level zoom around a single point. */
export function regionAround({ latitude, longitude }: Coordinates, delta = 0.02): Region {
  return { latitude, longitude, latitudeDelta: delta, longitudeDelta: delta };
}

/** Smallest region showing all points, with some margin so pins don't sit on the edge. */
export function regionForCoordinates(points: Coordinates[]): Region | null {
  if (points.length === 0) return null;
  if (points.length === 1) return regionAround(points[0], 0.08);

  const lats = points.map((p) => p.latitude);
  const lons = points.map((p) => p.longitude);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLon = Math.min(...lons);
  const maxLon = Math.max(...lons);
  return {
    latitude: (minLat + maxLat) / 2,
    longitude: (minLon + maxLon) / 2,
    latitudeDelta: Math.max((maxLat - minLat) * 1.4, 0.05),
    longitudeDelta: Math.max((maxLon - minLon) * 1.4, 0.05),
  };
}

/**
 * Dark Google Maps style (Android) matching the app's "darkroom" palette, with muted gold roads.
 * iOS uses Apple Maps, which takes `userInterfaceStyle="dark"` instead.
 */
export const darkMapStyle: MapStyleElement[] = [
  { elementType: 'geometry', stylers: [{ color: '#16161a' }] },
  { elementType: 'labels.icon', stylers: [{ visibility: 'off' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#9a968f' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#0b0b0d' }] },
  { featureType: 'administrative', elementType: 'geometry', stylers: [{ color: '#2a2a31' }] },
  { featureType: 'administrative.country', elementType: 'labels.text.fill', stylers: [{ color: '#c9c4ba' }] },
  { featureType: 'administrative.locality', elementType: 'labels.text.fill', stylers: [{ color: '#d6b77a' }] },
  { featureType: 'poi', elementType: 'labels.text.fill', stylers: [{ color: '#6a675f' }] },
  { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#18211b' }] },
  { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#24242b' }] },
  { featureType: 'road', elementType: 'geometry.stroke', stylers: [{ color: '#111114' }] },
  { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#4a3b1f' }] },
  { featureType: 'road.highway', elementType: 'geometry.stroke', stylers: [{ color: '#2b2214' }] },
  { featureType: 'road.highway', elementType: 'labels.text.fill', stylers: [{ color: '#d9a650' }] },
  { featureType: 'transit', elementType: 'geometry', stylers: [{ color: '#1f1f25' }] },
  { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#0e1a24' }] },
  { featureType: 'water', elementType: 'labels.text.fill', stylers: [{ color: '#4e6a85' }] },
];
