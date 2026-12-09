import { Ionicons } from '@expo/vector-icons';
import axios from 'axios';
import * as ImagePicker from 'expo-image-picker';
import * as Location from 'expo-location';
import { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { getErrorMessage, spotsApi, type LocalImage } from '../api/client';
import type { PhotoSpotRequest, TimeOfDay } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import LocationPickerMap from '../components/LocationPickerMap';
import { Button, CenteredMessage, ErrorBox, Section, TagChip, TextField, type IconName } from '../components/ui';
import type { Coordinates } from '../hooks/useUserLocation';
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
const MAX_TAG = 50;

// Mirrors ImageStorageService on the API (10 MB, JPG/PNG/WEBP).
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const IMAGE_EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};
const EXTENSION_MIME: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

const PICKER_OPTIONS: ImagePicker.ImagePickerOptions = {
  mediaTypes: ['images'],
  quality: 0.8, // keeps phone photos well under the 10 MB limit
  exif: false,
  // iOS: hand HEIC photos over as JPEG, which the API accepts.
  preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
};

/** A photo picked on the phone; `uploadedUrl` is set once the API has it, so a retry doesn't re-upload. */
interface PickedPhoto extends LocalImage {
  width: number;
  height: number;
  uploadedUrl?: string;
}

/** Validates a picker asset against the API rules and names it with an extension matching its content. */
function toPickedPhoto(asset: ImagePicker.ImagePickerAsset): { photo?: PickedPhoto; error?: string } {
  const uriExtension = (asset.fileName ?? asset.uri).split(/[?#]/)[0].split('.').pop()?.toLowerCase() ?? '';
  const mimeType = asset.mimeType?.toLowerCase() ?? EXTENSION_MIME[uriExtension];
  const extension = mimeType ? IMAGE_EXTENSIONS[mimeType] : undefined;
  if (!mimeType || !extension) return { error: 'Nieobsługiwany format zdjęcia. Wybierz plik JPG, PNG lub WEBP.' };
  if (asset.fileSize && asset.fileSize > MAX_IMAGE_BYTES) {
    return { error: 'Zdjęcie jest za duże (maksymalnie 10 MB).' };
  }
  return {
    photo: {
      uri: asset.uri,
      fileName: `photo.${extension}`,
      mimeType: EXTENSION_MIME[extension],
      width: asset.width,
      height: asset.height,
    },
  };
}

// iOS needs the punctuation pad for '-' and '.'; Android's numeric pad already has them.
const COORD_KEYBOARD = Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'numeric';

interface FormState {
  title: string;
  description: string;
  cameraSettings: string;
  bestTimeOfDay: TimeOfDay | null;
  tags: string;
  latitude: string;
  longitude: string;
}

const EMPTY_FORM: FormState = {
  title: '',
  description: '',
  cameraSettings: '',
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
  const latitude = parseCoordinate(form.latitude);
  const longitude = parseCoordinate(form.longitude);

  if (!title) errors.title = 'Podaj tytuł.';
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
      imageUrl: null, // set in submit() after the photo upload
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
  const [photo, setPhoto] = useState<PickedPhoto | null>(null);
  const [submitStage, setSubmitStage] = useState<'upload' | 'save' | null>(null);
  // Off while a finger is on the mini-map, so panning the map doesn't scroll the form.
  const [scrollEnabled, setScrollEnabled] = useState(true);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (fieldErrors[key]) setFieldErrors((prev) => ({ ...prev, [key]: undefined }));
    if (key === 'latitude' || key === 'longitude') setGpsAccuracy(null);
  };

  const tagPreview = parseTags(form.tags);

  const pinLatitude = parseCoordinate(form.latitude);
  const pinLongitude = parseCoordinate(form.longitude);
  const pinCoordinate: Coordinates | null =
    Math.abs(pinLatitude) <= 90 && Math.abs(pinLongitude) <= 180
      ? { latitude: pinLatitude, longitude: pinLongitude }
      : null; // NaN fails both comparisons

  const setFromMap = ({ latitude, longitude }: Coordinates) => {
    setForm((prev) => ({ ...prev, latitude: latitude.toFixed(6), longitude: longitude.toFixed(6) }));
    setFieldErrors((prev) => ({ ...prev, latitude: undefined, longitude: undefined }));
    setGpsAccuracy(null);
  };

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

  const pickPhoto = async (source: 'camera' | 'library') => {
    setError(null);
    try {
      let result: ImagePicker.ImagePickerResult;
      if (source === 'camera') {
        const { granted } = await ImagePicker.requestCameraPermissionsAsync();
        if (!granted) {
          setError('Brak zgody na aparat. Włącz ją w ustawieniach telefonu albo wybierz zdjęcie z galerii.');
          return;
        }
        result = await ImagePicker.launchCameraAsync(PICKER_OPTIONS);
      } else {
        // The system photo picker needs no runtime permission.
        result = await ImagePicker.launchImageLibraryAsync(PICKER_OPTIONS);
      }
      if (result.canceled || !result.assets[0]) return;

      const picked = toPickedPhoto(result.assets[0]);
      if (picked.error) setError(picked.error);
      else setPhoto(picked.photo!);
    } catch {
      setError(source === 'camera' ? 'Nie udało się uruchomić aparatu.' : 'Nie udało się otworzyć galerii.');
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
    let uploading = false;
    try {
      if (photo) {
        let imageUrl = photo.uploadedUrl;
        if (!imageUrl) {
          setSubmitStage('upload');
          uploading = true;
          imageUrl = (await spotsApi.uploadImage(photo)).imageUrl;
          uploading = false;
          // Remember it, so if creating the spot fails the retry doesn't upload the photo again.
          const uploadedUrl = imageUrl;
          setPhoto((prev) => (prev && prev.uri === photo.uri ? { ...prev, uploadedUrl } : prev));
        }
        request.imageUrl = imageUrl;
      }
      setSubmitStage('save');
      await spotsApi.create(request);
      setForm(EMPTY_FORM);
      setFieldErrors({});
      setGpsAccuracy(null);
      setPhoto(null);
      // Back to the root of the Spots stack and force a reload so the new spot shows up at once.
      navigation.navigate('SpotsTab', { screen: 'SpotsList', params: { refreshAt: Date.now() }, pop: true });
    } catch (e) {
      if (axios.isAxiosError(e) && e.response?.status === 401) {
        Alert.alert('Sesja wygasła', 'Zaloguj się ponownie w zakładce Profil, aby dodać spot.');
        await logout();
        return;
      }
      const message = getErrorMessage(e);
      setError(uploading ? `Nie udało się wysłać zdjęcia: ${message}` : message);
    } finally {
      setSubmitting(false);
      setSubmitStage(null);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" scrollEnabled={scrollEnabled}>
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
        </Section>

        <Section title="Zdjęcie" icon="image-outline">
          {photo ? (
            <View style={styles.photoWrap}>
              <Image
                source={{ uri: photo.uri }}
                style={[styles.photo, { aspectRatio: photo.width && photo.height ? photo.width / photo.height : 4 / 3 }]}
                resizeMode="cover"
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Usuń zdjęcie"
                onPress={() => setPhoto(null)}
                disabled={submitting}
                hitSlop={8}
                style={({ pressed }) => [styles.photoRemove, pressed && { opacity: 0.8 }]}
              >
                <Ionicons name="close" size={20} color={colors.text} />
              </Pressable>
            </View>
          ) : (
            <Text style={styles.hint}>Opcjonalnie. JPG, PNG lub WEBP, maksymalnie 10 MB.</Text>
          )}
          <View style={styles.photoButtons}>
            <View style={styles.photoButton}>
              <Button
                title={photo ? 'Nowe zdjęcie' : 'Zrób zdjęcie'}
                icon="camera"
                variant="outline"
                onPress={() => pickPhoto('camera')}
                disabled={submitting}
              />
            </View>
            <View style={styles.photoButton}>
              <Button
                title={photo ? 'Zmień z galerii' : 'Wybierz z galerii'}
                icon="images-outline"
                variant="outline"
                onPress={() => pickPhoto('library')}
                disabled={submitting}
              />
            </View>
          </View>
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
          <LocationPickerMap
            coordinate={pinCoordinate}
            onChange={setFromMap}
            onInteractionChange={(active) => setScrollEnabled(!active)}
          />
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

        <Button
          title={submitStage === 'upload' ? 'Wysyłanie zdjęcia…' : submitStage === 'save' ? 'Zapisywanie…' : 'Dodaj spot'}
          icon="add-circle-outline"
          onPress={submit}
          loading={submitting}
          disabled={locating}
        />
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
  photoWrap: { position: 'relative', borderRadius: radius.md, overflow: 'hidden' },
  photo: { width: '100%', maxHeight: 360, backgroundColor: colors.surfaceRaised },
  photoRemove: {
    position: 'absolute',
    top: spacing.sm,
    right: spacing.sm,
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
  },
  photoButtons: { flexDirection: 'row', gap: spacing.md },
  photoButton: { flex: 1 },
});
