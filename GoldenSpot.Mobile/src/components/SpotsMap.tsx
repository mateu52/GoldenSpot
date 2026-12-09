import { Ionicons } from '@expo/vector-icons';
import { useRef, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import MapView, { Callout, Marker } from 'react-native-maps';

import type { PhotoSpotResponse } from '../api/types';
import { locateOnce, type Coordinates } from '../hooks/useUserLocation';
import { colors, radius, spacing } from '../theme';
import { timeOfDayLabels } from '../utils/format';
import { darkMapStyle, POLAND_REGION, regionAround, regionForCoordinates } from '../utils/map';

interface Props {
  spots: PhotoSpotResponse[];
  /** Last known phone position (null if denied/unavailable); used when there are no spots yet. */
  userLocation: Coordinates | null;
  onOpenSpot: (spot: PhotoSpotResponse) => void;
}

/** Map of all spots with gold pins, a callout leading to the details and a "center on me" button. */
export default function SpotsMap({ spots, userLocation, onOpenSpot }: Props) {
  const mapRef = useRef<MapView>(null);
  const [locating, setLocating] = useState(false);

  // Frame all spots; with none, the user's position; without GPS permission, the whole of Poland.
  // Computed once: initialRegion is only read on mount, later list refreshes don't move the camera.
  const [initialRegion] = useState(
    () => regionForCoordinates(spots) ?? (userLocation ? regionAround(userLocation, 0.2) : POLAND_REGION),
  );

  const centerOnMe = async () => {
    setLocating(true);
    const result = await locateOnce();
    setLocating(false);
    if (result.status === 'ok') {
      mapRef.current?.animateToRegion(regionAround(result.coords, 0.05), 600);
    } else if (result.status === 'denied') {
      Alert.alert('Brak zgody na lokalizację', 'Włącz dostęp do lokalizacji dla GoldenSpot w ustawieniach telefonu.');
    } else {
      Alert.alert('Nie udało się ustalić pozycji', 'Sprawdź, czy GPS jest włączony, i spróbuj ponownie.');
    }
  };

  return (
    <View style={styles.container}>
      <MapView
        ref={mapRef}
        style={StyleSheet.absoluteFill}
        initialRegion={initialRegion}
        customMapStyle={darkMapStyle}
        userInterfaceStyle="dark"
        showsUserLocation={!!userLocation}
        showsMyLocationButton={false}
        toolbarEnabled={false}
        showsCompass
      >
        {spots.map((spot) => (
          <Marker
            key={spot.id}
            coordinate={{ latitude: spot.latitude, longitude: spot.longitude }}
            pinColor={colors.gold}
          >
            {/* On Android a callout is drawn as a static image, so the whole bubble is the button. */}
            <Callout tooltip onPress={() => onOpenSpot(spot)}>
              <View style={styles.callout}>
                <Text style={styles.calloutTitle} numberOfLines={2}>
                  {spot.title}
                </Text>
                <View style={styles.calloutRow}>
                  <Ionicons name="sunny-outline" size={13} color={colors.gold} />
                  <Text style={styles.calloutMeta}>{timeOfDayLabels[spot.bestTimeOfDay]}</Text>
                </View>
                <View style={styles.calloutAction}>
                  <Text style={styles.calloutActionText}>Zobacz szczegóły</Text>
                  <Ionicons name="chevron-forward" size={14} color={colors.background} />
                </View>
              </View>
            </Callout>
          </Marker>
        ))}
      </MapView>

      {spots.length === 0 && (
        <View style={styles.banner} pointerEvents="none">
          <Text style={styles.bannerText}>Brak spotów do pokazania. Dodaj pierwszy w zakładce „Dodaj spot”.</Text>
        </View>
      )}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Wyśrodkuj na mnie"
        onPress={centerOnMe}
        disabled={locating}
        style={({ pressed }) => [styles.fab, pressed && { opacity: 0.85 }]}
      >
        {locating ? (
          <ActivityIndicator size="small" color={colors.background} />
        ) : (
          <Ionicons name="locate" size={18} color={colors.background} />
        )}
        <Text style={styles.fabText}>Wyśrodkuj na mnie</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  callout: {
    width: 220,
    padding: spacing.md,
    gap: spacing.xs + 2,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.gold,
  },
  calloutTitle: { color: colors.text, fontSize: 15, fontWeight: '700' },
  calloutRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  calloutMeta: { color: colors.textMuted, fontSize: 12, fontWeight: '600' },
  calloutAction: {
    marginTop: spacing.xs,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingVertical: 6,
    borderRadius: radius.sm,
    backgroundColor: colors.gold,
  },
  calloutActionText: { color: colors.background, fontSize: 13, fontWeight: '700' },
  banner: {
    position: 'absolute',
    top: spacing.md,
    left: spacing.lg,
    right: spacing.lg,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: 'rgba(22, 22, 26, 0.92)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  bannerText: { color: colors.textMuted, fontSize: 13, textAlign: 'center' },
  fab: {
    position: 'absolute',
    right: spacing.lg,
    bottom: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.gold,
    ...Platform.select({
      ios: { shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
      default: { elevation: 6 },
    }),
  },
  fabText: { color: colors.background, fontSize: 14, fontWeight: '700' },
});
