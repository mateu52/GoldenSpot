import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { useState, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import type { PhotoSpotRequest, PhotoSpotResponse, TimeOfDay } from '../api/types';
import type { Coordinates } from '../hooks/useUserLocation';
import { colors, radius, spacing } from '../theme';
import { formatCameraSettings, type PhotoExif } from '../utils/exif';
import { timeOfDayLabels } from '../utils/format';
import { classifyTimeOfDay } from '../utils/sun';
import LocationPickerMap from './LocationPickerMap';
import { Button, Section, TagChip, TextField, type IconName } from './ui';

// Shared by AddSpotScreen and EditSpotScreen: the spot's fields (place, time of day, tags, location with
// the mini-map and GPS). The photo is not part of it: adding takes a photo slot, editing changes it on
// the details screen.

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

// iOS needs the punctuation pad for '-' and '.'; Android's numeric pad already has them.
const COORD_KEYBOARD = Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'numeric';

export interface SpotFormState {
  title: string;
  description: string;
  cameraSettings: string;
  bestTimeOfDay: TimeOfDay | null;
  tags: string;
  latitude: string;
  longitude: string;
}

export const EMPTY_SPOT_FORM: SpotFormState = {
  title: '',
  description: '',
  cameraSettings: '',
  bestTimeOfDay: null,
  tags: '',
  latitude: '',
  longitude: '',
};

export type SpotFieldErrors = Partial<Record<keyof SpotFormState, string>>;

/** Form values for editing an existing spot. */
export function spotToForm(spot: PhotoSpotResponse): SpotFormState {
  return {
    title: spot.title,
    description: spot.description ?? '',
    cameraSettings: spot.cameraSettings ?? '',
    // 'Any' and the other values the form doesn't offer are kept as they are until the user picks one.
    bestTimeOfDay: spot.bestTimeOfDay,
    tags: spot.tags.join(', '),
    latitude: spot.latitude.toFixed(6),
    longitude: spot.longitude.toFixed(6),
  };
}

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

function validate(form: SpotFormState): { errors: SpotFieldErrors; request?: PhotoSpotRequest } {
  const errors: SpotFieldErrors = {};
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
      imageUrl: null, // the caller sets it (uploaded photo when adding, the current one when editing)
      bestTimeOfDay: form.bestTimeOfDay!,
      latitude,
      longitude,
      tags: parseTags(form.tags),
    },
  };
}

/**
 * State of the spot form. `onError` receives screen-level messages (GPS permission/fix failures) for the
 * screen's ErrorBox.
 */
