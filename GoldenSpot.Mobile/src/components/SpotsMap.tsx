import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import MapView, { Circle, Marker } from 'react-native-maps';

import { imageSource } from '../api/client';
import LikeButton from './LikeButton';
import type { PhotoSpotResponse } from '../api/types';
import { locateOnce, type Coordinates } from '../hooks/useUserLocation';
import { colors, radius, spacing } from '../theme';
import { distanceKm, formatDistance, timeOfDayLabels } from '../utils/format';
import { darkMapStyle, POLAND_REGION, regionAround, regionForCoordinates } from '../utils/map';

interface Props {
  /** The spots matching the current filters (the same data as the list). */
  spots: PhotoSpotResponse[];
  /** Last known phone position (null if denied/unavailable). */
  userLocation: Coordinates | null;
  onOpenSpot: (spot: PhotoSpotResponse) => void;
  /** Changes when the filters of `spots` change: the camera then frames the new results. */
  resultsKey: string;
  /** Active distance filter, drawn as a circle around the user. */
  radiusKm: number | null;
  /** Whether a filter or search is active (for the "no results" banner). */
  filtered: boolean;
  /** "Planer światła" button: opens the planner at the centre of the current map view. */
  onOpenPlanner?: (center: Coordinates) => void;
}

/**
 * Map of the filtered spots with gold pins. Tapping a pin opens a preview card at the bottom (photo, title,
 * time of day, distance) that leads to the details; tapping the map closes it. "Wyśrodkuj na mnie" centers
 * on a fresh GPS fix.
 */
export default function SpotsMap({ spots, userLocation, onOpenSpot, resultsKey, radiusKm, filtered, onOpenPlanner }: Props) {
  const mapRef = useRef<MapView>(null);
  const [locating, setLocating] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const selected = spots.find((s) => s.id === selectedId) ?? null;

  // Frame all spots; with none, the user's position; without GPS permission, the whole of Poland.
  // initialRegion is only read on mount; later changes move the camera through animateToRegion.
  const [initialRegion] = useState(
    () => regionForCoordinates(spots) ?? (userLocation ? regionAround(userLocation, 0.2) : POLAND_REGION),
  );
  // Centre of the current view, for the light planner.
  const center = useRef<Coordinates>({ latitude: initialRegion.latitude, longitude: initialRegion.longitude });

  // New filters (not a plain refresh): frame the new results, or the radius circle when nothing matched.
  const lastKey = useRef(resultsKey);
  useEffect(() => {
    if (resultsKey === lastKey.current) return;
    lastKey.current = resultsKey;
    const region =
      regionForCoordinates(spots) ??
      (userLocation && radiusKm ? regionAround(userLocation, (radiusKm / 111) * 2.4) : null);
    if (region) mapRef.current?.animateToRegion(region, 500);
  }, [resultsKey, spots, userLocation, radiusKm]);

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
        onRegionChangeComplete={(region) => {
          center.current = { latitude: region.latitude, longitude: region.longitude };
        }}
        // iOS also reports marker taps here; only a tap on the map itself closes the card.
        onPress={(e) => {
          if (e.nativeEvent.action !== 'marker-press') setSelectedId(null);
        }}
      >
        {userLocation && radiusKm && (
          <Circle
            center={userLocation}
            radius={radiusKm * 1000}
            strokeColor={colors.gold}
            strokeWidth={1.5}
            fillColor="rgba(242, 181, 68, 0.08)"
          />
        )}
        {spots.map((spot) => (
          <Marker
            key={spot.id}
            coordinate={{ latitude: spot.latitude, longitude: spot.longitude }}
            pinColor={spot.id === selectedId ? colors.goldDeep : colors.gold}
            onPress={() => setSelectedId(spot.id)}
          />
        ))}
      </MapView>

      {spots.length === 0 && (
        <View style={styles.banner} pointerEvents="none">
          <Text style={styles.bannerText}>
            {filtered
              ? 'Brak spotów pasujących do filtrów. Zmień wyszukiwanie lub filtry.'
              : 'Brak spotów do pokazania. Dodaj pierwszy w zakładce „Dodaj spot”.'}
          </Text>
        </View>
      )}

      {onOpenPlanner && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Planer światła dla środka mapy"
          onPress={() => onOpenPlanner(center.current)}
          style={({ pressed }) => [styles.plannerFab, selected && styles.fabAboveCard, pressed && { opacity: 0.85 }]}
        >
          <Ionicons name="compass-outline" size={18} color={colors.gold} />
          <Text style={styles.plannerText}>Planer światła</Text>
        </Pressable>
      )}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Wyśrodkuj na mnie"
        onPress={centerOnMe}
        disabled={locating}
        style={({ pressed }) => [styles.fab, selected && styles.fabAboveCard, pressed && { opacity: 0.85 }]}
      >
        {locating ? (
          <ActivityIndicator size="small" color={colors.background} />
        ) : (
          <Ionicons name="locate" size={18} color={colors.background} />
        )}
        <Text style={styles.fabText}>Wyśrodkuj na mnie</Text>
      </Pressable>

      {selected && (
        <SpotPreviewCard
          spot={selected}
          userLocation={userLocation}
          onOpen={() => onOpenSpot(selected)}
          onClose={() => setSelectedId(null)}
        />
      )}
    </View>
  );
}

