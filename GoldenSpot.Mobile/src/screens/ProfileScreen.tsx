import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';

import { getErrorMessage } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Button, Section } from '../components/ui';
import { API_BASE_URL } from '../config';
import { colors, radius, spacing } from '../theme';

type Mode = 'login' | 'register';

export default function ProfileScreen() {
  const { session, restoring, logout } = useAuth();

  if (restoring) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.gold} size="large" />
      </View>
    );
  }

  if (session) {
    return (
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{session.username.slice(0, 1).toUpperCase()}</Text>
        </View>
        <Text style={styles.username}>@{session.username}</Text>
        <Text style={styles.email}>{session.email}</Text>

        <Section title="Sesja" icon="key-outline">
          <Text style={styles.muted}>
            Token ważny do {new Date(session.expiresAt).toLocaleString('pl-PL')}
          </Text>
        </Section>

        <Button title="Wyloguj się" icon="log-out-outline" variant="outline" onPress={logout} />
        <Text style={styles.footer}>API: {API_BASE_URL}</Text>
      </ScrollView>
    );
  }

  return <AuthForm />;
}

function AuthForm() {
  const { login, register } = useAuth();
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isRegister = mode === 'register';
  const canSubmit =
    email.trim().length > 0 && password.length > 0 && (!isRegister || username.trim().length > 0);

  const switchMode = (next: Mode) => {
    setMode(next);
    setError(null);
  };

  const submit = async () => {
    setError(null);
    if (isRegister && password.length < 8) {
      setError('Hasło musi mieć co najmniej 8 znaków.');
      return;
    }
    setSubmitting(true);
    try {
      if (isRegister) {
        await register({ email: email.trim(), username: username.trim(), password });
      } else {
        await login({ email: email.trim(), password });
      }
      setPassword('');
    } catch (e) {
      setError(getErrorMessage(e));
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

        <View style={styles.segment}>
          {(['login', 'register'] as const).map((m) => (
            <Pressable key={m} onPress={() => switchMode(m)} style={[styles.segmentOption, mode === m && styles.segmentActive]}>
              <Text style={[styles.segmentText, mode === m && styles.segmentTextActive]}>
                {m === 'login' ? 'Logowanie' : 'Rejestracja'}
              </Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.form}>
          <Field
            label="E-mail"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            textContentType="emailAddress"
          />
          {isRegister && (
            <Field
              label="Nazwa użytkownika"
              value={username}
              onChangeText={setUsername}
              autoCapitalize="none"
              autoComplete="username"
              textContentType="username"
              hint="3–50 znaków: litery, cyfry, _ . -"
            />
          )}
          <Field
            label="Hasło"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoCapitalize="none"
            autoComplete={isRegister ? 'new-password' : 'current-password'}
            textContentType={isRegister ? 'newPassword' : 'password'}
            hint={isRegister ? 'Co najmniej 8 znaków' : undefined}
            onSubmitEditing={canSubmit ? submit : undefined}
          />

          {error && (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle-outline" size={16} color={colors.danger} />
              <Text style={styles.errorText}>{error}</Text>
            </View>
          )}

          <Button
            title={isRegister ? 'Załóż konto' : 'Zaloguj się'}
            onPress={submit}
            loading={submitting}
            disabled={!canSubmit}
          />
        </View>
        <Text style={styles.footer}>API: {API_BASE_URL}</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Field({ label, hint, ...props }: TextInputProps & { label: string; hint?: string }) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        {...props}
        placeholderTextColor={colors.textFaint}
        selectionColor={colors.gold}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={[styles.input, focused && { borderColor: colors.gold }]}
      />
      {hint && <Text style={styles.hint}>{hint}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
  content: { padding: spacing.xl, gap: spacing.lg, flexGrow: 1, justifyContent: 'center' },
  brand: { color: colors.text, fontSize: 28, fontWeight: '800', textAlign: 'center', letterSpacing: -0.5 },
  tagline: { color: colors.textMuted, fontSize: 14, textAlign: 'center', marginBottom: spacing.sm },
  segment: { flexDirection: 'row', backgroundColor: colors.surface, borderRadius: radius.md, padding: 4 },
  segmentOption: { flex: 1, paddingVertical: spacing.sm + 2, borderRadius: radius.sm, alignItems: 'center' },
  segmentActive: { backgroundColor: colors.surfaceRaised },
  segmentText: { color: colors.textMuted, fontWeight: '600' },
  segmentTextActive: { color: colors.gold },
  form: { gap: spacing.lg },
  label: { color: colors.textMuted, fontSize: 13, fontWeight: '600' },
  input: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    color: colors.text,
    fontSize: 16,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  hint: { color: colors.textFaint, fontSize: 12 },
  errorBox: {
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'flex-start',
    backgroundColor: 'rgba(229, 103, 92, 0.1)',
    borderRadius: radius.sm,
    padding: spacing.md,
  },
  errorText: { color: colors.danger, fontSize: 14, flex: 1, lineHeight: 20 },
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
  },
  avatarText: { color: colors.gold, fontSize: 36, fontWeight: '800' },
  username: { color: colors.text, fontSize: 22, fontWeight: '700', textAlign: 'center' },
  email: { color: colors.textMuted, fontSize: 14, textAlign: 'center', marginTop: -spacing.sm },
  muted: { color: colors.textMuted, fontSize: 14 },
  footer: { color: colors.textFaint, fontSize: 11, textAlign: 'center', marginTop: spacing.lg },
});
