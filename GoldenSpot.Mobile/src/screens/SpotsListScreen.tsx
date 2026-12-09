import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Image, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { getErrorMessage, resolveImageUrl, spotsApi } from '../api/client';
import type { PhotoSpotResponse } from '../api/types';
import SpotsMap from '../components/SpotsMap';
import { Button, CenteredMessage, TagChip, type IconName } from '../components/ui';
import { useUserLocation, type Coordinates } from '../hooks/useUserLocation';
import type { SpotsStackScreenProps } from '../navigation/types';
import { colors, radius, spacing } from '../theme';
import { distanceKm, formatDistance, timeOfDayLabels } from '../utils/format';

type ViewMode = 'list' | 'map';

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
  const [refreshing, setRefreshing] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const userLocation = useUserLocation();

  const load = useCallback(async () => {
    try {
      setError(null);
      setSpots(await spotsApi.list());
    } catch (e) {
      setError(getErrorMessage(e));
    }
  }, []);

  // Initial load, and a reload whenever another screen bumps `refreshAt` (e.g. after adding a spot).
  const refreshAt = route.params?.refreshAt;
  useEffect(() => {
    load();
  }, [load, refreshAt]);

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

  if (error && !spots?.length) {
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
      </View>
      {viewMode === 'map' ? (
        <SpotsMap spots={spots ?? []} userLocation={userLocation} onOpenSpot={openSpot} />
      ) : (
        <FlatList
          data={spots ?? []}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.list}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.gold} colors={[colors.gold]} />}
          ListHeaderComponent={
            <Text style={styles.header}>Miejsca, w których światło robi robotę.</Text>
          }
          ListEmptyComponent={
            <CenteredMessage
              icon="camera-outline"
              title="Brak spotów"
              message="Nikt jeszcze nie dodał miejsca. Dodaj pierwszy spot w zakładce „Dodaj spot”."
            />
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
  const imageUri = resolveImageUrl(spot.imageUrl);
  const showImage = !!imageUri && !imageFailed;
  const distance = userLocation
    ? distanceKm(userLocation.latitude, userLocation.longitude, spot.latitude, spot.longitude)
    : null;

  return (
    <Pressable onPress={onOpen} style={({ pressed }) => [styles.card, pressed && { opacity: 0.9 }]}>
      <View style={styles.imageWrap}>
        {showImage ? (
          <Image source={{ uri: imageUri! }} style={styles.image} onError={() => setImageFailed(true)} />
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
        <Button title="Sprawdź Złotą Godzinę" icon="partly-sunny-outline" variant="outline" onPress={onOpen} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  toggleBar: {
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
  meta: { color: colors.textMuted, fontSize: 12 },
  description: { color: colors.textMuted, fontSize: 14, lineHeight: 20 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs + 2, marginBottom: spacing.xs },
});
