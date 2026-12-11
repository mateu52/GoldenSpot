import { Ionicons } from '@expo/vector-icons';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import MapView, { Marker, Polyline, type LatLng } from 'react-native-maps';

import { conditionsApi, getErrorMessage } from '../api/client';
import type { ConditionsResponse, GoldenHourWeatherResponse, IsoDate, TimeWindow } from '../api/types';
import LightMoodPreview from '../components/LightMoodPreview';
import LightNow, { isTodayThere } from '../components/LightNow';
import { Button, ErrorBox, Section } from '../components/ui';
import { locateOnce, useUserLocation, type Coordinates } from '../hooks/useUserLocation';
import type { LightPlannerScreenProps } from '../navigation/types';
import { colors, radius, ratingColors, ratingLabels, spacing } from '../theme';
import { notify } from '../utils/confirm';
import { addDays, formatClock, formatTimeSpan, formatWindow } from '../utils/format';
import { searchPlaces, type Place } from '../utils/geocode';
import { darkMapStyle, regionAround } from '../utils/map';
import { azimuthAt, formatAzimuth } from '../utils/sun';

// "Planer światła": any place (drag the pin or tap the map) and any date. Golden/blue hours come from
// GET /api/conditions (same NOAA formulas as the spot screen); the sun's directions are computed on the
// phone (utils/sun.ts) at the API's instants and drawn as lines from the pin.

const KRAKOW: Coordinates = { latitude: 50.0614, longitude: 19.9366 };
/** Wait this long after the pin stops before asking the API (dragging fires many updates). */
const FETCH_DELAY_MS = 400;

const LINE = {
  sunrise: colors.gold,
  sunset: colors.goldDeep,
  goldenMorning: '#F6D27A',
  goldenEvening: '#E8955A',
};

/** Local calendar date of the phone, the starting guess until the API says what "today" is at the place. */
function localToday(): IsoDate {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** "środa, 11 grudnia 2026". */
function formatLongDate(value: IsoDate): string {
  const [y, m, d] = value.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('pl-PL', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/** Same day of month in another month, clamped (31 Jan + 1 month -> 28/29 Feb). */
function addMonths(value: IsoDate, months: number): IsoDate {
  const [y, m, d] = value.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m - 1 + months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, lastDay))).toISOString().slice(0, 10);
}

/** End point of a line `km` long from `from` towards `azimuth` (flat approximation, fine for a few dozen km). */
function destination(from: Coordinates, azimuth: number, km: number): LatLng {
  const a = (azimuth * Math.PI) / 180;
  const latitude = from.latitude + (km * Math.cos(a)) / 111.32;
  const longitude = from.longitude + (km * Math.sin(a)) / (111.32 * Math.max(0.01, Math.cos((from.latitude * Math.PI) / 180)));
  return { latitude, longitude };
}

