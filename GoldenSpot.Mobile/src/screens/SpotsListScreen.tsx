import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { getErrorMessage, imageSource, spotsApi } from '../api/client';
import type { PhotoSpotQuery, PhotoSpotResponse } from '../api/types';
import LikeButton, { CommentCount } from '../components/LikeButton';
import SpotFilters, { EMPTY_FILTERS, hasAnyFilter, type SpotFiltersState } from '../components/SpotFilters';
import SpotsMap from '../components/SpotsMap';
import { Button, CenteredMessage, TagChip, type IconName } from '../components/ui';
import { useUserLocation, type Coordinates } from '../hooks/useUserLocation';
import type { SpotsStackScreenProps } from '../navigation/types';
import { colors, radius, spacing } from '../theme';
import { distanceKm, formatDistance, timeOfDayLabels } from '../utils/format';

type ViewMode = 'list' | 'map';

/** Delay between the last keystroke in the search field and the request. */
const SEARCH_DEBOUNCE_MS = 350;

const VIEW_MODES: { value: ViewMode; label: string; icon: IconName }[] = [
  { value: 'list', label: 'Lista', icon: 'list' },
  { value: 'map', label: 'Mapa', icon: 'map-outline' },
];

/** "Lista | Mapa" segmented control in the dark/gold theme. */
function ViewModeToggle({ value, onChange }: { value: ViewMode; onChange: (mode: ViewMode) => void }) {
  return (
    <View style={styles.toggle} accessibilityRole="tablist">
      {VIEW_MODES.map((mode) => {
        const selected = mode.value === value;
        return (
          <Pressable
            key={mode.value}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            onPress={() => onChange(mode.value)}
            style={({ pressed }) => [styles.toggleOption, selected && styles.toggleOptionSelected, pressed && !selected && { opacity: 0.7 }]}
          >
            <Ionicons name={mode.icon} size={16} color={selected ? colors.background : colors.textMuted} />
            <Text style={[styles.toggleText, selected && styles.toggleTextSelected]}>{mode.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function SpotsListScreen({ navigation, route }: SpotsStackScreenProps<'SpotsList'>) {
  const [spots, setSpots] = useState<PhotoSpotResponse[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const { coords: userLocation, status: locationStatus } = useUserLocation();

  const [filters, setFilters] = useState<SpotFiltersState>(EMPTY_FILTERS);
  const [debouncedQ, setDebouncedQ] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQ(filters.q.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [filters.q]);
  /** Identifies the filters of the results on screen; the map re-frames itself when it changes. */
  const [resultsKey, setResultsKey] = useState('');

  // Rounded so small GPS jitter doesn't change the request; ~100 m is plenty for distances.
  const lat = userLocation ? Math.round(userLocation.latitude * 1000) / 1000 : undefined;
  const lon = userLocation ? Math.round(userLocation.longitude * 1000) / 1000 : undefined;
  const query = useMemo<PhotoSpotQuery>(
    () => ({
      q: debouncedQ || undefined,
      bestTimeOfDay: filters.bestTimeOfDay ?? undefined,
      tag: filters.tag ?? undefined,
      lat,
      lon,
      // Distance filter and "nearest first" only with a known position (the chips are disabled otherwise).
      radiusKm: lat !== undefined ? (filters.radiusKm ?? undefined) : undefined,
      sort: lat !== undefined ? filters.sort : 'Newest',
    }),
    [debouncedQ, filters.bestTimeOfDay, filters.tag, filters.radiusKm, filters.sort, lat, lon],
  );
  const filterKey = JSON.stringify([query.q, query.bestTimeOfDay, query.tag, query.radiusKm, query.sort]);

  /** Ignores responses of superseded requests (typing, quick chip changes). */
  const requestId = useRef(0);
  const load = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    try {
      const result = await spotsApi.list(query);
      if (id !== requestId.current) return;
      setError(null);
      setSpots(result); // the previous results stay on screen until these arrive
      setResultsKey(filterKey);
    } catch (e) {
      if (id === requestId.current) setError(getErrorMessage(e));
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [query, filterKey]);

  // Initial load, a reload when the filters change, and whenever another screen bumps `refreshAt`
  // (e.g. after adding, editing or deleting a spot).
  const refreshAt = route.params?.refreshAt;
  useEffect(() => {
    load();
  }, [load, refreshAt]);

  const filtered = hasAnyFilter(filters);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const openSpot = (spot: PhotoSpotResponse) => navigation.navigate('SpotDetails', { spotId: spot.id, spot });

  if (spots === null && !error) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator color={colors.gold} size="large" />
      </View>
    );
  }

  if (error && spots === null) {
    return (
      <CenteredMessage
        icon="cloud-offline-outline"
        title="Nie udało się pobrać spotów"
        message={error}
        action={<Button title="Spróbuj ponownie" variant="outline" icon="refresh" onPress={load} />}
      />
    );
  }

  return (
    <View style={styles.screen}>
      <View style={styles.toggleBar}>
        <ViewModeToggle value={viewMode} onChange={setViewMode} />
        <SpotFilters
          filters={filters}
          onChange={setFilters}
          locationStatus={locationStatus}
          resultCount={spots ? spots.length : null}
          loading={loading && !refreshing}
        />
        {error && spots !== null && <Text style={styles.inlineError}>{error}</Text>}
      </View>
      {viewMode === 'map' ? (
        <SpotsMap
          spots={spots ?? []}
          userLocation={userLocation}
          onOpenSpot={openSpot}
          resultsKey={resultsKey}
          radiusKm={query.radiusKm ?? null}
          filtered={filtered}
          onOpenPlanner={(center) => navigation.navigate('LightPlanner', center)}
        />
      ) : (
        <FlatList
          data={spots ?? []}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.gold} colors={[colors.gold]} />}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          ListHeaderComponent={
            filtered ? undefined : <Text style={styles.header}>Miejsca, w których światło robi robotę.</Text>
          }
          ListEmptyComponent={
            filtered ? (
              <CenteredMessage
                icon="search-outline"
                title="Brak spotów pasujących do filtrów"
                message="Zmień wyszukiwanie lub filtry."
                action={
                  <Button title="Wyczyść filtry" variant="outline" icon="close-circle-outline" onPress={() => setFilters(EMPTY_FILTERS)} />
                }
              />
            ) : (
              <CenteredMessage
                icon="camera-outline"
                title="Brak spotów"
                message="Nikt jeszcze nie dodał miejsca. Dodaj pierwszy spot w zakładce „Dodaj spot”."
              />
            )
          }
          renderItem={({ item }) => (
            <SpotCard spot={item} userLocation={userLocation} onOpen={() => openSpot(item)} />
          )}
        />
      )}
    </View>
  );
}

function SpotCard({
  spot,
  userLocation,
  onOpen,
}: {
  spot: PhotoSpotResponse;
  userLocation: Coordinates | null;
  onOpen: () => void;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const image = imageSource(spot.imageUrl);
  const showImage = !!image && !imageFailed;
  // From the API when it got the position; otherwise computed here.
  const distance =
    spot.distanceKm ??
    (userLocation ? distanceKm(userLocation.latitude, userLocation.longitude, spot.latitude, spot.longitude) : null);

  return (
    <Pressable onPress={onOpen} style={({ pressed }) => [styles.card, pressed && { opacity: 0.9 }]}>
      <View style={styles.imageWrap}>
        {showImage ? (
          <Image source={image!} style={styles.image} onError={() => setImageFailed(true)} />
        ) : (
          <View style={[styles.image, styles.placeholder]}>
            <Ionicons name="image-outline" size={36} color={colors.textFaint} />
          </View>
        )}
        <View style={styles.timeBadge}>
          <Ionicons name="sunny-outline" size={12} color={colors.gold} />
          <Text style={styles.timeBadgeText}>{timeOfDayLabels[spot.bestTimeOfDay]}</Text>
        </View>
      </View>

      <View style={styles.cardBody}>
        <Text style={styles.title} numberOfLines={1}>
          {spot.title}
        </Text>
        <View style={styles.metaRow}>
          <Text style={styles.meta}>@{spot.authorUsername}</Text>
          {distance !== null && (
            <View style={styles.metaRow}>
              <Ionicons name="navigate-outline" size={12} color={colors.textMuted} />
              <Text style={styles.meta}>{formatDistance(distance)} od Ciebie</Text>
            </View>
          )}
        </View>
        {spot.description && (
          <Text style={styles.description} numberOfLines={2}>
            {spot.description}
          </Text>
        )}
        {spot.tags.length > 0 && (
          <View style={styles.tags}>
            {spot.tags.map((tag) => (
              <TagChip key={tag} label={tag} />
            ))}
          </View>
        )}
        <View style={styles.socialRow}>
          <LikeButton spot={spot} />
          <CommentCount count={spot.commentsCount} />
        </View>
        <Button title="Sprawdź Złotą Godzinę" icon="partly-sunny-outline" variant="outline" onPress={onOpen} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  toggleBar: {
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
    backgroundColor: colors.background,
  },
  toggle: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  toggleOption: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
  },
  toggleOptionSelected: { backgroundColor: colors.gold },
  toggleText: { color: colors.textMuted, fontSize: 14, fontWeight: '600' },
  toggleTextSelected: { color: colors.background, fontWeight: '700' },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
  list: { padding: spacing.lg, paddingTop: spacing.sm, gap: spacing.lg, flexGrow: 1 },
  header: { color: colors.textMuted, fontSize: 14, marginBottom: spacing.xs },
  inlineError: { color: colors.danger, fontSize: 12 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  imageWrap: { position: 'relative' },
  image: { width: '100%', aspectRatio: 16 / 9, backgroundColor: colors.surfaceRaised },
  placeholder: { alignItems: 'center', justifyContent: 'center' },
  timeBadge: {
    position: 'absolute',
    left: spacing.md,
    bottom: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(11, 11, 13, 0.78)',
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 4,
  },
  timeBadgeText: { color: colors.text, fontSize: 12, fontWeight: '600' },
  cardBody: { padding: spacing.lg, gap: spacing.sm },
  title: { color: colors.text, fontSize: 19, fontWeight: '700' },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  socialRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  meta: { color: colors.textMuted, fontSize: 12 },
  description: { color: colors.textMuted, fontSize: 14, lineHeight: 20 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs + 2, marginBottom: spacing.xs },
});
