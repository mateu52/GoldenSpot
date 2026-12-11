import { Ionicons } from '@expo/vector-icons';
import axios from 'axios';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { adminApi, getErrorMessage } from '../api/client';
import type { AdminUserResponse } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { AdminBadge } from '../components/ProfileParts';
import { Button, CenteredMessage, ErrorBox, TextField } from '../components/ui';
import type { ProfileStackScreenProps } from '../navigation/types';
import { colors, radius, spacing } from '../theme';
import { confirmDestructive } from '../utils/confirm';
import { formatDayLong } from '../utils/format';

/** "1 spot", "3 spoty", "5 spotów", "22 spoty" (Polish plural). */
function spotsLabel(n: number): string {
  if (n === 1) return '1 spot';
  const last = n % 10;
  const lastTwo = n % 100;
  return last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14) ? `${n} spoty` : `${n} spotów`;
}

function errorMessage(e: unknown): string {
  // 403: the account is no longer in Admin:Emails (the server checks it live).
  if (axios.isAxiosError(e) && e.response?.status === 403) return 'Brak uprawnień do tej operacji.';
  // The route is missing: the API runs a version from before the admin panel and needs a restart.
  if (axios.isAxiosError(e) && e.response?.status === 404 && e.config?.url?.startsWith('/api/admin/users') && e.config.method === 'get')
    return 'Serwer nie ma jeszcze panelu administratora. Zrestartuj API (dotnet run), żeby wczytało nową wersję.';
  return getErrorMessage(e);
}

/** Admin panel: every account, search by username or e-mail, open a profile, delete a regular account. */
export default function AdminUsersScreen({ navigation }: ProfileStackScreenProps<'AdminUsers'>) {
  const { session } = useAuth();
  const [users, setUsers] = useState<AdminUserResponse[] | null>(null);
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const loadId = useRef(0);

  const load = useCallback(async () => {
    const id = ++loadId.current;
    try {
      const result = await adminApi.users();
      if (id !== loadId.current) return;
      setUsers(result);
      setError(null);
    } catch (e) {
      if (id === loadId.current) setError(errorMessage(e));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  // Filtered on the phone: the list is small and this answers at every keystroke.
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!users || !q) return users ?? [];
    return users.filter((u) => u.username.toLowerCase().includes(q) || u.email.toLowerCase().includes(q));
  }, [users, query]);

  const deleteUser = async (user: AdminUserResponse) => {
    setDeletingId(user.id);
    setError(null);
    try {
      await adminApi.deleteUser(user.id);
      setUsers((prev) => prev?.filter((u) => u.id !== user.id) ?? prev);
    } catch (e) {
      setError(errorMessage(e)); // e.g. 400 "Nie można usunąć konta administratora."
    } finally {
      setDeletingId(null);
    }
  };

  const confirmDelete = (user: AdminUserResponse) =>
    confirmDestructive(
      'Usunąć konto?',
      `Konto @${user.username} i ${user.spotsCount === 0 ? 'jego dane' : `jego ${spotsLabel(user.spotsCount)} ze zdjęciami`} zostaną usunięte. Tej operacji nie da się cofnąć.`,
      'Usuń konto',
      () => deleteUser(user),
    );

  if (!users) {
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
      <TextField
        label="Szukaj"
        value={query}
        onChangeText={setQuery}
        placeholder="Nick lub e-mail"
        autoCapitalize="none"
        autoCorrect={false}
        hint={`Użytkownicy: ${visible.length}${query.trim() ? ` z ${users.length}` : ''}`}
      />
      {error && (
        <View style={styles.errorBlock}>
          <ErrorBox message={error} />
          <Button title="Odśwież listę" variant="outline" icon="refresh" onPress={load} />
        </View>
      )}
    </View>
  );

  return (
    <FlatList
      data={visible}
      keyExtractor={(u) => String(u.id)}
      keyboardShouldPersistTaps="handled"
      renderItem={({ item }) => {
        const isSelf = item.id === session?.userId;
        // Admins and your own account can't be deleted (the server refuses them too).
        const canDelete = !item.isAdmin && !isSelf;
        return (
          <Pressable
            onPress={() => navigation.push('UserProfile', { userId: item.id, username: item.username })}
            accessibilityRole="button"
            accessibilityLabel={`Profil użytkownika ${item.username}`}
            style={({ pressed }) => [styles.row, pressed && { opacity: 0.8 }]}
          >
            <View style={styles.rowMain}>
              <View style={styles.nameLine}>
                <Text style={styles.username} numberOfLines={1}>
                  @{item.username}
                  {isSelf && <Text style={styles.you}> (Ty)</Text>}
                </Text>
                {item.isAdmin && <AdminBadge />}
              </View>
              <Text style={styles.email} numberOfLines={1}>
                {item.email}
              </Text>
              <Text style={styles.meta}>
                {spotsLabel(item.spotsCount)} · dołączył(a) {formatDayLong(item.createdAt)}
              </Text>
            </View>
            {canDelete &&
              (deletingId === item.id ? (
                <ActivityIndicator color={colors.danger} />
              ) : (
                <Pressable
                  onPress={() => confirmDelete(item)}
                  disabled={deletingId !== null}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel={`Usuń konto ${item.username}`}
                  style={({ pressed }) => [styles.deleteButton, pressed && { opacity: 0.7 }]}
                >
                  <Ionicons name="trash-outline" size={20} color={colors.danger} />
                </Pressable>
              ))}
            <Ionicons name="chevron-forward" size={16} color={colors.textFaint} />
          </Pressable>
        );
      }}
      ItemSeparatorComponent={() => <View style={{ height: spacing.sm }} />}
      ListHeaderComponent={header}
      ListEmptyComponent={<CenteredMessage icon="search-outline" title="Brak użytkowników pasujących do wyszukiwania." />}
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
  errorBlock: { gap: spacing.sm, alignSelf: 'stretch' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  rowMain: { flex: 1, gap: 2 },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  username: { color: colors.text, fontSize: 16, fontWeight: '700', flexShrink: 1 },
  you: { color: colors.textMuted, fontWeight: '400' },
  email: { color: colors.textMuted, fontSize: 13 },
  meta: { color: colors.textFaint, fontSize: 12 },
  deleteButton: { padding: spacing.xs },
});
