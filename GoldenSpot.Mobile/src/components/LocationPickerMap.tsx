import { useEffect, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import MapView, { Marker, type LatLng } from 'react-native-maps';

import type { Coordinates } from '../hooks/useUserLocation';
import { colors, radius, spacing } from '../theme';
import { darkMapStyle, POLAND_REGION, regionAround } from '../utils/map';

interface Props {
  /** Current spot position from the form (null while the coordinates are empty or invalid). */
  coordinate: Coordinates | null;
  /** Called when the user taps the map or drops the dragged pin. */
  onChange: (coordinate: Coordinates) => void;
  /** True while a finger is on the map, so the parent ScrollView can stop stealing the pan gesture. */
  onInteractionChange?: (active: boolean) => void;
}

const sameSpot = (a: LatLng | null, b: LatLng | null) =>
  !!a && !!b && Math.abs(a.latitude - b.latitude) < 1e-6 && Math.abs(a.longitude - b.longitude) < 1e-6;

/** Small map in the "add spot" form: shows the pin and lets the user tap or drag it to fix the position. */
export default function LocationPickerMap({ coordinate, onChange, onInteractionChange }: Props) {
  const mapRef = useRef<MapView>(null);
  // The last position this map reported itself; the camera doesn't jump back to the user's own tap.
  const lastPicked = useRef<LatLng | null>(null);

  // Follow coordinates that came from elsewhere (GPS button, typed in by hand).
  useEffect(() => {
    if (!coordinate || sameSpot(coordinate, lastPicked.current)) return;
    mapRef.current?.animateToRegion(regionAround(coordinate, 0.01), 500);
    // Depend on the numbers, not the object: the parent creates a new object on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coordinate?.latitude, coordinate?.longitude]);

  const pick = (point: LatLng) => {
    lastPicked.current = point;
    onChange({ latitude: point.latitude, longitude: point.longitude });
  };

  const setActive = (active: boolean) => onInteractionChange?.(active);

  return (
    <View
      style={styles.wrap}
      onTouchStart={() => setActive(true)}
      onTouchEnd={() => setActive(false)}
      onTouchCancel={() => setActive(false)}
    >
      <MapView
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        initialRegion={coordinate ? regionAround(coordinate, 0.01) : POLAND_REGION}
        customMapStyle={darkMapStyle}
        userInterfaceStyle="dark"
        toolbarEnabled={false}
        showsMyLocationButton={false}
        rotateEnabled={false}
        pitchEnabled={false}
        onPress={(e) => pick(e.nativeEvent.coordinate)}
      >
        {coordinate && (
          <Marker
            coordinate={coordinate}
            pinColor={colors.gold}
            draggable
            onDragEnd={(e) => pick(e.nativeEvent.coordinate)}
          />
        )}
      </MapView>
      <View style={styles.caption} pointerEvents="none">
        <Text style={styles.captionText}>
          {coordinate ? 'Dotknij mapy lub przeciągnij pinezkę, aby poprawić pozycję' : 'Dotknij mapy, aby postawić pinezkę'}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    height: 220,
    borderRadius: radius.md,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceRaised,
  },
  caption: {
    position: 'absolute',
    left: spacing.sm,
    right: spacing.sm,
    bottom: spacing.sm,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(11, 11, 13, 0.78)',
  },
  captionText: { color: colors.text, fontSize: 11, textAlign: 'center' },
});
