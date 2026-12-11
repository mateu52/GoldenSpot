import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text } from 'react-native';

import { getErrorMessage, getFieldErrors, profileApi } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Button, ErrorBox, PasswordField } from '../components/ui';
import type { ProfileStackScreenProps } from '../navigation/types';
import { colors, spacing } from '../theme';
import { compactErrors, validateConfirmation, validateNewPassword } from '../utils/validation';

type FieldName = 'currentPassword' | 'newPassword' | 'confirm';
type Errors = Partial<Record<FieldName, string>>;

export default function ChangePasswordScreen({ navigation }: ProfileStackScreenProps<'ChangePassword'>) {
  const { updateSession } = useAuth();
  const [values, setValues] = useState<Record<FieldName, string>>({ currentPassword: '', newPassword: '', confirm: '' });
  const [errors, setErrors] = useState<Errors>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const setField = (field: FieldName) => (text: string) => {
    setValues((v) => ({ ...v, [field]: text }));
    setErrors((e) => ({ ...e, [field]: undefined, ...(field === 'newPassword' ? { confirm: undefined } : {}) }));
  };

  const submit = async () => {
    if (submitting) return;
    setError(null);
    const found = compactErrors({
      currentPassword: values.currentPassword ? undefined : 'Podaj obecne hasło.',
      newPassword:
        validateNewPassword(values.newPassword) ??
        (values.newPassword === values.currentPassword ? 'Nowe hasło musi się różnić od obecnego.' : undefined),
      confirm: validateConfirmation(values.newPassword, values.confirm),
    });
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setSubmitting(true);
    try {
      // Other devices are logged out; this one gets a new token so it stays logged in.
      await updateSession(
        await profileApi.changePassword({ currentPassword: values.currentPassword, newPassword: values.newPassword }),
      );
      navigation.popTo('ProfileHome', {
        notice: 'Hasło zostało zmienione. Inne urządzenia zostały wylogowane.',
        noticeAt: Date.now(),
      });
    } catch (e) {
      const server = getFieldErrors(e);
      const known = compactErrors({ currentPassword: server.currentPassword, newPassword: server.newPassword });
      if (Object.keys(known).length > 0) setErrors(known);
      else setError(getErrorMessage(e));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.intro}>Po zmianie hasła wszystkie inne urządzenia zostaną wylogowane.</Text>
        <PasswordField
          label="Obecne hasło"
          value={values.currentPassword}
          onChangeText={setField('currentPassword')}
          error={errors.currentPassword}
          editable={!submitting}
          autoComplete="current-password"
          textContentType="password"
          autoFocus
        />
        <PasswordField
          label="Nowe hasło"
          value={values.newPassword}
          onChangeText={setField('newPassword')}
          error={errors.newPassword}
          editable={!submitting}
          autoComplete="new-password"
          textContentType="newPassword"
          hint="Co najmniej 8 znaków, w tym litera i cyfra"
        />
        <PasswordField
          label="Powtórz nowe hasło"
          value={values.confirm}
          onChangeText={setField('confirm')}
          error={errors.confirm}
          editable={!submitting}
          autoComplete="new-password"
          textContentType="newPassword"
          onSubmitEditing={submit}
        />
        {error && <ErrorBox message={error} />}
        <Button title="Zmień hasło" icon="key-outline" onPress={submit} loading={submitting} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.lg },
  intro: { color: colors.textMuted, fontSize: 14 },
});
