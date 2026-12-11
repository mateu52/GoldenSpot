import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';

import type { ProfileStats } from '../api/types';
import { colors, radius, spacing } from '../theme';
import { formatDayLong, timeOfDayLabels } from '../utils/format';
import type { IconName } from './ui';

/** Gold circle with the username's first letter (profiles; `size` e.g. 32 for comments). */
export function Avatar({ username, size = 88 }: { username: string; size?: number }) {
  const small = size !== 88;
  return (
    <View
      style={[
        styles.avatar,
        small && { width: size, height: size, borderRadius: size / 2, borderWidth: 1, marginTop: 0, alignSelf: 'auto' },
      ]}
    >
      <Text style={[styles.avatarText, small && { fontSize: Math.round(size * 0.42) }]}>
        {username.slice(0, 1).toUpperCase()}
      </Text>
    </View>
  );
}

/** Gold "Admin" pill (shield icon). `full` says "Administrator" (profile headers). */
export function AdminBadge({ full = false }: { full?: boolean }) {
  const label = full ? 'Administrator' : 'Admin';
  return (
    <View style={styles.adminBadge} accessibilityLabel="Administrator">
      <Ionicons name="shield-checkmark" size={full ? 14 : 11} color={colors.gold} />
      <Text style={[styles.adminBadgeText, full && styles.adminBadgeTextFull]}>{label}</Text>
    </View>
  );
}

/** The five profile statistic tiles. */
export function ProfileStatsGrid({ stats }: { stats: ProfileStats }) {
  return (
    <View style={styles.stats}>
      <Stat icon="location-outline" label="Spoty" value={String(stats.spotsCount)} />
      <Stat icon="image-outline" label="Ze zdjęciem" value={String(stats.spotsWithPhotoCount)} />
      <Stat icon="pricetags-outline" label="Tagi" value={String(stats.tagsCount)} />
      <Stat
        icon="sunny-outline"
        label="Ulubiona pora"
        value={stats.favoriteTimeOfDay ? timeOfDayLabels[stats.favoriteTimeOfDay] : '—'}
      />
      <Stat icon="calendar-outline" label="Ostatni spot" value={stats.lastSpotAt ? formatDayLong(stats.lastSpotAt) : '—'} />
    </View>
  );
}

function Stat({ icon, label, value }: { icon: IconName; label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Ionicons name={icon} size={16} color={colors.gold} />
      <Text style={styles.statValue} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: {
    width: 88,
    height: 88,
    borderRadius: 44,
    backgroundColor: colors.goldSoft,
    borderWidth: 2,
    borderColor: colors.gold,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginTop: spacing.sm,
  },
  avatarText: { color: colors.gold, fontSize: 36, fontWeight: '800' },
  adminBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.gold,
    backgroundColor: colors.goldSoft,
  },
  adminBadgeText: { color: colors.gold, fontSize: 11, fontWeight: '700' },
  adminBadgeTextFull: { fontSize: 13 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm },
  stat: {
    flexGrow: 1,
    flexBasis: '30%',
    alignItems: 'center',
    gap: 2,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.sm,
  },
  statValue: { color: colors.text, fontSize: 16, fontWeight: '700' },
  statLabel: { color: colors.textFaint, fontSize: 11 },
});
