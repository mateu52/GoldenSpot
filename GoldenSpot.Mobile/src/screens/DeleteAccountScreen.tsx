import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';

import { getErrorMessage, getFieldErrors, profileApi } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Button, ErrorBox, PasswordField } from '../components/ui';
import type { ProfileStackScreenProps } from '../navigation/types';
import { colors, radius, spacing } from '../theme';
import { notify } from '../utils/confirm';

/**
 * Deletes the user's own account for good (required by Google Play): asks for the current password,
 * calls DELETE /api/profile, then logs out and goes back to the spot list.
 */
export default function DeleteAccountScreen({ navigation }: ProfileStackScreenProps<'DeleteAccount'>) {
  const { session, logout } = useAuth();
  const [password, setPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const submit = async () => {
    if (submitting) return;
    setError(null);
    if (!password) {
      setPasswordError('Podaj obecne hasło.');
      return;
    }

    setSubmitting(true);
    try {
      await profileApi.deleteAccount({ currentPassword: password });
    } catch (e) {
      const field = getFieldErrors(e).currentPassword;
      if (field) setPasswordError(field);
      else setError(getErrorMessage(e));
      setSubmitting(false);
      return;
    }

    // The account is gone on the server; forget the session and leave the profile tab.
    await logout();
    navigation.popToTop();
    navigation.navigate('SpotsTab', { screen: 'SpotsList', params: { refreshAt: Date.now() }, pop: true });
    notify('Konto usunięte', 'Twoje konto, spoty, polubienia, komentarze i zdjęcia zostały usunięte.');
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.warning}>
          <Ionicons name="warning-outline" size={22} color={colors.danger} />
          <View style={{ flex: 1, gap: spacing.xs }}>
            <Text style={styles.warningTitle}>Tej operacji nie można cofnąć</Text>
            <Text style={styles.warningText}>
              Usuniemy konto{session ? ` @${session.username}` : ''} razem z Twoimi spotami, wgranymi zdjęciami,
              polubieniami i komentarzami. Nie da się ich później odzyskać.
            </Text>
          </View>
        </View>
        <PasswordField
          label="Obecne hasło"
          value={password}
          onChangeText={(text) => {
            setPassword(text);
            setPasswordError(undefined);
          }}
          error={passwordError}
          editable={!submitting}
          autoComplete="current-password"
          textContentType="password"
          onSubmitEditing={submit}
          hint="Potwierdź, że to Ty"
        />
        {error && <ErrorBox message={error} />}
        <Button title="Usuń konto na zawsze" icon="trash-outline" variant="danger" onPress={submit} loading={submitting} />
        <Button title="Anuluj" variant="ghost" onPress={() => navigation.goBack()} disabled={submitting} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.lg },
  warning: {
    flexDirection: 'row',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.danger,
    backgroundColor: 'rgba(229, 103, 92, 0.08)',
  },
  warningTitle: { color: colors.danger, fontSize: 15, fontWeight: '700' },
  warningText: { color: colors.textMuted, fontSize: 14, lineHeight: 20 },
});
