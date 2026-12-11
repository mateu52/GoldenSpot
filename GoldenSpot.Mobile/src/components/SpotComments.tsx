import { Ionicons } from '@expo/vector-icons';
import { StackActions, useNavigation, type NavigationProp } from '@react-navigation/native';
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { commentsApi, getErrorMessage, getFieldErrors } from '../api/client';
import type { CommentResponse } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import type { RootTabParamList, SharedStackParamList } from '../navigation/types';
import { colors, radius, spacing } from '../theme';
import { confirmDestructive } from '../utils/confirm';
import { formatDateTimeShort } from '../utils/format';
import { AdminBadge, Avatar } from './ProfileParts';
import { Button, ErrorBox, Section } from './ui';

const MAX_LENGTH = 500;

export interface SpotCommentsHandle {
  /** Reloads the list (pull-to-refresh of the details screen). */
  reload: () => Promise<void>;
}

type Nav = NavigationProp<SharedStackParamList & RootTabParamList>;

/**
 * "Komentarze (N)" under a spot: the list (oldest first) with author links and delete for those allowed
 * (`canDelete` from the API), and a form for logged-in users. `onCountChange` keeps the spot's counter
 * in step.
 */
const SpotComments = forwardRef<SpotCommentsHandle, { spotId: number; onCountChange?: (count: number) => void }>(
  function SpotComments({ spotId, onCountChange }, ref) {
    const { session } = useAuth();
    const navigation = useNavigation<Nav>();
    const [comments, setComments] = useState<CommentResponse[] | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [text, setText] = useState('');
    const [fieldError, setFieldError] = useState<string | null>(null);
    const [sending, setSending] = useState(false);
    const [deletingId, setDeletingId] = useState<number | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);
    const loadId = useRef(0);

    const load = useCallback(async () => {
      const id = ++loadId.current;
      try {
        const result = await commentsApi.list(spotId);
        if (id !== loadId.current) return;
        setComments(result);
        setLoadError(null);
      } catch (e) {
        if (id === loadId.current) setLoadError(getErrorMessage(e));
      }
    }, [spotId]);

    // Reload when the user changes too: canDelete is computed for the caller.
    useEffect(() => {
      load();
    }, [load, session?.userId]);

    useImperativeHandle(ref, () => ({ reload: load }), [load]);

    useEffect(() => {
      if (comments) onCountChange?.(comments.length);
    }, [comments, onCountChange]);

    const openAuthor = (c: CommentResponse) => {
      if (session?.userId === c.authorId) navigation.navigate('ProfileTab', { screen: 'ProfileHome', pop: true });
      else navigation.dispatch(StackActions.push('UserProfile', { userId: c.authorId, username: c.authorUsername }));
    };

    const submit = async () => {
      if (sending) return;
      const content = text.trim();
      if (!content) {
        setFieldError('Komentarz nie może być pusty.');
        return;
      }
      if (content.length > MAX_LENGTH) {
        setFieldError(`Komentarz może mieć najwyżej ${MAX_LENGTH} znaków.`);
        return;
      }
      setSending(true);
      setFieldError(null);
      setActionError(null);
      try {
        const added = await commentsApi.add(spotId, content);
        setComments((prev) => [...(prev ?? []), added]);
        setText('');
      } catch (e) {
        const server = getFieldErrors(e).content;
        if (server) setFieldError(server);
        else setActionError(getErrorMessage(e));
      } finally {
        setSending(false);
      }
    };

    const remove = async (c: CommentResponse) => {
      setDeletingId(c.id);
      setActionError(null);
      try {
        await commentsApi.remove(spotId, c.id);
        setComments((prev) => prev?.filter((x) => x.id !== c.id) ?? prev);
      } catch (e) {
        setActionError(getErrorMessage(e));
      } finally {
        setDeletingId(null);
      }
    };

    const confirmRemove = (c: CommentResponse) =>
      confirmDestructive(
        'Usunąć komentarz?',
        session?.userId === c.authorId
          ? 'Twój komentarz zostanie usunięty.'
          : `Komentarz użytkownika @${c.authorUsername} zostanie usunięty.`,
        'Usuń',
        () => remove(c),
      );

    const length = text.trim().length;

    return (
      <Section title={comments ? `Komentarze (${comments.length})` : 'Komentarze'} icon="chatbubbles-outline">
        {comments === null ? (
          loadError ? (
            <View style={styles.block}>
              <ErrorBox message={loadError} />
              <Button title="Spróbuj ponownie" variant="outline" icon="refresh" onPress={load} />
            </View>
          ) : (
            <ActivityIndicator color={colors.gold} />
          )
        ) : comments.length === 0 ? (
          <Text style={styles.empty}>Nikt jeszcze nie skomentował tego miejsca.</Text>
        ) : (
          <View style={styles.list}>
            {comments.map((c) => (
              <View key={c.id} style={styles.comment}>
                <Pressable onPress={() => openAuthor(c)} accessibilityLabel={`Profil użytkownika ${c.authorUsername}`}>
                  <Avatar username={c.authorUsername} size={32} />
                </Pressable>
                <View style={styles.commentBody}>
                  <View style={styles.commentHeader}>
                    <Pressable
                      onPress={() => openAuthor(c)}
                      hitSlop={6}
                      accessibilityRole="link"
                      style={({ pressed }) => [styles.authorLink, pressed && { opacity: 0.7 }]}
                    >
                      <Text style={styles.author} numberOfLines={1}>
                        @{c.authorUsername}
                      </Text>
                    </Pressable>
                    {c.authorIsAdmin && <AdminBadge />}
                    <View style={{ flex: 1 }} />
                    {c.canDelete &&
                      (deletingId === c.id ? (
                        <ActivityIndicator color={colors.danger} size="small" />
                      ) : (
                        <Pressable
                          onPress={() => confirmRemove(c)}
                          disabled={deletingId !== null}
                          hitSlop={10}
                          accessibilityRole="button"
                          accessibilityLabel="Usuń komentarz"
                        >
                          <Ionicons name="trash-outline" size={17} color={colors.danger} />
                        </Pressable>
                      ))}
                  </View>
                  <Text style={styles.date}>{formatDateTimeShort(c.createdAt)}</Text>
                  <Text style={styles.content}>{c.content}</Text>
                </View>
              </View>
            ))}
          </View>
        )}

        {actionError && <ErrorBox message={actionError} />}

        {session ? (
          <View style={styles.form}>
            <TextInput
              value={text}
              onChangeText={(v) => {
                setText(v);
                if (fieldError) setFieldError(null);
              }}
              placeholder="Dodaj komentarz…"
              placeholderTextColor={colors.textFaint}
              multiline
              maxLength={MAX_LENGTH + 50 /* trimmed spaces don't count; the check above is exact */}
              editable={!sending}
              style={[styles.input, fieldError && { borderColor: colors.danger }]}
            />
            <View style={styles.formFooter}>
              <Text style={[styles.counter, (length > MAX_LENGTH || fieldError) && { color: colors.danger }]}>
                {fieldError ?? `${length}/${MAX_LENGTH}`}
              </Text>
              <Button
                title="Wyślij"
                icon="send"
                onPress={submit}
                loading={sending}
                disabled={length === 0 || length > MAX_LENGTH}
                style={styles.send}
              />
            </View>
          </View>
        ) : (
          <View style={styles.guest}>
            <Text style={styles.empty}>Zaloguj się, aby dodać komentarz.</Text>
            <Button
              title="Zaloguj się"
              icon="log-in-outline"
              variant="outline"
              onPress={() => navigation.navigate('ProfileTab', { screen: 'ProfileHome' })}
            />
          </View>
        )}
      </Section>
    );
  },
);

export default SpotComments;

const styles = StyleSheet.create({
  block: { gap: spacing.sm },
  list: { gap: spacing.md },
  empty: { color: colors.textMuted, fontSize: 14 },
  comment: { flexDirection: 'row', gap: spacing.sm },
  commentBody: { flex: 1, gap: 2 },
  commentHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  authorLink: { flexShrink: 1 },
  author: { color: colors.gold, fontSize: 14, fontWeight: '700' },
  date: { color: colors.textFaint, fontSize: 11 },
  content: { color: colors.text, fontSize: 14, lineHeight: 20, marginTop: 2 },
  form: { gap: spacing.sm, marginTop: spacing.xs },
  input: {
    minHeight: 72,
    maxHeight: 180,
    color: colors.text,
    fontSize: 14,
    padding: spacing.md,
    textAlignVertical: 'top',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceRaised,
  },
  formFooter: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  counter: { flex: 1, color: colors.textFaint, fontSize: 12 },
  send: { paddingHorizontal: spacing.lg },
  guest: { gap: spacing.sm, marginTop: spacing.xs },
});
