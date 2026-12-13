import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { getErrorMessage, getFieldErrors } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import PrivacyPolicyLink from '../components/PrivacyPolicyLink';
import { Button, ErrorBox, PasswordField, TextField } from '../components/ui';
import { API_BASE_URL } from '../config';
import { colors, radius, spacing } from '../theme';
import {
  compactErrors,
  validateConfirmation,
  validateEmail,
  validateNewPassword,
  validateUsername,
} from '../utils/validation';

type Mode = 'login' | 'register';
type FieldName = 'email' | 'username' | 'password' | 'confirm';
type Errors = Partial<Record<FieldName, string>>;

interface FormValues {
  email: string;
  username: string;
  password: string;
  confirm: string;
}

const EMPTY: FormValues = { email: '', username: '', password: '', confirm: '' };

function validate(mode: Mode, v: FormValues): Errors {
  if (mode === 'login') {
    return compactErrors({ email: validateEmail(v.email), password: v.password ? undefined : 'Podaj hasło.' });
  }
  return compactErrors({
    email: validateEmail(v.email),
    username: validateUsername(v.username),
    password: validateNewPassword(v.password),
    confirm: validateConfirmation(v.password, v.confirm),
  });
}

/** Login / registration form shown in the Profile tab when logged out. */
export default function AuthScreen() {
  const { login, register, sessionExpired } = useAuth();
  const [mode, setMode] = useState<Mode>('login');
  const [values, setValues] = useState<FormValues>(EMPTY);
  const [errors, setErrors] = useState<Errors>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isRegister = mode === 'register';

  const setField = (field: FieldName) => (text: string) => {
    setValues((v) => ({ ...v, [field]: text }));
    // Editing a field clears its error (and the confirmation's, which depends on the password).
    setErrors((e) => ({ ...e, [field]: undefined, ...(field === 'password' ? { confirm: undefined } : {}) }));
  };

  const switchMode = (next: Mode) => {
    if (submitting) return;
    setMode(next);
    setErrors({});
    setError(null);
  };

  const submit = async () => {
    if (submitting) return; // the keyboard "submit" key bypasses the disabled button
    setError(null);
    const found = validate(mode, values);
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setSubmitting(true);
    try {
      const email = values.email.trim();
      if (isRegister) {
        await register({ email, username: values.username.trim(), password: values.password });
      } else {
        await login({ email, password: values.password });
      }
      // On success this screen is replaced by the profile.
    } catch (e) {
      const server = getFieldErrors(e);
      const known = compactErrors({
        email: server.email,
        username: isRegister ? server.username : undefined,
        password: server.password,
      });
      if (Object.keys(known).length > 0) setErrors(known);
      else setError(getErrorMessage(e));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Ionicons name="aperture" size={56} color={colors.gold} style={{ alignSelf: 'center' }} />
        <Text style={styles.brand}>GoldenSpot</Text>
        <Text style={styles.tagline}>Zaloguj się, aby dodawać własne miejsca.</Text>

        {sessionExpired && (
          <View style={styles.notice}>
            <Ionicons name="time-outline" size={16} color={colors.gold} />
            <Text style={styles.noticeText}>Sesja wygasła. Zaloguj się ponownie.</Text>
          </View>
        )}

        <View style={styles.segment}>
          {(['login', 'register'] as const).map((m) => (
            <Pressable
              key={m}
              onPress={() => switchMode(m)}
              disabled={submitting}
              style={[styles.segmentOption, mode === m && styles.segmentActive]}
            >
              <Text style={[styles.segmentText, mode === m && styles.segmentTextActive]}>
                {m === 'login' ? 'Logowanie' : 'Rejestracja'}
              </Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.form}>
          <TextField
            label="E-mail"
            value={values.email}
            onChangeText={setField('email')}
            error={errors.email}
            editable={!submitting}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            textContentType="emailAddress"
          />
          {isRegister && (
            <TextField
              label="Nazwa użytkownika"
              value={values.username}
              onChangeText={setField('username')}
              error={errors.username}
              editable={!submitting}
              autoCapitalize="none"
              autoComplete="username"
              textContentType="username"
              hint="3–50 znaków: litery, cyfry, _ . -"
            />
          )}
          <PasswordField
            label="Hasło"
            value={values.password}
            onChangeText={setField('password')}
            error={errors.password}
            editable={!submitting}
            autoComplete={isRegister ? 'new-password' : 'current-password'}
            textContentType={isRegister ? 'newPassword' : 'password'}
            hint={isRegister ? 'Co najmniej 8 znaków, w tym litera i cyfra' : undefined}
            onSubmitEditing={isRegister ? undefined : submit}
          />
          {isRegister && (
            <PasswordField
              label="Powtórz hasło"
              value={values.confirm}
              onChangeText={setField('confirm')}
              error={errors.confirm}
              editable={!submitting}
              autoComplete="new-password"
              textContentType="newPassword"
              onSubmitEditing={submit}
            />
          )}

          {error && <ErrorBox message={error} />}

          <Button title={isRegister ? 'Załóż konto' : 'Zaloguj się'} onPress={submit} loading={submitting} />
          {isRegister && (
            <Text style={styles.consent}>Zakładając konto, akceptujesz zasady przetwarzania danych opisane w polityce prywatności.</Text>
          )}
          <PrivacyPolicyLink />
        </View>
        <Text style={styles.footer}>API: {API_BASE_URL}</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.xl, gap: spacing.lg, flexGrow: 1, justifyContent: 'center' },
  brand: { color: colors.text, fontSize: 28, fontWeight: '800', textAlign: 'center', letterSpacing: -0.5 },
  tagline: { color: colors.textMuted, fontSize: 14, textAlign: 'center', marginBottom: spacing.sm },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.goldSoft,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  noticeText: { color: colors.text, fontSize: 14, flex: 1 },
  segment: { flexDirection: 'row', backgroundColor: colors.surface, borderRadius: radius.md, padding: 4 },
  segmentOption: { flex: 1, paddingVertical: spacing.sm + 2, borderRadius: radius.sm, alignItems: 'center' },
  segmentActive: { backgroundColor: colors.surfaceRaised },
  segmentText: { color: colors.textMuted, fontWeight: '600' },
  segmentTextActive: { color: colors.gold },
  form: { gap: spacing.lg },
  consent: { color: colors.textFaint, fontSize: 12, textAlign: 'center', marginBottom: -spacing.sm },
  footer: { color: colors.textFaint, fontSize: 11, textAlign: 'center', marginTop: spacing.lg },
});
