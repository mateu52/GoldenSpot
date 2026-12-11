import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { tagsApi } from '../api/client';
import type { SpotSort, TagCountResponse, TimeOfDay } from '../api/types';
import type { LocationStatus } from '../hooks/useUserLocation';
import { colors, radius, spacing } from '../theme';
import { spotsLabel, timeOfDayLabels } from '../utils/format';
import type { IconName } from './ui';

/** Filters shared by the spot list and the map (one request feeds both). */
export interface SpotFiltersState {
  q: string;
  bestTimeOfDay: TimeOfDay | null;
  tag: string | null;
  /** null = everywhere. Needs the user's position. */
  radiusKm: number | null;
  /** 'Nearest' needs the user's position. */
  sort: SpotSort;
}

export const EMPTY_FILTERS: SpotFiltersState = { q: '', bestTimeOfDay: null, tag: null, radiusKm: null, sort: 'Newest' };

/** Filters set in the panel (time of day, tag, radius); the search text and the sort are shown separately. */
export function activeFilterCount(f: SpotFiltersState): number {
  return (f.bestTimeOfDay ? 1 : 0) + (f.tag ? 1 : 0) + (f.radiusKm !== null ? 1 : 0);
}

/** True when anything narrows or reorders the results (shows "Wyczyść" and the result count). */
export function hasAnyFilter(f: SpotFiltersState): boolean {
  return activeFilterCount(f) > 0 || f.q.trim() !== '' || f.sort !== 'Newest';
}

const TIME_OPTIONS: TimeOfDay[] = ['Sunrise', 'GoldenHourMorning', 'GoldenHourEvening', 'Sunset', 'BlueHour', 'Night'];
const RADIUS_OPTIONS: (number | null)[] = [null, 5, 15, 50];
const SORT_OPTIONS: { value: SpotSort; label: string; icon: IconName }[] = [
  { value: 'Newest', label: 'Najnowsze', icon: 'time-outline' },
  { value: 'Nearest', label: 'Najbliższe', icon: 'navigate-outline' },
];

function Chip({
  label,
  selected,
  onPress,
  disabled,
  icon,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
  icon?: IconName;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.chip,
        selected && styles.chipSelected,
        disabled && { opacity: 0.4 },
        pressed && { opacity: 0.75 },
      ]}
    >
      {icon && <Ionicons name={icon} size={13} color={selected ? colors.gold : colors.textMuted} />}
      <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}</Text>
    </Pressable>
  );
}

function ChipRow({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.group}>
      <Text style={styles.groupTitle}>{title}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {children}
      </ScrollView>
    </View>
  );
}

/**
 * Search field + "Filtry" button with the active-filter count; the button opens a panel with time of day,
 * popular tags, distance and sort. Distance and "Najbliższe" need the phone's position.
 */
