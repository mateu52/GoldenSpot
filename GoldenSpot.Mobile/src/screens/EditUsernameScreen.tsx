import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text } from 'react-native';

import { getErrorMessage, getFieldErrors, profileApi } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Button, ErrorBox, TextField } from '../components/ui';
import type { ProfileStackScreenProps } from '../navigation/types';
import { colors, spacing } from '../theme';
import { validateUsername } from '../utils/validation';

export default function EditUsernameScreen({ navigation }: ProfileStackScreenProps<'EditUsername'>) {
  const { session, updateSession } = useAuth();
  const [username, setUsername] = useState(session?.username ?? '');
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const unchanged = username.trim() === session?.username;

  const submit = async () => {
    if (submitting || unchanged) return;
    setError(null);
    const invalid = validateUsername(username);
    setFieldError(invalid);
    if (invalid) return;

    setSubmitting(true);
    try {
      // The API returns a new token, because the username is one of its claims.
      await updateSession(await profileApi.updateUsername({ username: username.trim() }));
      navigation.popTo('ProfileHome', { notice: 'Nick został zmieniony.', noticeAt: Date.now() });
    } catch (e) {
      const server = getFieldErrors(e).username;
      if (server) setFieldError(server);
      else setError(getErrorMessage(e));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.intro}>Nowy nick zobaczą wszyscy przy Twoich spotach.</Text>
        <TextField
          label="Nazwa użytkownika"
          value={username}
          onChangeText={(text) => {
            setUsername(text);
            setFieldError(undefined);
          }}
          error={fieldError}
          editable={!submitting}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="username"
          textContentType="username"
          hint="3–50 znaków: litery, cyfry, _ . -"
          onSubmitEditing={submit}
          autoFocus
        />
        {error && <ErrorBox message={error} />}
        <Button title="Zapisz" icon="checkmark" onPress={submit} loading={submitting} disabled={unchanged} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.lg },
  intro: { color: colors.textMuted, fontSize: 14 },
});
