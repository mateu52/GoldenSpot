import { Ionicons } from '@expo/vector-icons';
import axios from 'axios';
import * as Location from 'expo-location';
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { getErrorMessage, spotsApi } from '../api/client';
import type { PhotoSpotRequest, TimeOfDay } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { Button, CenteredMessage, ErrorBox, Section, TagChip, TextField, type IconName } from '../components/ui';
import type { RootTabScreenProps } from '../navigation/types';
import { colors, radius, spacing } from '../theme';
import { timeOfDayLabels } from '../utils/format';

/** The subset of the backend `TimeOfDay` enum offered in the form, in chronological order. */
const TIME_OPTIONS: { value: TimeOfDay; icon: IconName }[] = [
  { value: 'Sunrise', icon: 'sunny-outline' },
  { value: 'GoldenHourMorning', icon: 'partly-sunny-outline' },
  { value: 'GoldenHourEvening', icon: 'partly-sunny' },
  { value: 'Sunset', icon: 'sunny' },
  { value: 'BlueHour', icon: 'cloudy-night-outline' },
  { value: 'Night', icon: 'moon-outline' },
];

// Limits mirror DTOs/PhotoSpotDtos.cs and AppDbContext (tags are cut to 50 chars server-side).
const MAX_TITLE = 200;
const MAX_DESCRIPTION = 2000;
const MAX_CAMERA = 500;
const MAX_URL = 2048;
const MAX_TAG = 50;

// iOS needs the punctuation pad for '-' and '.'; Android's numeric pad already has them.
const COORD_KEYBOARD = Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'numeric';

interface FormState {
  title: string;
  description: string;
  cameraSettings: string;
  imageUrl: string;
  bestTimeOfDay: TimeOfDay | null;
  tags: string;
  latitude: string;
  longitude: string;
}

const EMPTY_FORM: FormState = {
  title: '',
  description: '',
  cameraSettings: '',
  imageUrl: '',
  bestTimeOfDay: null,
  tags: '',
  latitude: '',
  longitude: '',
};

type FieldErrors = Partial<Record<keyof FormState, string>>;

/** "jezioro, #Zachód ,, krajobraz" -> ["jezioro", "zachód", "krajobraz"] (deduped like the API does). */
function parseTags(raw: string): string[] {
  const seen = new Set<string>();
  for (const part of raw.split(',')) {
    const tag = part.trim().replace(/^#+/, '').toLowerCase().slice(0, MAX_TAG);
    if (tag) seen.add(tag);
  }
  return [...seen];
}

/** Accepts both "50.06" and "50,06" (Polish keyboards). Returns NaN for anything else. */
function parseCoordinate(raw: string): number {
  const text = raw.trim().replace(',', '.');
  return /^-?\d+(\.\d+)?$/.test(text) ? Number(text) : NaN;
}

function validate(form: FormState): { errors: FieldErrors; request?: PhotoSpotRequest } {
  const errors: FieldErrors = {};
  const title = form.title.trim();
  const imageUrl = form.imageUrl.trim();
  const latitude = parseCoordinate(form.latitude);
  const longitude = parseCoordinate(form.longitude);

  if (!title) errors.title = 'Podaj tytuł.';
  if (imageUrl && !/^https?:\/\/\S+\.\S+$/i.test(imageUrl)) {
    errors.imageUrl = 'Link musi zaczynać się od http:// lub https://';
  }
  if (!form.bestTimeOfDay) errors.bestTimeOfDay = 'Wybierz najlepszą porę dnia.';
  if (!form.latitude.trim()) errors.latitude = 'Podaj szerokość.';
  else if (Number.isNaN(latitude) || latitude < -90 || latitude > 90) errors.latitude = 'Zakres −90 … 90.';
  if (!form.longitude.trim()) errors.longitude = 'Podaj długość.';
  else if (Number.isNaN(longitude) || longitude < -180 || longitude > 180) errors.longitude = 'Zakres −180 … 180.';

  if (Object.keys(errors).length > 0) return { errors };

  const description = form.description.trim();
  const cameraSettings = form.cameraSettings.trim();
  return {
    errors,
    request: {
      title,
      description: description || null,
      cameraSettings: cameraSettings || null,
      imageUrl: imageUrl || null,
      bestTimeOfDay: form.bestTimeOfDay!,
      latitude,
      longitude,
      tags: parseTags(form.tags),
    },
  };
}

export default function AddSpotScreen({ navigation }: RootTabScreenProps<'AddSpotTab'>) {
  const { session, restoring } = useAuth();

  if (restoring) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.gold} size="large" />
      </View>
    );
  }

  if (!session) {
    return (
      <CenteredMessage
        icon="lock-closed-outline"
        title="Zaloguj się, aby dodać spot"
        message="Dodawanie miejsc jest dostępne tylko dla zalogowanych użytkowników. Zaloguj się lub załóż konto w zakładce Profil."
        action={
          <Button
            title="Przejdź do profilu"
            icon="person-circle-outline"
            onPress={() => navigation.navigate('ProfileTab')}
          />
        }
      />
    );
  }

  return <AddSpotForm navigation={navigation} />;
}

