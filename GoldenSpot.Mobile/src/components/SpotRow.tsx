import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { imageSource } from '../api/client';
import type { PhotoSpotResponse } from '../api/types';
import { useLikes } from '../likes/LikesContext';
import { colors, radius, spacing } from '../theme';
import { timeOfDayLabels } from '../utils/format';

/** Compact list row: photo thumbnail, title, best time of day and tags. Used in the profile's "Moje spoty". */
export default function SpotRow({ spot, onPress }: { spot: PhotoSpotResponse; onPress: () => void }) {
  const [imageFailed, setImageFailed] = useState(false);
  const image = imageSource(spot.imageUrl);
  const showImage = !!image && !imageFailed;
  const { liked, count: likes } = useLikes().get(spot);

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.85 }]}
      accessibilityRole="button"
      accessibilityLabel={spot.title}
    >
      {showImage ? (
        <Image source={image!} style={styles.thumb} onError={() => setImageFailed(true)} />
      ) : (
        <View style={[styles.thumb, styles.placeholder]}>
          <Ionicons name="image-outline" size={24} color={colors.textFaint} />
        </View>
      )}
      <View style={styles.body}>
        <Text style={styles.title} numberOfLines={1}>
          {spot.title}
        </Text>
        <View style={styles.metaRow}>
          <Ionicons name="sunny-outline" size={12} color={colors.gold} />
          <Text style={styles.meta}>{timeOfDayLabels[spot.bestTimeOfDay]}</Text>
          <Ionicons name={liked ? 'heart' : 'heart-outline'} size={12} color={liked ? colors.gold : colors.textMuted} style={styles.gap} />
          <Text style={styles.meta}>{likes}</Text>
          <Ionicons name="chatbubble-outline" size={12} color={colors.textMuted} style={styles.gap} />
          <Text style={styles.meta}>{spot.commentsCount}</Text>
        </View>
        {spot.tags.length > 0 && (
          <Text style={styles.tags} numberOfLines={1}>
            {spot.tags.map((t) => `#${t}`).join('  ')}
          </Text>
        )}
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textFaint} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.sm,
    paddingRight: spacing.md,
  },
  thumb: { width: 72, height: 72, borderRadius: radius.md, backgroundColor: colors.surfaceRaised },
  placeholder: { alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, gap: 4 },
  title: { color: colors.text, fontSize: 16, fontWeight: '700' },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  meta: { color: colors.textMuted, fontSize: 13 },
  gap: { marginLeft: spacing.sm },
  tags: { color: colors.textFaint, fontSize: 12 },
});
