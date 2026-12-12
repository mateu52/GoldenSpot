import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { getErrorMessage, imageSource, spotsApi } from '../api/client';
import type { ConditionsResponse, GoldenHourWeatherResponse, PhotoSpotResponse, TimeWindow } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import LightNow, { isTodayThere } from '../components/LightNow';
import LikeButton from '../components/LikeButton';
import { AdminBadge } from '../components/ProfileParts';
import SpotActions from '../components/SpotActions';
import SpotComments, { type SpotCommentsHandle } from '../components/SpotComments';
import { Button, ErrorBox, PhotoPlaceholder, Section, TagChip } from '../components/ui';
import { refreshSpotsList } from '../navigation/refreshSpotsList';
import type { SpotDetailsScreenProps } from '../navigation/types';
import { colors, radius, ratingColors, ratingLabels, spacing } from '../theme';
import { addDays, formatClock, formatDate, formatTimeSpan, formatWindow, timeOfDayLabels } from '../utils/format';
import { confirmDestructive } from '../utils/confirm';
import { pickPhoto, type PhotoSource } from '../utils/photoPicker';
import { isWindowActive } from '../utils/sun';

type Day = 'today' | 'tomorrow';

export default function SpotDetailsScreen({ route, navigation }: SpotDetailsScreenProps) {
  const { spotId } = route.params;
  const [spot, setSpot] = useState<PhotoSpotResponse | null>(route.params.spot ?? null);
  const [spotError, setSpotError] = useState<string | null>(null);
  /** The photo URL that failed to load (a new photo gets a new URL and is tried again). */
  const [failedImageUri, setFailedImageUri] = useState<string | null>(null);

  const [day, setDay] = useState<Day>('today');
  /** Local date at the spot for "today", learned from the first conditions response. */
  const [todayAtSpot, setTodayAtSpot] = useState<string | null>(null);
  const [conditions, setConditions] = useState<ConditionsResponse | null>(null);
  const [conditionsError, setConditionsError] = useState<string | null>(null);
  const [conditionsLoading, setConditionsLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  /** Ignores responses from superseded requests (e.g. quick Dziś/Jutro toggling). */
  const conditionsRequest = useRef(0);

  const { session } = useAuth();
  const [photoUploading, setPhotoUploading] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const commentsRef = useRef<SpotCommentsHandle>(null);
  const [manageError, setManageError] = useState<string | null>(null);

  // EditSpotScreen returns here with the saved spot in the params (popTo with merge).
  const paramSpot = route.params.spot;
  useEffect(() => {
    if (paramSpot) setSpot(paramSpot);
  }, [paramSpot]);


  const loadSpot = useCallback(async () => {
    try {
      setSpotError(null);
      const fresh = await spotsApi.get(spotId);
      setSpot(fresh);
      navigation.setOptions({ title: fresh.title });
    } catch (e) {
      setSpotError(getErrorMessage(e));
    }
  }, [spotId, navigation]);

  const loadConditions = useCallback(async () => {
    const requestId = ++conditionsRequest.current;
    setConditionsLoading(true);
    setConditionsError(null);
    try {
      const date = day === 'tomorrow' && todayAtSpot ? addDays(todayAtSpot, 1) : undefined;
      const result = await spotsApi.conditions(spotId, date);
      if (requestId !== conditionsRequest.current) return;
      setConditions(result);
      if (!date) setTodayAtSpot(result.date);
    } catch (e) {
      if (requestId === conditionsRequest.current) setConditionsError(getErrorMessage(e));
    } finally {
      if (requestId === conditionsRequest.current) setConditionsLoading(false);
    }
  }, [spotId, day, todayAtSpot]);

  useEffect(() => {
    loadSpot();
  }, [loadSpot]);

  // Only `day` should trigger a refetch; todayAtSpot is filled in by the first (today) response.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    loadConditions();
  }, [spotId, day]);

  const changePhoto = async (source: PhotoSource) => {
    setPhotoError(null);
    const picked = await pickPhoto(source);
    if (picked.error) setPhotoError(picked.error);
    if (!picked.photo) return;

    setPhotoUploading(true);
    try {
      setSpot(await spotsApi.replaceImage(spotId, picked.photo));
      refreshSpotsList(navigation); // so the list shows the new photo too
    } catch (e) {
      setPhotoError(getErrorMessage(e));
    } finally {
      setPhotoUploading(false);
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([loadSpot(), loadConditions(), commentsRef.current?.reload()]);
    setRefreshing(false);
  };

  if (!spot) {
    return (
      <View style={styles.centered}>
        {spotError ? (
          <>
            <Text style={styles.errorText}>{spotError}</Text>
            <Button title="Spróbuj ponownie" variant="outline" icon="refresh" onPress={loadSpot} />
          </>
        ) : (
          <ActivityIndicator color={colors.gold} size="large" />
        )}
      </View>
    );
  }

  const image = imageSource(spot.imageUrl);
  // Author or admin: change the photo, edit, delete. The server checks it again (403 otherwise).
  const canChangePhoto = !!session && (session.userId === spot.authorId || session.isAdmin === true);
  const canManage = canChangePhoto;
  const isOwnSpot = session?.userId === spot.authorId;

  const deleteSpot = async () => {
    setDeleting(true);
    setManageError(null);
    try {
      await spotsApi.remove(spot.id);
      refreshSpotsList(navigation);
      navigation.goBack(); // the screen below (list, profile) reloads on focus or via refreshAt
    } catch (e) {
      setManageError(getErrorMessage(e));
      setDeleting(false);
    }
  };

  const confirmDelete = () =>
    confirmDestructive(
      'Usunąć spot?',
      isOwnSpot
        ? `„${spot.title}” zostanie usunięty razem ze zdjęciem. Tej operacji nie da się cofnąć.`
        : `„${spot.title}” użytkownika @${spot.authorUsername} zostanie usunięty razem ze zdjęciem (jako administrator). Tej operacji nie da się cofnąć.`,
      'Usuń',
      deleteSpot,
    );

  // Own nick: the Profile tab (pop: true goes back to ProfileHome if this screen is in that stack).
  // Someone else's: push their public profile, so "back" returns to this spot.
  const openAuthor = () => {
    if (isOwnSpot) navigation.navigate('ProfileTab', { screen: 'ProfileHome', pop: true });
    else navigation.push('UserProfile', { userId: spot.authorId, username: spot.authorUsername });
  };

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 100 : 0}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.gold} colors={[colors.gold]} />}
      >
        <View>
          {image && failedImageUri !== image.uri ? (
            <Image source={image} style={styles.hero} onError={() => setFailedImageUri(image.uri ?? null)} />
          ) : (
            <PhotoPlaceholder failed={!!image} iconSize={44} style={styles.hero} />
          )}
          {photoUploading && (
            <View style={[styles.hero, styles.heroOverlay]}>
              <ActivityIndicator color={colors.gold} size="large" />
              <Text style={styles.body}>Wysyłanie zdjęcia…</Text>
            </View>
          )}
        </View>

        {canChangePhoto && (
          <View style={styles.photoActions}>
            {photoError && <ErrorBox message={photoError} />}
            <View style={styles.photoButtons}>
              <Button
                title={image ? 'Nowe zdjęcie' : 'Zrób zdjęcie'}
                icon="camera"
                variant="outline"
                onPress={() => changePhoto('camera')}
                disabled={photoUploading}
                style={styles.photoButton}
              />
              <Button
                title={image ? 'Zmień z galerii' : 'Dodaj z galerii'}
                icon="images-outline"
                variant="outline"
                onPress={() => changePhoto('library')}
                disabled={photoUploading}
                style={styles.photoButton}
              />
            </View>
            {session.userId !== spot.authorId && <Text style={styles.faint}>Zmieniasz zdjęcie jako administrator.</Text>}
          </View>
        )}

        <View style={styles.titleBlock}>
          <Text style={styles.title}>{spot.title}</Text>
          <Pressable
            onPress={openAuthor}
            hitSlop={8}
            accessibilityRole="link"
            accessibilityLabel={isOwnSpot ? 'Twój profil' : `Profil użytkownika ${spot.authorUsername}`}
            style={({ pressed }) => [styles.author, pressed && { opacity: 0.7 }]}
          >
            <Ionicons name="person-circle-outline" size={18} color={colors.gold} />
            <Text style={styles.authorText}>
              @{spot.authorUsername}
              {isOwnSpot && <Text style={styles.authorYou}> (Ty)</Text>}
            </Text>
            <Ionicons name="chevron-forward" size={14} color={colors.gold} />
            {spot.authorIsAdmin && <AdminBadge />}
          </Pressable>
          <Text style={styles.meta}>
            {spot.latitude.toFixed(4)}, {spot.longitude.toFixed(4)}
          </Text>
          <SpotActions
            spot={spot}
            todaysConditions={conditions && todayAtSpot && conditions.date === todayAtSpot ? conditions : null}
          />
          <LikeButton spot={spot} large />
          {spot.tags.length > 0 && (
            <View style={styles.tags}>
              {spot.tags.map((tag) => (
                <TagChip key={tag} label={tag} />
              ))}
            </View>
          )}
        </View>

        {spot.description && (
          <Section title="Opis" icon="document-text-outline">
            <Text style={styles.body}>{spot.description}</Text>
          </Section>
        )}

        <Section title="Ustawienia aparatu" icon="camera-outline">
          <Text style={styles.body}>{spot.cameraSettings || 'Autor nie podał ustawień.'}</Text>
          <View style={styles.inlineRow}>
            <Ionicons name="time-outline" size={14} color={colors.gold} />
            <Text style={styles.muted}>Najlepsza pora: {timeOfDayLabels[spot.bestTimeOfDay]}</Text>
          </View>
        </Section>

        {canManage && (
          <Section title="Zarządzanie" icon="construct-outline">
            {manageError && <ErrorBox message={manageError} />}
            <View style={styles.photoButtons}>
              <Button
                title="Edytuj"
                icon="create-outline"
                variant="outline"
                onPress={() => navigation.push('EditSpot', { spot })}
                disabled={deleting || photoUploading}
                style={styles.photoButton}
              />
              <Button
                title="Usuń"
                icon="trash-outline"
                variant="danger"
                onPress={confirmDelete}
                loading={deleting}
                disabled={photoUploading}
                style={styles.photoButton}
              />
            </View>
            {!isOwnSpot && <Text style={styles.faint}>Działasz jako administrator.</Text>}
          </Section>
        )}

        <View style={styles.dayToggle}>
          {(['today', 'tomorrow'] as const).map((d) => {
            const active = d === day;
            return (
              <Pressable
                key={d}
                onPress={() => setDay(d)}
                disabled={d === 'tomorrow' && !todayAtSpot}
                style={[styles.dayOption, active && styles.dayOptionActive]}
              >
                <Text style={[styles.dayOptionText, active && styles.dayOptionTextActive]}>
                  {d === 'today' ? 'Dziś' : 'Jutro'}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <ConditionsView
        conditions={conditions}
        loading={conditionsLoading}
        error={conditionsError}
        onRetry={loadConditions}
        latitude={spot.latitude}
        longitude={spot.longitude}
      />

      <Button
        title="Otwórz w Planerze światła"
        icon="compass-outline"
        variant="outline"
        onPress={() =>
          navigation.push('LightPlanner', {
            latitude: spot.latitude,
            longitude: spot.longitude,
            title: spot.title,
            imageUrl: spot.imageUrl ?? undefined,
          })
        }
      />

        <SpotComments ref={commentsRef} spotId={spot.id} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function ConditionsView({
  conditions,
  loading,
  error,
  onRetry,
  latitude,
  longitude,
}: {
  conditions: ConditionsResponse | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  latitude: number;
  longitude: number;
}) {
  if (loading && !conditions) {
    return (
      <Section title="Warunki" icon="partly-sunny-outline">
        <ActivityIndicator color={colors.gold} />
      </Section>
    );
  }
  if (error) {
    return (
      <Section title="Warunki" icon="partly-sunny-outline">
        <Text style={styles.errorText}>{error}</Text>
        <Button title="Spróbuj ponownie" variant="outline" icon="refresh" onPress={onRetry} />
      </Section>
    );
  }
  if (!conditions) return null;

  const { sun, weather } = conditions;
  // The phase bar and the "teraz" marks only make sense for today at the spot.
  const today = isTodayThere(sun);
  const now = new Date();
  const active = (w: TimeWindow) => today && isWindowActive(w, now);

  return (
    <View style={[styles.conditions, loading && { opacity: 0.5 }]}>
      <Text style={styles.dateLine}>
        {formatDate(conditions.date)} · {conditions.timeZone}
      </Text>

      <View style={styles.summary}>
        <Ionicons name="sparkles-outline" size={18} color={colors.gold} />
        <Text style={styles.summaryText}>{conditions.summary}</Text>
      </View>

      {today && <LightNow sun={sun} latitude={latitude} longitude={longitude} />}

      {sun.note && (
        <View style={styles.note}>
          <Ionicons name="information-circle-outline" size={16} color={colors.textMuted} />
          <Text style={styles.muted}>{sun.note}</Text>
        </View>
      )}

      <Section title="Rano" icon="sunny-outline">
        <WindowRow kind="blue" label="Niebieska godzina" window={sun.morningBlueHour} active={active(sun.morningBlueHour)} />
        <WindowRow kind="gold" label="Złota godzina" window={sun.morningGoldenHour} active={active(sun.morningGoldenHour)} />
        <ClockRow icon="arrow-up-outline" label="Wschód" value={formatClock(sun.sunrise)} />
        <ForecastView forecast={weather.morningGoldenHour} />
      </Section>

      <Section title="Wieczór" icon="moon-outline">
        <WindowRow kind="gold" label="Złota godzina" window={sun.eveningGoldenHour} active={active(sun.eveningGoldenHour)} />
        <ClockRow icon="arrow-down-outline" label="Zachód" value={formatClock(sun.sunset)} />
        <WindowRow kind="blue" label="Niebieska godzina" window={sun.eveningBlueHour} active={active(sun.eveningBlueHour)} />
        <ForecastView forecast={weather.eveningGoldenHour} />
      </Section>

      <Section title="Pogoda teraz" icon="cloud-outline">
        {weather.available && weather.current ? (
          <View style={styles.statsRow}>
            <Stat label="Temp." value={weather.current.temperatureC != null ? `${Math.round(weather.current.temperatureC)}°C` : '—'} />
            <Stat label="Zachmurzenie" value={weather.current.cloudCover != null ? `${weather.current.cloudCover}%` : '—'} />
            <Stat
              label="Widoczność"
              value={weather.current.visibilityMeters != null ? `${(weather.current.visibilityMeters / 1000).toFixed(0)} km` : '—'}
            />
          </View>
        ) : (
          <Text style={styles.muted}>{weather.message ?? 'Dane pogodowe są niedostępne.'}</Text>
        )}
        {weather.current?.description && <Text style={styles.muted}>{weather.current.description}</Text>}
        <Text style={styles.faint}>
          Długość dnia: {formatTimeSpan(sun.dayLength)} · Górowanie: {formatClock(sun.solarNoon)}
        </Text>
      </Section>
    </View>
  );
}

function WindowRow({
  kind,
  label,
  window,
  active = false,
}: {
  kind: 'gold' | 'blue';
  label: string;
  window: TimeWindow;
  /** The window is happening now: outlined and marked "teraz". */
  active?: boolean;
}) {
  const accent = kind === 'gold' ? colors.gold : colors.blue;
  return (
    <View
      style={[
        styles.windowRow,
        { backgroundColor: kind === 'gold' ? colors.goldSoft : colors.blueSoft },
        active && { borderWidth: 1, borderColor: accent },
      ]}
    >
      <View style={[styles.dot, { backgroundColor: accent }]} />
      <Text style={styles.windowLabel}>{label}</Text>
      {active && <Text style={[styles.nowTag, { color: accent }]}>teraz</Text>}
      <Text style={[styles.windowValue, { color: accent }]}>{formatWindow(window)}</Text>
    </View>
  );
}

function ClockRow({ icon, label, value }: { icon: 'arrow-up-outline' | 'arrow-down-outline'; label: string; value: string }) {
  return (
    <View style={styles.clockRow}>
      <Ionicons name={icon} size={14} color={colors.textMuted} />
      <Text style={styles.muted}>{label}</Text>
      <Text style={styles.clockValue}>{value}</Text>
    </View>
  );
}

function ForecastView({ forecast }: { forecast: GoldenHourWeatherResponse | null }) {
  if (!forecast) {
    return <Text style={styles.faint}>Brak prognozy dla tej złotej godziny.</Text>;
  }
  const color = ratingColors[forecast.rating];
  return (
    <View style={styles.forecast}>
      <View style={styles.forecastHeader}>
        <View style={[styles.ratingPill, { borderColor: color }]}>
          <Text style={[styles.ratingText, { color }]}>{ratingLabels[forecast.rating]}</Text>
        </View>
        <Text style={styles.faint}>prognoza na {formatClock(forecast.forecastTime)}</Text>
      </View>
      <Text style={styles.body}>{forecast.assessment}</Text>
      <View style={styles.statsRow}>
        <Stat label="Chmury" value={pct(forecast.cloudCover)} />
        <Stat label="Niskie" value={pct(forecast.cloudCoverLow)} />
        <Stat label="Średnie" value={pct(forecast.cloudCoverMid)} />
        <Stat label="Wysokie" value={pct(forecast.cloudCoverHigh)} />
      </View>
    </View>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const pct = (v: number | null) => (v != null ? `${v}%` : '—');

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.lg,
    padding: spacing.xl,
    backgroundColor: colors.background,
  },
  content: { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxl },
  hero: { width: '100%', aspectRatio: 4 / 3, borderRadius: radius.lg, backgroundColor: colors.surfaceRaised },
  heroOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  photoActions: { gap: spacing.sm },
  photoButtons: { flexDirection: 'row', gap: spacing.md },
  photoButton: { flex: 1 },
  titleBlock: { gap: spacing.sm },
  title: { color: colors.text, fontSize: 26, fontWeight: '800', letterSpacing: -0.3 },
  meta: { color: colors.textMuted, fontSize: 13 },
  author: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, alignSelf: 'flex-start' },
  authorText: { color: colors.gold, fontSize: 15, fontWeight: '600' },
  authorYou: { color: colors.textMuted, fontWeight: '400' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs + 2 },
  body: { color: colors.text, fontSize: 15, lineHeight: 22 },
  muted: { color: colors.textMuted, fontSize: 14, lineHeight: 20, flexShrink: 1 },
  faint: { color: colors.textFaint, fontSize: 12 },
  errorText: { color: colors.danger, fontSize: 14, textAlign: 'center' },
  inlineRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  dayToggle: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    padding: 4,
    alignSelf: 'center',
  },
  dayOption: { paddingVertical: spacing.sm, paddingHorizontal: spacing.xl, borderRadius: radius.pill },
  dayOptionActive: { backgroundColor: colors.gold },
  dayOptionText: { color: colors.textMuted, fontWeight: '600' },
  dayOptionTextActive: { color: colors.background },
  conditions: { gap: spacing.lg },
  dateLine: { color: colors.textMuted, fontSize: 13, textAlign: 'center' },
  summary: {
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'flex-start',
    backgroundColor: colors.goldSoft,
    borderRadius: radius.md,
    padding: spacing.md,
  },
  summaryText: { color: colors.text, fontSize: 14, lineHeight: 20, flex: 1 },
  note: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  windowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderRadius: radius.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  nowTag: { fontSize: 11, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 0.5 },
  windowLabel: { color: colors.text, fontSize: 14, flex: 1 },
  windowValue: { fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  clockRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md },
  clockValue: { color: colors.text, fontSize: 14, fontWeight: '600', marginLeft: 'auto', fontVariant: ['tabular-nums'] },
  forecast: {
    gap: spacing.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingTop: spacing.md,
  },
  forecastHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  ratingPill: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: spacing.sm + 2, paddingVertical: 2 },
  ratingText: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.8 },
  statsRow: { flexDirection: 'row', justifyContent: 'space-between' },
  stat: { alignItems: 'center', flex: 1 },
  statValue: { color: colors.text, fontSize: 16, fontWeight: '700', fontVariant: ['tabular-nums'] },
  statLabel: { color: colors.textFaint, fontSize: 11, marginTop: 2 },
});