export function useSpotForm({ initial = EMPTY_SPOT_FORM, onError }: { initial?: SpotFormState; onError: (message: string | null) => void }) {
  const [form, setForm] = useState<SpotFormState>(initial);
  const [fieldErrors, setFieldErrors] = useState<SpotFieldErrors>({});
  const [locating, setLocating] = useState(false);
  const [gpsAccuracy, setGpsAccuracy] = useState<number | null>(null);
  // Off while a finger is on the mini-map, so panning the map doesn't scroll the form.
  const [scrollEnabled, setScrollEnabled] = useState(true);
  // EXIF of the picked photo; `exifFilled` is the camera-settings text we put in (so a later photo may
  // replace it, but never what the user typed).
  const [photoExif, setPhotoExif] = useState<PhotoExif | undefined>(undefined);
  const [exifFilled, setExifFilled] = useState<string | null>(null);

  const set = <K extends keyof SpotFormState>(key: K, value: SpotFormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (fieldErrors[key]) setFieldErrors((prev) => ({ ...prev, [key]: undefined }));
    if (key === 'latitude' || key === 'longitude') setGpsAccuracy(null);
  };

  const setFromMap = ({ latitude, longitude }: Coordinates) => {
    setForm((prev) => ({ ...prev, latitude: latitude.toFixed(6), longitude: longitude.toFixed(6) }));
    setFieldErrors((prev) => ({ ...prev, latitude: undefined, longitude: undefined }));
    setGpsAccuracy(null);
  };

  const fillFromGps = async () => {
    setLocating(true);
    onError(null);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        onError('Brak zgody na lokalizację. Włącz ją w ustawieniach telefonu lub wpisz współrzędne ręcznie.');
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
      onError('Nie udało się ustalić lokalizacji. Sprawdź, czy GPS jest włączony, albo wpisz współrzędne ręcznie.');
    } finally {
      setLocating(false);
    }
  };

  /** Shows field errors and returns the request, or undefined when something must be fixed first. */
  const validateForm = (): PhotoSpotRequest | undefined => {
    const { errors, request } = validate(form);
    setFieldErrors(errors);
    return request;
  };

  const reset = () => {
    setForm(EMPTY_SPOT_FORM);
    setFieldErrors({});
    setGpsAccuracy(null);
    setPhotoExif(undefined);
    setExifFilled(null);
  };

  /**
   * A photo was picked (or removed: undefined). Fills "Ustawienia aparatu" from its EXIF when the field
   * is empty or still holds text from the previous photo; the time-of-day hint is computed on render.
   */
  const applyPhotoExif = (exif: PhotoExif | undefined) => {
    setPhotoExif(exif);
    const text = formatCameraSettings(exif).slice(0, MAX_CAMERA);
    const current = form.cameraSettings.trim();
    const ours = exifFilled !== null && current === exifFilled;
    if (text && (!current || ours)) {
      setForm((prev) => ({ ...prev, cameraSettings: text }));
      setFieldErrors((prev) => ({ ...prev, cameraSettings: undefined }));
      setExifFilled(text);
    } else if (!text && ours) {
      // The new photo has no settings: drop the old photo's ones rather than leave them wrong.
      setForm((prev) => ({ ...prev, cameraSettings: '' }));
      setExifFilled(null);
    }
  };

  return {
    form,
    set,
    fieldErrors,
    setFieldErrors,
    locating,
    gpsAccuracy,
    scrollEnabled,
    setScrollEnabled,
    setFromMap,
    fillFromGps,
    validateForm,
    reset,
    photoExif,
    exifFilled,
    applyPhotoExif,
  };
}

/** Polish phrase for the time-of-day hint: "w trakcie wieczornej złotej godziny". */
const TIME_HINT: Partial<Record<TimeOfDay, string>> = {
  Sunrise: 'około wschodu słońca',
  GoldenHourMorning: 'w trakcie porannej złotej godziny',
  GoldenHourEvening: 'w trakcie wieczornej złotej godziny',
  Sunset: 'około zachodu słońca',
  BlueHour: 'w trakcie niebieskiej godziny',
  Night: 'w nocy',
};

export type SpotFormController = ReturnType<typeof useSpotForm>;

