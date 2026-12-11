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
  View,
} from 'react-native';

import { getErrorMessage, getFieldErrors } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { Button, ErrorBox, Section, TextField as Field } from '../components/ui';
import { API_BASE_URL } from '../config';
import { colors, radius, spacing } from '../theme';

type Mode = 'login' | 'register';
type FieldName = 'email' | 'username' | 'password' | 'confirm';
type Errors = Partial<Record<FieldName, string>>;

// Rules mirror DTOs/AuthDtos.cs on the API, so most mistakes are caught before a request.
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const USERNAME_RE = /^[a-zA-Z0-9_.-]+$/;
/** A character with upper/lower case forms, i.e. a letter in any alphabet (the API checks \p{L}). */
const hasLetter = (s: string) => [...s].some((c) => c.toLowerCase() !== c.toUpperCase());
const hasDigit = (s: string) => /\d/.test(s);

interface FormValues {
  email: string;
  username: string;
  password: string;
  confirm: string;
}

function validate(mode: Mode, v: FormValues): Errors {
  const errors: Errors = {};
  const email = v.email.trim();
  if (!email) errors.email = 'Podaj adres e-mail.';
  else if (!EMAIL_RE.test(email)) errors.email = 'Podaj poprawny adres e-mail.';

  if (mode === 'login') {
    if (!v.password) errors.password = 'Podaj hasło.';
    return errors;
  }

  const username = v.username.trim();
  if (!username) errors.username = 'Podaj nazwę użytkownika.';
  else if (username.length < 3) errors.username = 'Nazwa użytkownika musi mieć co najmniej 3 znaki.';
  else if (username.length > 50) errors.username = 'Nazwa użytkownika może mieć najwyżej 50 znaków.';
  else if (!USERNAME_RE.test(username)) errors.username = 'Dozwolone są tylko litery, cyfry oraz znaki _ . -';

  if (v.password.length < 8) errors.password = 'Hasło musi mieć co najmniej 8 znaków.';
  else if (v.password.length > 100) errors.password = 'Hasło może mieć najwyżej 100 znaków.';
  else if (!hasLetter(v.password) || !hasDigit(v.password)) {
    errors.password = 'Hasło musi zawierać co najmniej jedną literę i jedną cyfrę.';
  }

  if (v.confirm !== v.password) errors.confirm = 'Hasła nie są takie same.';
  return errors;
}

export default function ProfileScreen() {
  const { session, restoring, logout } = useAuth();
  const [loggingOut, setLoggingOut] = useState(false);

  if (restoring) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.gold} size="large" />
      </View>
    );
  }

  if (session) {
    const onLogout = async () => {
      setLoggingOut(true);
      try {
        await logout();
      } finally {
        setLoggingOut(false);
      }
    };

    return (
      <ScrollView contentContainerStyle={styles.content}>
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

        <Section title="Sesja" icon="key-outline">
          <Text style={styles.muted}>
            Zalogowano do {new Date(session.expiresAt).toLocaleString('pl-PL')}
          </Text>
        </Section>

        <Button title="Wyloguj się" icon="log-out-outline" variant="outline" onPress={onLogout} loading={loggingOut} />
        <Text style={styles.footer}>API: {API_BASE_URL}</Text>
      </ScrollView>
    );
  }

  return <AuthForm />;
}

const EMPTY: FormValues = { email: '', username: '', password: '', confirm: '' };

function AuthForm() {
  const { login, register, sessionExpired } = useAuth();
  const [mode, setMode] = useState<Mode>('login');
  const [values, setValues] = useState<FormValues>(EMPTY);
  const [errors, setErrors] = useState<Errors>({});
  const [showPassword, setShowPassword] = useState(false);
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
      // On success this form unmounts (the profile view replaces it).
    } catch (e) {
      const serverErrors = getFieldErrors(e);
      const known: Errors = {
        email: serverErrors.email,
        username: isRegister ? serverErrors.username : undefined,
        password: serverErrors.password,
      };
      if (Object.values(known).some(Boolean)) {
        setErrors(known);
      } else {
        setError(getErrorMessage(e));
      }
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
          <Field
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
            <Field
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
          <Field
            label="Hasło"
            value={values.password}
            onChangeText={setField('password')}
            error={errors.password}
            editable={!submitting}
            secureTextEntry={!showPassword}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete={isRegister ? 'new-password' : 'current-password'}
            textContentType={isRegister ? 'newPassword' : 'password'}
            hint={isRegister ? 'Co najmniej 8 znaków, w tym litera i cyfra' : undefined}
            onSubmitEditing={isRegister ? undefined : submit}
          />
          {isRegister && (
            <Field
              label="Powtórz hasło"
              value={values.confirm}
              onChangeText={setField('confirm')}
              error={errors.confirm}
              editable={!submitting}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="new-password"
              textContentType="newPassword"
              onSubmitEditing={submit}
            />
          )}
          <Pressable
            onPress={() => setShowPassword((s) => !s)}
            hitSlop={8}
            style={styles.showPassword}
            accessibilityRole="switch"
            accessibilityState={{ checked: showPassword }}
          >
            <Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={16} color={colors.textMuted} />
            <Text style={styles.muted}>{showPassword ? 'Ukryj hasło' : 'Pokaż hasło'}</Text>
          </Pressable>

          {error && <ErrorBox message={error} />}

          <Button title={isRegister ? 'Załóż konto' : 'Zaloguj się'} onPress={submit} loading={submitting} />
        </View>
        <Text style={styles.footer}>API: {API_BASE_URL}</Text>
      </ScrollView>
    </KeyboardAvoidingView>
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
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.goldSoft,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  noticeText: { color: colors.text, fontSize: 14, flex: 1 },
  showPassword: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, alignSelf: 'flex-start' },
  footer: { color: colors.textFaint, fontSize: 11, textAlign: 'center', marginTop: spacing.lg },
});