export default function SpotFilters({
  filters,
  onChange,
  locationStatus,
  resultCount,
  loading,
}: {
  filters: SpotFiltersState;
  onChange: (next: SpotFiltersState) => void;
  locationStatus: LocationStatus;
  /** Shown as "Znaleziono: …" while something is filtered; null while the first load runs. */
  resultCount: number | null;
  loading: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [tags, setTags] = useState<TagCountResponse[] | null>(null);

  // Loaded once, when the panel is first opened.
  useEffect(() => {
    if (!open || tags) return;
    tagsApi.popular().then(setTags, () => setTags([]));
  }, [open, tags]);

  const set = <K extends keyof SpotFiltersState>(key: K, value: SpotFiltersState[K]) =>
    onChange({ ...filters, [key]: value });

  const hasLocation = locationStatus === 'granted';
  const count = activeFilterCount(filters);
  const filtered = hasAnyFilter(filters);
  const locationHint =
    locationStatus === 'pending'
      ? 'Ustalanie Twojej pozycji…'
      : locationStatus === 'denied'
        ? 'Włącz dostęp do lokalizacji, aby filtrować i sortować po odległości.'
        : locationStatus === 'unavailable'
          ? 'Nie udało się ustalić pozycji (GPS wyłączony?). Filtr odległości jest niedostępny.'
          : null;

  return (
    <View style={styles.container}>
      <View style={styles.topRow}>
        <View style={styles.search}>
          <Ionicons name="search" size={16} color={colors.textMuted} />
          <TextInput
            value={filters.q}
            onChangeText={(q) => set('q', q)}
            placeholder="Szukaj: tytuł, opis, tag…"
            placeholderTextColor={colors.textFaint}
            style={styles.searchInput}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            maxLength={100}
          />
          {filters.q !== '' && (
            <Pressable onPress={() => set('q', '')} hitSlop={10} accessibilityLabel="Wyczyść wyszukiwanie">
              <Ionicons name="close-circle" size={18} color={colors.textMuted} />
            </Pressable>
          )}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={count > 0 ? `Filtry, aktywne: ${count}` : 'Filtry'}
          onPress={() => setOpen((o) => !o)}
          style={({ pressed }) => [styles.filterButton, (open || count > 0) && styles.filterButtonActive, pressed && { opacity: 0.8 }]}
        >
          <Ionicons name="options-outline" size={18} color={open || count > 0 ? colors.gold : colors.textMuted} />
          <Text style={[styles.filterButtonText, (open || count > 0) && { color: colors.gold }]}>Filtry</Text>
          {count > 0 && (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{count}</Text>
            </View>
          )}
        </Pressable>
      </View>

      {open && (
        <View style={styles.panel}>
          <ChipRow title="Pora dnia">
            {TIME_OPTIONS.map((t) => (
              <Chip
                key={t}
                label={timeOfDayLabels[t]}
                selected={filters.bestTimeOfDay === t}
                onPress={() => set('bestTimeOfDay', filters.bestTimeOfDay === t ? null : t)}
              />
            ))}
          </ChipRow>

          <ChipRow title="Popularne tagi">
            {tags === null ? (
              <ActivityIndicator color={colors.gold} size="small" />
            ) : tags.length === 0 ? (
              <Text style={styles.hint}>Brak tagów.</Text>
            ) : (
              tags.map((t) => (
                <Chip
                  key={t.name}
                  label={`#${t.name} · ${t.spotsCount}`}
                  selected={filters.tag === t.name}
                  onPress={() => set('tag', filters.tag === t.name ? null : t.name)}
                />
              ))
            )}
          </ChipRow>

          <ChipRow title="Odległość">
            {RADIUS_OPTIONS.map((r) => (
              <Chip
                key={r ?? 'all'}
                label={r === null ? 'Wszędzie' : `do ${r} km`}
                selected={filters.radiusKm === r}
                disabled={r !== null && !hasLocation}
                onPress={() => set('radiusKm', r)}
              />
            ))}
          </ChipRow>

          <ChipRow title="Sortuj">
            {SORT_OPTIONS.map((o) => (
              <Chip
                key={o.value}
                label={o.label}
                icon={o.icon}
                selected={filters.sort === o.value}
                disabled={o.value === 'Nearest' && !hasLocation}
                onPress={() => set('sort', o.value)}
              />
            ))}
          </ChipRow>

          {locationHint && <Text style={styles.hint}>{locationHint}</Text>}
        </View>
      )}

      {filtered && (
        <View style={styles.summary}>
          <Text style={styles.summaryText}>
            {resultCount === null ? 'Szukanie…' : `Znaleziono: ${spotsLabel(resultCount)}`}
          </Text>
          {loading && <ActivityIndicator color={colors.gold} size="small" />}
          <View style={{ flex: 1 }} />
          <Pressable onPress={() => onChange(EMPTY_FILTERS)} hitSlop={8} accessibilityRole="button">
            <Text style={styles.clear}>Wyczyść filtry</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.sm },
  topRow: { flexDirection: 'row', gap: spacing.sm },
  search: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  searchInput: { flex: 1, color: colors.text, fontSize: 14, paddingVertical: spacing.sm + 2 },
  filterButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  filterButtonActive: { borderColor: colors.gold, backgroundColor: colors.goldSoft },
  filterButtonText: { color: colors.textMuted, fontSize: 14, fontWeight: '600' },
  badge: {
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.gold,
  },
  badgeText: { color: colors.background, fontSize: 11, fontWeight: '800' },
  panel: {
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  group: { gap: spacing.xs + 2 },
  groupTitle: { color: colors.textFaint, fontSize: 11, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.6 },
  chips: { gap: spacing.xs + 2, paddingRight: spacing.md, alignItems: 'center' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceRaised,
  },
  chipSelected: { borderColor: colors.gold, backgroundColor: colors.goldSoft },
  chipText: { color: colors.textMuted, fontSize: 13, fontWeight: '600' },
  chipTextSelected: { color: colors.gold },
  hint: { color: colors.textFaint, fontSize: 12 },
  summary: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  summaryText: { color: colors.textMuted, fontSize: 12 },
  clear: { color: colors.gold, fontSize: 12, fontWeight: '700' },
});