/** Bottom card for the tapped pin; the whole card opens the spot. */
function SpotPreviewCard({
  spot,
  userLocation,
  onOpen,
  onClose,
}: {
  spot: PhotoSpotResponse;
  userLocation: Coordinates | null;
  onOpen: () => void;
  onClose: () => void;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  useEffect(() => setImageFailed(false), [spot.id]);
  const image = imageSource(spot.imageUrl);
  const distance =
    spot.distanceKm ??
    (userLocation ? distanceKm(userLocation.latitude, userLocation.longitude, spot.latitude, spot.longitude) : null);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Otwórz spot ${spot.title}`}
      onPress={onOpen}
      style={({ pressed }) => [styles.card, pressed && { opacity: 0.92 }]}
    >
      {image && !imageFailed ? (
        <Image source={image} style={styles.cardImage} onError={() => setImageFailed(true)} />
      ) : (
        <View style={[styles.cardImage, styles.cardPlaceholder]}>
          <Ionicons name="image-outline" size={26} color={colors.textFaint} />
        </View>
      )}
      <View style={styles.cardBody}>
        <Text style={styles.cardTitle} numberOfLines={2}>
          {spot.title}
        </Text>
        <View style={styles.cardRow}>
          <Ionicons name="sunny-outline" size={13} color={colors.gold} />
          <Text style={styles.cardMeta}>{timeOfDayLabels[spot.bestTimeOfDay]}</Text>
          {distance !== null && (
            <>
              <Ionicons name="navigate-outline" size={12} color={colors.textMuted} />
              <Text style={styles.cardMeta}>{formatDistance(distance)}</Text>
            </>
          )}
        </View>
        <View style={styles.cardRow}>
          <Text style={[styles.cardAuthor, { flexShrink: 1 }]} numberOfLines={1}>
            @{spot.authorUsername}
          </Text>
          <LikeButton spot={spot} />
        </View>
        <View style={styles.cardAction}>
          <Text style={styles.cardActionText}>Zobacz szczegóły</Text>
          <Ionicons name="chevron-forward" size={14} color={colors.gold} />
        </View>
      </View>
      <Pressable
        onPress={onClose}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel="Zamknij podgląd"
        style={styles.cardClose}
      >
        <Ionicons name="close" size={18} color={colors.textMuted} />
      </Pressable>
    </Pressable>
  );
}

const shadow = Platform.select({
  ios: { shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
  default: { elevation: 6 },
});

const CARD_HEIGHT = 124;

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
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
    ...shadow,
  },
  fabAboveCard: { bottom: spacing.lg + CARD_HEIGHT + spacing.md },
  fabText: { color: colors.background, fontSize: 14, fontWeight: '700' },
  plannerFab: {
    position: 'absolute',
    left: spacing.lg,
    bottom: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(22, 22, 26, 0.92)',
    borderWidth: 1,
    borderColor: colors.gold,
  },
  plannerText: { color: colors.gold, fontSize: 13, fontWeight: '700' },
  card: {
    position: 'absolute',
    left: spacing.lg,
    right: spacing.lg,
    bottom: spacing.lg,
    height: CARD_HEIGHT,
    flexDirection: 'row',
    overflow: 'hidden',
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.gold,
    ...shadow,
  },
  cardImage: { width: CARD_HEIGHT, height: '100%', backgroundColor: colors.surfaceRaised },
  cardPlaceholder: { alignItems: 'center', justifyContent: 'center' },
  cardBody: { flex: 1, padding: spacing.md, paddingRight: spacing.xl + spacing.sm, gap: 3 },
  cardTitle: { color: colors.text, fontSize: 15, fontWeight: '700' },
  cardRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  cardMeta: { color: colors.textMuted, fontSize: 12, fontWeight: '600', marginRight: spacing.xs },
  cardAuthor: { color: colors.textFaint, fontSize: 12 },
  cardAction: { flexDirection: 'row', alignItems: 'center', gap: 2, marginTop: 'auto' },
  cardActionText: { color: colors.gold, fontSize: 13, fontWeight: '700' },
  cardClose: { position: 'absolute', top: spacing.sm, right: spacing.sm, padding: 2 },
});
