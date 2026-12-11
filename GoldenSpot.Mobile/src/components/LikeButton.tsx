import { Ionicons } from '@expo/vector-icons';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { PhotoSpotResponse } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { useLikes } from '../likes/LikesContext';
import type { RootTabParamList } from '../navigation/types';
import { colors, radius, spacing } from '../theme';
import { confirmAction } from '../utils/confirm';

type LikeableSpot = Pick<PhotoSpotResponse, 'id' | 'likesCount' | 'isLikedByMe'>;

/**
 * Heart with the like count. A guest is offered the login screen. `large` is the details screen's
 * button; the default is the compact one for cards.
 */
export default function LikeButton({ spot, large = false }: { spot: LikeableSpot; large?: boolean }) {
  const { session } = useAuth();
  const likes = useLikes();
  const navigation = useNavigation<NavigationProp<RootTabParamList>>();
  const { liked, count } = likes.get(spot);

  const onPress = () => {
    if (!session) {
      confirmAction(
        'Zaloguj się, aby polubić',
        'Polubione spoty zapiszą się w Twoim profilu.',
        'Zaloguj się',
        () => navigation.navigate('ProfileTab', { screen: 'ProfileHome' }),
      );
      return;
    }
    likes.toggle(spot);
  };

  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityState={{ selected: liked }}
      accessibilityLabel={`${liked ? 'Cofnij polubienie' : 'Polub'}, polubienia: ${count}`}
      style={({ pressed }) => [large ? styles.large : styles.compact, liked && large && styles.largeLiked, pressed && { opacity: 0.7 }]}
    >
      <Ionicons name={liked ? 'heart' : 'heart-outline'} size={large ? 20 : 16} color={liked ? colors.gold : colors.textMuted} />
      <Text style={[large ? styles.largeText : styles.compactText, liked && { color: colors.gold }]}>
        {large ? (liked ? `Lubisz to · ${count}` : `Polub · ${count}`) : count}
      </Text>
    </Pressable>
  );
}

/** Read-only comment count (speech bubble) for cards. */
export function CommentCount({ count }: { count: number }) {
  return (
    <View style={styles.compact} accessibilityLabel={`Komentarze: ${count}`}>
      <Ionicons name="chatbubble-outline" size={15} color={colors.textMuted} />
      <Text style={styles.compactText}>{count}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  compact: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  compactText: { color: colors.textMuted, fontSize: 13, fontWeight: '600' },
  large: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  largeLiked: { borderColor: colors.gold, backgroundColor: colors.goldSoft },
  largeText: { color: colors.text, fontSize: 14, fontWeight: '700' },
});