export default function LightPlannerScreen({ route }: LightPlannerScreenProps) {
  const params = route.params;
  const fromParams: Coordinates | null =
    params?.latitude != null && params?.longitude != null ? { latitude: params.latitude, longitude: params.longitude } : null;
  const { coords, status } = useUserLocation();

  // The pin: from the params, else the phone's position, else Kraków (once the location answer is known).
  const [picked, setPicked] = useState<Coordinates | null>(null);
  const point = picked ?? fromParams ?? coords ?? (status !== 'pending' ? KRAKOW : null);
  const pinMoved = picked !== null;
  // Name of the place picked from the search (cleared when the pin is moved by hand).
  const [placeName, setPlaceName] = useState<string | null>(null);
  const mapRef = useRef<MapView>(null);

  const [query, setQuery] = useState('');
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);

  /** Moves the pin (and the map) somewhere; the hours and directions reload through the effect below. */
  const goTo = (target: Coordinates, delta: number, name: string | null) => {
    setPicked(target);
    setPlaceName(name);
    mapRef.current?.animateToRegion(regionAround(target, delta), 700);
  };

  const search = async () => {
    Keyboard.dismiss();
    if (query.trim().length < 2) return;
    setSearching(true);
    setSearchError(null);
    try {
      const found = await searchPlaces(query);
      setPlaces(found);
      if (found.length === 0) setSearchError('Nie znaleziono takiego miejsca. Spróbuj innej nazwy.');
    } catch (e) {
      setPlaces(null);
      setSearchError(e instanceof Error ? e.message : 'Nie udało się wyszukać miejsca.');
    } finally {
      setSearching(false);
    }
  };

  const choosePlace = (place: Place) => {
    setPlaces(null);
    setQuery(place.name);
    goTo({ latitude: place.latitude, longitude: place.longitude }, place.delta, place.name);
  };

  const goToMe = async () => {
    setLocating(true);
    const result = await locateOnce();
    setLocating(false);
    if (result.status === 'ok') goTo(result.coords, 0.15, 'Moja lokalizacja');
    else if (result.status === 'denied')
      notify('Brak zgody na lokalizację', 'Włącz dostęp do lokalizacji dla GoldenSpot w ustawieniach telefonu.');
    else notify('Nie udało się ustalić pozycji', 'Sprawdź, czy GPS jest włączony, i spróbuj ponownie.');
  };

  // null = "today at the place" (the API decides); todayThere is learnt from that answer.
  const [date, setDate] = useState<IsoDate | null>(null);
  const [todayThere, setTodayThere] = useState<IsoDate | null>(null);
  const shownDate = date ?? todayThere ?? localToday();

  const [conditions, setConditions] = useState<ConditionsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const requestId = useRef(0);

  // Length of the direction lines: about 40% of the visible map height.
  const [lineKm, setLineKm] = useState(6);

  const lat = point?.latitude;
  const lon = point?.longitude;
  useEffect(() => {
    if (lat == null || lon == null) return;
    const id = ++requestId.current;
    setLoading(true);
    const timer = setTimeout(async () => {
      try {
        const result = await conditionsApi.forLocation(lat, lon, date ?? undefined);
        if (id !== requestId.current) return; // a newer pin/date is already on its way
        setConditions(result);
        setError(null);
        if (!date) setTodayThere(result.date);
      } catch (e) {
        if (id === requestId.current) setError(getErrorMessage(e));
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    }, FETCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [lat, lon, date, reloadKey]);

  // Directions of the sun at the API's instants for the shown day.
  const directions = useMemo(() => {
    if (!conditions || lat == null || lon == null) return null;
    const { sun } = conditions;
    return {
      sunrise: azimuthAt(sun.sunrise, lat, lon),
      sunset: azimuthAt(sun.sunset, lat, lon),
      // Sun at +6°: the high end of the golden hours (end of the morning one, start of the evening one).
      goldenMorning: azimuthAt(sun.morningGoldenHour.end, lat, lon),
      goldenEvening: azimuthAt(sun.eveningGoldenHour.start, lat, lon),
    };
  }, [conditions, lat, lon]);

  if (!point) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator color={colors.gold} />
        <Text style={styles.muted}>Ustalanie pozycji…</Text>
      </View>
    );
  }

  const year = Number(shownDate.slice(0, 4));
  const quickDates: { label: string; value: IsoDate | null }[] = [
    { label: 'Dziś', value: null },
    { label: 'Jutro', value: addDays(todayThere ?? localToday(), 1) },
    { label: '+7 dni', value: addDays(todayThere ?? localToday(), 7) },
    { label: 'Przesilenie letnie', value: `${year}-06-21` },
    { label: 'Przesilenie zimowe', value: `${year}-12-21` },
  ];
  const shift = (next: IsoDate) => setDate(next === todayThere ? null : next);

  const sun = conditions?.sun;
  const showNow = !!sun && date === null && isTodayThere(sun);
  const line = (azimuth: number | null | undefined, color: string, dashed = false) =>
    azimuth == null ? null : (
      <Polyline
        coordinates={[point, destination(point, azimuth, lineKm)]}
        strokeColor={color}
        strokeWidth={dashed ? 2 : 4}
        lineDashPattern={dashed ? [10, 8] : undefined}
      />
    );

  const subtitle = placeName ?? (pinMoved ? 'Wybrany punkt' : params?.title);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.searchRow}>
        <View style={styles.searchBox}>
          <Ionicons name="search" size={16} color={colors.textMuted} />
          <TextInput
            style={styles.searchInput}
            value={query}
            onChangeText={(text) => {
              setQuery(text);
              setSearchError(null);
              if (!text) setPlaces(null);
            }}
            placeholder="Miasto lub miejsce, np. Paryż, Lofoty, Tatry…"
            placeholderTextColor={colors.textFaint}
            returnKeyType="search"
            onSubmitEditing={search}
            autoCorrect={false}
          />
          {searching ? (
            <ActivityIndicator size="small" color={colors.gold} />
          ) : (
            query.trim().length >= 2 && (
              <Pressable accessibilityRole="button" accessibilityLabel="Szukaj" onPress={search} hitSlop={8}>
                <Text style={styles.searchAction}>Szukaj</Text>
              </Pressable>
            )
          )}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Moja lokalizacja"
          onPress={goToMe}
          disabled={locating}
          style={({ pressed }) => [styles.meButton, pressed && { opacity: 0.8 }]}
        >
          {locating ? (
            <ActivityIndicator size="small" color={colors.background} />
          ) : (
            <Ionicons name="locate" size={18} color={colors.background} />
          )}
        </Pressable>
      </View>
      {searchError && <Text style={styles.searchError}>{searchError}</Text>}
      {places && places.length > 0 && (
        <View style={styles.places}>
          {places.map((place, i) => (
            <Pressable
              key={place.id}
              onPress={() => choosePlace(place)}
              style={({ pressed }) => [styles.place, i > 0 && styles.placeBorder, pressed && { backgroundColor: colors.surfaceRaised }]}
            >
              <Ionicons name="location-outline" size={16} color={colors.gold} />
              <View style={{ flex: 1 }}>
                <Text style={styles.placeName} numberOfLines={1}>
                  {place.name}
                </Text>
                {!!place.detail && (
                  <Text style={styles.placeDetail} numberOfLines={1}>
                    {place.detail}
                  </Text>
                )}
              </View>
            </Pressable>
          ))}
          <Text style={styles.attribution}>Wyniki: © OpenStreetMap</Text>
        </View>
      )}

      {subtitle && (
        <Text style={styles.subtitle} numberOfLines={1}>
          {subtitle}
        </Text>
      )}

      <View style={styles.mapBox}>
        <MapView
          ref={mapRef}
          style={StyleSheet.absoluteFill}
          initialRegion={regionAround(point, 0.15)}
          customMapStyle={darkMapStyle}
          userInterfaceStyle="dark"
          showsUserLocation={!!coords}
          showsMyLocationButton={false}
          toolbarEnabled={false}
          showsCompass
          onPress={(e) => {
            if (e.nativeEvent.action !== 'marker-press') {
              setPicked(e.nativeEvent.coordinate);
              setPlaceName(null);
            }
          }}
          onRegionChangeComplete={(region) => setLineKm(Math.max(0.05, region.latitudeDelta * 111.32 * 0.4))}
        >
          {line(directions?.goldenMorning, LINE.goldenMorning, true)}
          {line(directions?.goldenEvening, LINE.goldenEvening, true)}
          {line(directions?.sunrise, LINE.sunrise)}
          {line(directions?.sunset, LINE.sunset)}
          <Marker coordinate={point} draggable pinColor={colors.gold} onDragEnd={(e) => {
              setPicked(e.nativeEvent.coordinate);
              setPlaceName(null);
            }}
          />
        </MapView>
        {loading && (
          <View style={styles.mapLoading} pointerEvents="none">
            <ActivityIndicator size="small" color={colors.gold} />
          </View>
        )}
      </View>
      <Text style={styles.hint}>
        Stuknij w mapę albo przeciągnij pinezkę · {point.latitude.toFixed(4)}, {point.longitude.toFixed(4)}
      </Text>

      <View style={styles.legend}>
        <LegendItem color={LINE.sunrise} label="Wschód" />
        <LegendItem color={LINE.sunset} label="Zachód" />
        <LegendItem color={LINE.goldenMorning} label="Słońce na końcu porannej złotej" dashed />
        <LegendItem color={LINE.goldenEvening} label="Słońce na początku wieczornej złotej" dashed />
      </View>

      <View style={styles.dateBar}>
        <DateArrow icon="play-back" label="Miesiąc wcześniej" onPress={() => shift(addMonths(shownDate, -1))} />
        <DateArrow icon="chevron-back" label="Dzień wcześniej" onPress={() => shift(addDays(shownDate, -1))} />
        <Text style={styles.dateText}>{formatLongDate(conditions?.date ?? shownDate)}</Text>
        <DateArrow icon="chevron-forward" label="Dzień później" onPress={() => shift(addDays(shownDate, 1))} />
        <DateArrow icon="play-forward" label="Miesiąc później" onPress={() => shift(addMonths(shownDate, 1))} />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.quickRow}>
        {quickDates.map((q) => {
          const active = q.value === null ? date === null : date === q.value;
          return (
            <Pressable
              key={q.label}
              onPress={() => setDate(q.value === todayThere ? null : q.value)}
              style={({ pressed }) => [styles.quick, active && styles.quickActive, pressed && { opacity: 0.8 }]}
            >
              <Text style={[styles.quickText, active && styles.quickTextActive]}>{q.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {error && (
        <View style={styles.errorBox}>
          <ErrorBox message={error} />
          <Button title="Spróbuj ponownie" variant="outline" icon="refresh" onPress={() => setReloadKey((k) => k + 1)} />
        </View>
      )}

      {conditions && sun && lat != null && lon != null && (
        <View style={[styles.results, loading && { opacity: 0.5 }]}>
          <Text style={styles.zone}>Godziny w strefie {conditions.timeZone}</Text>
          {showNow && <LightNow sun={sun} latitude={lat} longitude={lon} />}
          {sun.note && (
            <View style={styles.note}>
              <Ionicons name="information-circle-outline" size={16} color={colors.textMuted} />
              <Text style={styles.muted}>{sun.note}</Text>
            </View>
          )}

          <Section title="Rano" icon="sunny-outline">
            <Row kind="blue" label="Niebieska godzina" window={sun.morningBlueHour} />
            <Row kind="gold" label="Złota godzina" window={sun.morningGoldenHour} />
            <ClockLine
              icon="arrow-up-outline"
              label="Wschód"
              time={formatClock(sun.sunrise)}
              azimuth={directions?.sunrise ?? null}
            />
            <Forecast forecast={conditions.weather.morningGoldenHour} available={conditions.weather.available} />
          </Section>

          <Section title="Wieczór" icon="moon-outline">
            <Row kind="gold" label="Złota godzina" window={sun.eveningGoldenHour} />
            <ClockLine
              icon="arrow-down-outline"
              label="Zachód"
              time={formatClock(sun.sunset)}
              azimuth={directions?.sunset ?? null}
            />
            <Row kind="blue" label="Niebieska godzina" window={sun.eveningBlueHour} />
            <Forecast forecast={conditions.weather.eveningGoldenHour} available={conditions.weather.available} />
          </Section>

          <Text style={styles.faint}>
            Długość dnia: {formatTimeSpan(sun.dayLength)} · Górowanie: {formatClock(sun.solarNoon)}
          </Text>

          <Section title="Klimat światła" icon="color-palette-outline">
            <LightMoodPreview
              imageUrl={pinMoved ? undefined : params?.imageUrl}
              goldenTime={hasWindow(sun.eveningGoldenHour) ? formatWindow(sun.eveningGoldenHour) : undefined}
              blueTime={hasWindow(sun.eveningBlueHour) ? formatWindow(sun.eveningBlueHour) : undefined}
            />
          </Section>
        </View>
      )}
    </ScrollView>
  );
}

const hasWindow = (w: TimeWindow) => !!w.start || !!w.end;

function LegendItem({ color, label, dashed = false }: { color: string; label: string; dashed?: boolean }) {
  return (
    <View style={styles.legendItem}>
      <View style={[styles.legendLine, { borderColor: color, borderStyle: dashed ? 'dashed' : 'solid', borderTopWidth: dashed ? 2 : 4 }]} />
      <Text style={styles.legendText}>{label}</Text>
    </View>
  );
}

function DateArrow({ icon, label, onPress }: { icon: 'play-back' | 'play-forward' | 'chevron-back' | 'chevron-forward'; label: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => [styles.arrow, pressed && { opacity: 0.6 }]}
    >
      <Ionicons name={icon} size={icon.startsWith('play') ? 14 : 20} color={colors.gold} />
    </Pressable>
  );
}

function Row({ kind, label, window }: { kind: 'gold' | 'blue'; label: string; window: TimeWindow }) {
  const accent = kind === 'gold' ? colors.gold : colors.blue;
  return (
    <View style={[styles.windowRow, { backgroundColor: kind === 'gold' ? colors.goldSoft : colors.blueSoft }]}>
      <View style={[styles.dot, { backgroundColor: accent }]} />
      <Text style={styles.windowLabel}>{label}</Text>
      <Text style={[styles.windowValue, { color: accent }]}>{formatWindow(window)}</Text>
    </View>
  );
}

function ClockLine({
  icon,
  label,
  time,
  azimuth,
}: {
  icon: 'arrow-up-outline' | 'arrow-down-outline';
  label: string;
  time: string;
  azimuth: number | null;
}) {
  return (
    <View style={styles.clockRow}>
      <Ionicons name={icon} size={14} color={colors.textMuted} />
      <Text style={styles.muted}>{label}</Text>
      <Text style={styles.clockValue}>
        {time}
        {azimuth != null ? ` · ${formatAzimuth(azimuth)}` : ''}
      </Text>
    </View>
  );
}

function Forecast({ forecast, available }: { forecast: GoldenHourWeatherResponse | null; available: boolean }) {
  if (!forecast) {
    return (
      <Text style={styles.faint}>
        {available ? 'Prognoza pogody jest dostępna do 16 dni naprzód.' : 'Prognoza pogody jest niedostępna.'}
      </Text>
    );
  }
  const color = ratingColors[forecast.rating];
  return (
    <View style={styles.forecast}>
      <View style={[styles.ratingPill, { borderColor: color }]}>
        <Text style={[styles.ratingText, { color }]}>{ratingLabels[forecast.rating]}</Text>
      </View>
      <Text style={styles.forecastText}>{forecast.assessment}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxl },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.sm, backgroundColor: colors.background },
  subtitle: { color: colors.text, fontSize: 16, fontWeight: '700' },
  searchRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  searchInput: { flex: 1, color: colors.text, fontSize: 14, paddingVertical: spacing.sm + 2 },
  searchAction: { color: colors.gold, fontWeight: '800', fontSize: 13 },
  meButton: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.gold,
  },
  searchError: { color: colors.danger, fontSize: 12, marginTop: -spacing.xs },
  places: {
    marginTop: -spacing.xs,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  place: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2 },
  placeBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  placeName: { color: colors.text, fontSize: 14, fontWeight: '600' },
  placeDetail: { color: colors.textMuted, fontSize: 12 },
  attribution: { color: colors.textFaint, fontSize: 10, textAlign: 'right', padding: spacing.xs + 2 },
  mapBox: { height: 300, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.surface },
  mapLoading: {
    position: 'absolute',
    top: spacing.sm,
    right: spacing.sm,
    padding: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(11, 11, 13, 0.75)',
  },
  hint: { color: colors.textFaint, fontSize: 12, marginTop: -spacing.xs },
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.lg, rowGap: spacing.xs },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs + 2 },
  legendLine: { width: 22, height: 0 },
  legendText: { color: colors.textMuted, fontSize: 12 },
  dateBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    padding: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  arrow: { padding: spacing.xs + 2 },
  dateText: { flex: 1, textAlign: 'center', color: colors.text, fontSize: 14, fontWeight: '700' },
  quickRow: { gap: spacing.sm },
  quick: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs + 3,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surfaceRaised,
  },
  quickActive: { borderColor: colors.gold, backgroundColor: colors.goldSoft },
  quickText: { color: colors.textMuted, fontSize: 13, fontWeight: '600' },
  quickTextActive: { color: colors.gold },
  errorBox: { gap: spacing.sm },
  results: { gap: spacing.md },
  zone: { color: colors.textFaint, fontSize: 12 },
  note: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  muted: { color: colors.textMuted, fontSize: 13, flexShrink: 1 },
  faint: { color: colors.textFaint, fontSize: 12 },
  windowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radius.md,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  windowLabel: { color: colors.text, fontSize: 14, flex: 1 },
  windowValue: { fontSize: 14, fontWeight: '700', fontVariant: ['tabular-nums'] },
  clockRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md },
  clockValue: { marginLeft: 'auto', color: colors.text, fontSize: 14, fontWeight: '600', fontVariant: ['tabular-nums'] },
  forecast: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  ratingPill: { paddingHorizontal: spacing.sm, paddingVertical: 2, borderRadius: radius.pill, borderWidth: 1 },
  ratingText: { fontSize: 12, fontWeight: '800' },
  forecastText: { color: colors.textMuted, fontSize: 12, flex: 1 },
});