/** The form's sections. `photoSection` (adding only) is rendered between "Miejsce" and the time of day. */
export function SpotFormFields({
  controller,
  disabled,
  photoSection,
}: {
  controller: SpotFormController;
  disabled: boolean;
  photoSection?: ReactNode;
}) {
  const { form, set, fieldErrors, locating, gpsAccuracy, setFromMap, fillFromGps, setScrollEnabled, photoExif, exifFilled } =
    controller;
  const tagPreview = parseTags(form.tags);

  const pinLatitude = parseCoordinate(form.latitude);
  const pinLongitude = parseCoordinate(form.longitude);
  const pinCoordinate: Coordinates | null =
    Math.abs(pinLatitude) <= 90 && Math.abs(pinLongitude) <= 180
      ? { latitude: pinLatitude, longitude: pinLongitude }
      : null; // NaN fails both comparisons

  // Shown while the camera settings field still holds exactly what EXIF put there.
  const showExifNote = exifFilled !== null && form.cameraSettings.trim() === exifFilled;
  // Suggest a time of day from the capture time and the sun at the spot, only while none is chosen.
  let timeSuggestion: { value: TimeOfDay; text: string } | null = null;
  if (!form.bestTimeOfDay && photoExif?.takenAt && pinCoordinate) {
    const value = classifyTimeOfDay(photoExif.takenAt, pinCoordinate.latitude, pinCoordinate.longitude);
    const phrase = value ? TIME_HINT[value] : undefined;
    if (value && phrase) {
      const clock = photoExif.takenAt.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
      timeSuggestion = { value, text: `Zdjęcie zrobiono o ${clock}, ${phrase}.` };
    }
  }

  return (
    <>
      <Section title="Miejsce" icon="camera-outline">
        <TextField
          label="Tytuł *"
          value={form.title}
          onChangeText={(v) => set('title', v)}
          placeholder="np. Molo w Sopocie o świcie"
          maxLength={MAX_TITLE}
          error={fieldErrors.title}
          editable={!disabled}
        />
        <TextField
          label="Opis"
          value={form.description}
          onChangeText={(v) => set('description', v)}
          placeholder="Jak dojść, skąd kadrować, na co uważać…"
          multiline
          maxLength={MAX_DESCRIPTION}
          error={fieldErrors.description}
          editable={!disabled}
        />
        <TextField
          label="Ustawienia aparatu"
          value={form.cameraSettings}
          onChangeText={(v) => set('cameraSettings', v)}
          placeholder="24mm, f/8, ISO 100"
          autoCapitalize="none"
          maxLength={MAX_CAMERA}
          error={fieldErrors.cameraSettings}
          editable={!disabled}
        />
        {showExifNote && (
          <View style={styles.exifNote}>
            <Ionicons name="aperture-outline" size={14} color={colors.gold} />
            <Text style={styles.exifText}>
              Uzupełniono z danych EXIF zdjęcia{photoExif?.camera ? ` (${photoExif.camera})` : ''}. Możesz to zmienić.
            </Text>
          </View>
        )}
      </Section>

      {photoSection}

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
                disabled={disabled}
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
        {timeSuggestion && (
          <View style={styles.suggestion}>
            <Ionicons name="time-outline" size={16} color={colors.gold} />
            <Text style={styles.suggestionText}>
              {timeSuggestion.text} Ustawić „{timeOfDayLabels[timeSuggestion.value]}”?
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => set('bestTimeOfDay', timeSuggestion!.value)}
              disabled={disabled}
              hitSlop={8}
              style={({ pressed }) => [styles.suggestionButton, pressed && { opacity: 0.7 }]}
            >
              <Text style={styles.suggestionButtonText}>Ustaw</Text>
            </Pressable>
          </View>
        )}
        {fieldErrors.bestTimeOfDay && <Text style={styles.fieldError}>{fieldErrors.bestTimeOfDay}</Text>}
      </Section>

      <Section title="Tagi" icon="pricetags-outline">
        <TextField
          label="Tagi (oddzielone przecinkami)"
          value={form.tags}
          onChangeText={(v) => set('tags', v)}
          placeholder="jezioro, zachód, krajobraz"
          autoCapitalize="none"
          error={fieldErrors.tags}
          editable={!disabled}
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
          disabled={disabled}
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
              editable={!disabled}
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
              editable={!disabled}
            />
          </View>
        </View>
      </Section>
    </>
  );
}

const styles = StyleSheet.create({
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
  exifNote: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs + 2, marginTop: -spacing.xs },
  exifText: { color: colors.textMuted, fontSize: 12, flexShrink: 1 },
  suggestion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.sm + 2,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.gold,
    backgroundColor: colors.goldSoft,
  },
  suggestionText: { color: colors.text, fontSize: 13, flex: 1 },
  suggestionButton: { paddingHorizontal: spacing.md, paddingVertical: spacing.xs + 2, borderRadius: radius.sm, backgroundColor: colors.gold },
  suggestionButtonText: { color: colors.background, fontWeight: '800', fontSize: 13 },
});
