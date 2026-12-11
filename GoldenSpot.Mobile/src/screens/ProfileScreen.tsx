import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { getErrorMessage, profileApi, spotsApi } from '../api/client';
import type { PhotoSpotResponse, ProfileResponse } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import SpotRow from '../components/SpotRow';
import { Button, CenteredMessage, ErrorBox, type IconName } from '../components/ui';
import { API_BASE_URL } from '../config';
import type { ProfileStackScreenProps } from '../navigation/types';
import { colors, radius, spacing } from '../theme';
import { timeOfDayLabels } from '../utils/format';
import AuthScreen from './AuthScreen';

type Props = ProfileStackScreenProps<'ProfileHome'>;

export default function ProfileScreen(props: Props) {
  const { session, restoring } = useAuth();

  if (restoring) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.gold} size="large" />
      </View>
    );
  }

  return session ? <ProfileHome {...props} /> : <AuthScreen />;
}

const formatDay = (iso: string) =>
  new Date(iso).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', year: 'numeric' });

function ProfileHome({ navigation, route }: Props) {
  const { session, logout } = useAuth();
  const [profile, setProfile] = useState<ProfileResponse | null>(null);
  const [spots, setSpots] = useState<PhotoSpotResponse[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  /** Ignores responses of superseded loads (e.g. focus + pull-to-refresh at once). */
  const loadId = useRef(0);

  const load = useCallback(async () => {
    const id = ++loadId.current;
    try {
      const [p, s] = await Promise.all([profileApi.get(), spotsApi.mine()]);
      if (id !== loadId.current) return;
      setProfile(p);
      setSpots(s);
      setError(null);
    } catch (e) {
      // A 401 logs out globally (AuthContext); anything else is shown with a retry button.
      if (id === loadId.current) setError(getErrorMessage(e));
    }
  }, []);

  // Reload whenever the screen comes into view: after adding a spot, changing a photo or the username.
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

  // Success banner from EditUsername / ChangePassword, hidden after a few seconds.
  const notice = route.params?.notice;
  const noticeAt = route.params?.noticeAt;
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => navigation.setParams({ notice: undefined, noticeAt: undefined }), 5000);
    return () => clearTimeout(timer);
  }, [notice, noticeAt, navigation]);

  const onLogout = async () => {
    setLoggingOut(true);
    try {
      await logout();
    } finally {
      setLoggingOut(false);
    }
  };

  if (!session) return null;

  const stats = profile?.stats;
  const header = (
    <View style={styles.header}>
      {notice && (
        <View style={styles.notice}>
          <Ionicons name="checkmark-circle" size={18} color={colors.gold} />
          <Text style={styles.noticeText}>{notice}</Text>
        </View>
      )}

      <View style={styles.avatar}>
        <Text style={styles.avatarText}>{session.username.slice(0, 1).toUpperCase()}</Text>
      </View>
      <Text style={styles.username}>@{session.username}</Text>
      <Text style={styles.email}>{session.email}</Text>
      {session.isAdmin && (
        <View style={styles.adminBadge}>
          <Ionicons name="shield-checkmark" size={14} color={colors.gold} />
          <Text style={styles.adminText}>Administrator</Text>
        </View>
      )}
      {profile && <Text style={styles.joined}>Dołączył(a) {formatDay(profile.createdAt)}</Text>}

      {error && (
        <View style={styles.errorBlock}>
          <ErrorBox message={error} />
          <Button title="Spróbuj ponownie" variant="outline" icon="refresh" onPress={load} />
        </View>
      )}

      {stats ? (
        <View style={styles.stats}>
          <Stat icon="location-outline" label="Spoty" value={String(stats.spotsCount)} />
          <Stat icon="image-outline" label="Ze zdjęciem" value={String(stats.spotsWithPhotoCount)} />
          <Stat icon="pricetags-outline" label="Tagi" value={String(stats.tagsCount)} />
          <Stat
            icon="sunny-outline"
            label="Ulubiona pora"
            value={stats.favoriteTimeOfDay ? timeOfDayLabels[stats.favoriteTimeOfDay] : '—'}
          />
          <Stat icon="calendar-outline" label="Ostatni spot" value={stats.lastSpotAt ? formatDay(stats.lastSpotAt) : '—'} />
        </View>
      ) : (
        !error && <ActivityIndicator color={colors.gold} style={{ marginVertical: spacing.lg }} />
      )}

      <View style={styles.actions}>
        <Button
          title="Zmień nick"
          icon="create-outline"
          variant="outline"
          onPress={() => navigation.navigate('EditUsername')}
          style={styles.action}
        />
        <Button
          title="Zmień hasło"
          icon="key-outline"
          variant="outline"
          onPress={() => navigation.navigate('ChangePassword')}
          style={styles.action}
        />
      </View>

      <Text style={styles.sectionTitle}>Moje spoty</Text>
    </View>
  );

  const footer = (
    <View style={styles.footerBlock}>
      <Button title="Wyloguj się" icon="log-out-outline" variant="ghost" onPress={onLogout} loading={loggingOut} />
      <Text style={styles.footer}>API: {API_BASE_URL}</Text>
    </View>
  );

  return (
    <FlatList
      data={spots ?? []}
      keyExtractor={(s) => String(s.id)}
      renderItem={({ item }) => (
        <SpotRow spot={item} onPress={() => navigation.navigate('SpotDetails', { spotId: item.id, spot: item })} />
      )}
      ItemSeparatorComponent={() => <View style={{ height: spacing.sm }} />}
      ListHeaderComponent={header}
      ListEmptyComponent={
        spots ? (
          <CenteredMessage
            icon="camera-outline"
            title="Nie dodałeś jeszcze żadnego spotu"
            message="Podziel się miejscem, w którym światło robi robotę."
            action={<Button title="Dodaj spot" icon="add-circle-outline" onPress={() => navigation.navigate('AddSpotTab')} />}
          />
        ) : undefined
      }
      ListFooterComponent={footer}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.gold} colors={[colors.gold]} />
      }
    />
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
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl, flexGrow: 1 },
  header: { gap: spacing.md, marginBottom: spacing.md },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.goldSoft,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  noticeText: { color: colors.text, fontSize: 14, flex: 1 },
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
  username: { color: colors.text, fontSize: 22, fontWeight: '700', textAlign: 'center' },
  email: { color: colors.textMuted, fontSize: 14, textAlign: 'center', marginTop: -spacing.sm },
  adminBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    alignSelf: 'center',
    backgroundColor: colors.goldSoft,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
  },
  adminText: { color: colors.gold, fontSize: 12, fontWeight: '700', letterSpacing: 0.5 },
  joined: { color: colors.textFaint, fontSize: 12, textAlign: 'center' },
  errorBlock: { gap: spacing.sm },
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
  actions: { flexDirection: 'row', gap: spacing.md },
  action: { flex: 1 },
  sectionTitle: { color: colors.text, fontSize: 18, fontWeight: '700', marginTop: spacing.md },
  footerBlock: { marginTop: spacing.xl, gap: spacing.sm },
  footer: { color: colors.textFaint, fontSize: 11, textAlign: 'center' },
});