function AddSpotForm({ navigation }: Pick<RootTabScreenProps<'AddSpotTab'>, 'navigation'>) {
  const { logout } = useAuth();
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [locating, setLocating] = useState(false);
  const [gpsAccuracy, setGpsAccuracy] = useState<number | null>(null);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (fieldErrors[key]) setFieldErrors((prev) => ({ ...prev, [key]: undefined }));
    if (key === 'latitude' || key === 'longitude') setGpsAccuracy(null);
  };

  const tagPreview = parseTags(form.tags);

  const fillFromGps = async () => {
    setLocating(true);
    setError(null);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setError('Brak zgody na lokalizację. Włącz ją w ustawieniach telefonu lub wpisz współrzędne ręcznie.');
        return;
      }
      // The user is standing at the spot, so ask for a fresh, accurate fix instead of a cached one.
      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      setForm((prev) => ({
        ...prev,
        latitude: position.coords.latitude.toFixed(6),
        longitude: position.coords.longitude.toFixed(6),
      }));
      setFieldErrors((prev) => ({ ...prev, latitude: undefined, longitude: undefined }));
      setGpsAccuracy(position.coords.accuracy ?? null);
    } catch {
      setError('Nie udało się ustalić lokalizacji. Sprawdź, czy GPS jest włączony, albo wpisz współrzędne ręcznie.');
    } finally {
      setLocating(false);
    }
  };

  const submit = async () => {
    setError(null);
    const { errors, request } = validate(form);
    setFieldErrors(errors);
    if (!request) {
      setError('Popraw zaznaczone pola.');
      return;
    }

    setSubmitting(true);
    try {
      await spotsApi.create(request);
      setForm(EMPTY_FORM);
      setFieldErrors({});
      setGpsAccuracy(null);
      // Back to the root of the Spots stack and force a reload so the new spot shows up at once.
      navigation.navigate('SpotsTab', { screen: 'SpotsList', params: { refreshAt: Date.now() }, pop: true });
    } catch (e) {
      if (axios.isAxiosError(e) && e.response?.status === 401) {
        Alert.alert('Sesja wygasła', 'Zaloguj się ponownie w zakładce Profil, aby dodać spot.');
        await logout();
        return;
      }
      setError(getErrorMessage(e));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.intro}>Podziel się miejscem, w którym światło robi robotę.</Text>

        <Section title="Miejsce" icon="camera-outline">
          <TextField
            label="Tytuł *"
            value={form.title}
            onChangeText={(v) => set('title', v)}
            placeholder="np. Molo w Sopocie o świcie"
            maxLength={MAX_TITLE}
            error={fieldErrors.title}
          />
          <TextField
            label="Opis"
            value={form.description}
            onChangeText={(v) => set('description', v)}
            placeholder="Jak dojść, skąd kadrować, na co uważać…"
            multiline
            maxLength={MAX_DESCRIPTION}
          />
          <TextField
            label="Ustawienia aparatu"
            value={form.cameraSettings}
            onChangeText={(v) => set('cameraSettings', v)}
            placeholder="24mm, f/8, ISO 100"
            autoCapitalize="none"
            maxLength={MAX_CAMERA}
          />
          <TextField
            label="Link do zdjęcia (opcjonalnie)"
            value={form.imageUrl}
            onChangeText={(v) => set('imageUrl', v)}
            placeholder="https://…"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            maxLength={MAX_URL}
            error={fieldErrors.imageUrl}
          />
        </Section>

        <Section title="Najlepsza pora dnia *" icon="sunny-outline">
          <View style={styles.timeGrid}>
            {TIME_OPTIONS.map(({ value, icon }) => {
              const selected = form.bestTimeOfDay === value;
              return (
                <Pressable
                  key={value}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  onPress={() => set('bestTimeOfDay', value)}
                  style={({ pressed }) => [
                    styles.timeOption,
                    selected && styles.timeOptionSelected,
                    pressed && { opacity: 0.8 },
                  ]}
                >
                  <Ionicons name={icon} size={18} color={selected ? colors.gold : colors.textMuted} />
                  <Text style={[styles.timeText, selected && styles.timeTextSelected]}>{timeOfDayLabels[value]}</Text>
                </Pressable>
              );
            })}
          </View>
          {fieldErrors.bestTimeOfDay && <Text style={styles.fieldError}>{fieldErrors.bestTimeOfDay}</Text>}
        </Section>

        <Section title="Tagi" icon="pricetags-outline">
          <TextField
            label="Tagi (oddzielone przecinkami)"
            value={form.tags}
            onChangeText={(v) => set('tags', v)}
            placeholder="jezioro, zachód, krajobraz"
            autoCapitalize="none"
          />
          {tagPreview.length > 0 && (
            <View style={styles.tags}>
              {tagPreview.map((tag) => (
                <TagChip key={tag} label={tag} />
              ))}
            </View>
          )}
        </Section>

        <Section title="Lokalizacja *" icon="location-outline">
          <Button
            title={locating ? 'Ustalanie pozycji…' : 'Pobierz moją lokalizację GPS'}
            icon="navigate"
            variant="outline"
            onPress={fillFromGps}
            loading={locating}
            disabled={submitting}
          />
          {gpsAccuracy !== null && (
            <Text style={styles.hint}>Pozycja z GPS, dokładność ok. {Math.round(gpsAccuracy)} m.</Text>
          )}
          <View style={styles.coordsRow}>
            <View style={styles.coord}>
              <TextField
                label="Szerokość (lat)"
                value={form.latitude}
                onChangeText={(v) => set('latitude', v)}
                placeholder="54.4416"
                keyboardType={COORD_KEYBOARD}
                autoCorrect={false}
                error={fieldErrors.latitude}
              />
            </View>
            <View style={styles.coord}>
              <TextField
                label="Długość (lon)"
                value={form.longitude}
                onChangeText={(v) => set('longitude', v)}
                placeholder="18.5735"
                keyboardType={COORD_KEYBOARD}
                autoCorrect={false}
                error={fieldErrors.longitude}
              />
            </View>
          </View>
        </Section>

        {error && <ErrorBox message={error} />}

        <Button title="Dodaj spot" icon="add-circle-outline" onPress={submit} loading={submitting} disabled={locating} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxl },
  intro: { color: colors.textMuted, fontSize: 14 },
  timeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  timeOption: {
    flexBasis: '48%',
    flexGrow: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceRaised,
  },
  timeOptionSelected: { borderColor: colors.gold, backgroundColor: colors.goldSoft },
  timeText: { color: colors.textMuted, fontSize: 13, fontWeight: '600', flexShrink: 1 },
  timeTextSelected: { color: colors.gold },
  fieldError: { color: colors.danger, fontSize: 12 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs + 2 },
  hint: { color: colors.textFaint, fontSize: 12, marginTop: -spacing.xs },
  coordsRow: { flexDirection: 'row', gap: spacing.md },
  coord: { flex: 1 },
});
