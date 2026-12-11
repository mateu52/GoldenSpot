import { useFocusEffect } from '@react-navigation/native';
import axios from 'axios';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { getErrorMessage, usersApi } from '../api/client';
import type { PublicProfileResponse } from '../api/types';
import { AdminBadge, Avatar, ProfileStatsGrid } from '../components/ProfileParts';
import SpotRow from '../components/SpotRow';
import { Button, CenteredMessage, ErrorBox } from '../components/ui';
import type { UserProfileScreenProps } from '../navigation/types';
import { colors, spacing } from '../theme';
import { formatDayLong } from '../utils/format';

/** Public profile of a spot's author: username, join date, stats and their spots (no e-mail). */
export default function UserProfileScreen({ route, navigation }: UserProfileScreenProps) {
  const { userId } = route.params;
  const [profile, setProfile] = useState<PublicProfileResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  /** Ignores responses of superseded loads (e.g. a retry while the first request is still running). */
  const loadId = useRef(0);

  const load = useCallback(async () => {
    const id = ++loadId.current;
    try {
      const result = await usersApi.get(userId);
      if (id !== loadId.current) return;
      setProfile(result);
      setError(null);
      setNotFound(false);
      navigation.setOptions({ title: `@${result.username}` });
    } catch (e) {
      if (id !== loadId.current) return;
      if (axios.isAxiosError(e) && e.response?.status === 404) setNotFound(true);
      else setError(getErrorMessage(e));
    }
  }, [userId, navigation]);

  // Reloads on every focus, so a spot edited or deleted further up the stack is up to date on "back".
  // The last data stays on screen while it reloads.
  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  if (notFound) {
    return <CenteredMessage icon="person-remove-outline" title="Nie znaleziono użytkownika." />;
  }

  if (!profile) {
    return (
      <View style={styles.centered}>
        {error ? (
          <View style={styles.errorBlock}>
            <ErrorBox message={error} />
            <Button title="Spróbuj ponownie" variant="outline" icon="refresh" onPress={load} />
          </View>
        ) : (
          <ActivityIndicator color={colors.gold} size="large" />
        )}
      </View>
    );
  }

  const header = (
    <View style={styles.header}>
      <Avatar username={profile.username} />
      <Text style={styles.username}>@{profile.username}</Text>
      {profile.isAdmin && <AdminBadge full />}
      <Text style={styles.joined}>Dołączył(a) {formatDayLong(profile.createdAt)}</Text>
      {/* A failed refresh keeps the last data on screen and shows why it couldn't update. */}
      {error && (
        <View style={styles.errorBlock}>
          <ErrorBox message={error} />
          <Button title="Spróbuj ponownie" variant="outline" icon="refresh" onPress={load} />
        </View>
      )}
      <ProfileStatsGrid stats={profile.stats} />
      <Text style={styles.sectionTitle}>Spoty użytkownika</Text>
    </View>
  );

  return (
    <FlatList
      data={profile.spots}
      keyExtractor={(s) => String(s.id)}
      renderItem={({ item }) => (
        // push, not navigate: opens a new details screen on top, so "back" returns here.
        <SpotRow spot={item} onPress={() => navigation.push('SpotDetails', { spotId: item.id, spot: item })} />
      )}
      ItemSeparatorComponent={() => <View style={{ height: spacing.sm }} />}
      ListHeaderComponent={header}
      ListEmptyComponent={<Text style={styles.empty}>Ten użytkownik nie dodał jeszcze żadnego spotu.</Text>}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.gold} colors={[colors.gold]} />
      }
    />
  );
}

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
    backgroundColor: colors.background,
  },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl, flexGrow: 1 },
  header: { gap: spacing.md, marginBottom: spacing.md },
  username: { color: colors.text, fontSize: 22, fontWeight: '700', textAlign: 'center' },
  joined: { color: colors.textFaint, fontSize: 12, textAlign: 'center' },
  errorBlock: { gap: spacing.sm, alignSelf: 'stretch' },
  sectionTitle: { color: colors.text, fontSize: 18, fontWeight: '700', marginTop: spacing.md },
  empty: { color: colors.textMuted, fontSize: 14, textAlign: 'center', marginTop: spacing.lg },
});
