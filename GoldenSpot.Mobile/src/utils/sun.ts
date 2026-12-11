import type { SunTimesResponse, TimeOfDay, TimeWindow } from '../api/types';

// Sun position with the same NOAA formulas and thresholds as GoldenSpot.Api/Services/SunCalculator.cs, so
// the phone agrees with the times from /conditions. Altitudes are geometric (no refraction), like on the
// server; -0.833° at sunrise/sunset accounts for refraction and the sun's radius.

export const SUNRISE_ALTITUDE = -0.833;
export const GOLDEN_HOUR_HIGH = 6;
export const GOLDEN_HOUR_LOW = -4;
export const BLUE_HOUR_LOW = -6;

const rad = (deg: number) => (deg * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
const normalize = (d: number) => ((d % 360) + 360) % 360;

/** Solar declination (degrees) and equation of time (minutes) for an instant. */
function solarParameters(date: Date): { declination: number; equationOfTime: number } {
  const julianDay = date.getTime() / 86_400_000 + 2440587.5;
  const t = (julianDay - 2451545.0) / 36525.0;

  const meanLong = normalize(280.46646 + t * (36000.76983 + t * 0.0003032));
  const meanAnomaly = 357.52911 + t * (35999.05029 - 0.0001537 * t);
  const eccentricity = 0.016708634 - t * (0.000042037 + 0.0000001267 * t);

  const center =
    Math.sin(rad(meanAnomaly)) * (1.914602 - t * (0.004817 + 0.000014 * t)) +
    Math.sin(rad(2 * meanAnomaly)) * (0.019993 - 0.000101 * t) +
    Math.sin(rad(3 * meanAnomaly)) * 0.000289;
  const trueLong = meanLong + center;
  const omega = 125.04 - 1934.136 * t;
  const apparentLong = trueLong - 0.00569 - 0.00478 * Math.sin(rad(omega));

  const meanObliquity = 23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60;
  const obliquity = meanObliquity + 0.00256 * Math.cos(rad(omega));
  const declination = deg(Math.asin(Math.sin(rad(obliquity)) * Math.sin(rad(apparentLong))));

  const y = Math.tan(rad(obliquity / 2)) ** 2;
  const l0 = rad(meanLong);
  const m = rad(meanAnomaly);
  const equationOfTime =
    4 *
    deg(
      y * Math.sin(2 * l0) -
        2 * eccentricity * Math.sin(m) +
        4 * eccentricity * y * Math.sin(m) * Math.cos(2 * l0) -
        0.5 * y * y * Math.sin(4 * l0) -
        1.25 * eccentricity * eccentricity * Math.sin(2 * m),
    );
  return { declination, equationOfTime };
}

export interface SunPosition {
  /** Degrees above (+) or below (−) the horizon, geometric. */
  elevation: number;
  /** Degrees clockwise from north (0 = N, 90 = E, 180 = S, 270 = W). */
  azimuth: number;
  /** Hour angle in degrees: negative before solar noon (morning), positive after. */
  hourAngle: number;
}

/** Where the sun is at `date` seen from `latitude`/`longitude`. */
export function sunPosition(date: Date, latitude: number, longitude: number): SunPosition {
  const { declination, equationOfTime } = solarParameters(date);
  const utcMinutes = date.getUTCHours() * 60 + date.getUTCMinutes() + date.getUTCSeconds() / 60;
  const trueSolarMinutes = (((utcMinutes + equationOfTime + 4 * longitude) % 1440) + 1440) % 1440;
  const hourAngle = trueSolarMinutes / 4 - 180;

  const lat = rad(latitude);
  const dec = rad(declination);
  const ha = rad(hourAngle);
  const cosZenith = Math.min(1, Math.max(-1, Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(ha)));
  const elevation = 90 - deg(Math.acos(cosZenith));
  const azimuth = normalize(deg(Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(lat) - Math.tan(dec) * Math.cos(lat))) + 180);
  return { elevation, azimuth, hourAngle };
}

const COMPASS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];

/** 16-point compass label, e.g. 245° -> "WSW". */
export function compassLabel(azimuth: number): string {
  return COMPASS[Math.round(normalize(azimuth) / 22.5) % 16];
}

/** "245° WSW". */
export function formatAzimuth(azimuth: number): string {
  return `${Math.round(normalize(azimuth))}° ${compassLabel(azimuth)}`;
}

/** Azimuth of the sun at an ISO instant from the API (e.g. sunrise), or null when there is none. */
export function azimuthAt(iso: string | null | undefined, latitude: number, longitude: number): number | null {
  if (!iso) return null;
  const time = new Date(iso);
  return Number.isNaN(time.getTime()) ? null : sunPosition(time, latitude, longitude).azimuth;
}

/**
 * The form's time of day for a moment (photo taken at `date`), or null when the sun is higher than the
 * golden hour (the form offers no "daytime" choice). Morning/evening by the hour angle.
 */
export function classifyTimeOfDay(date: Date, latitude: number, longitude: number): TimeOfDay | null {
  const { elevation, hourAngle } = sunPosition(date, latitude, longitude);
  const morning = hourAngle < 0;
  if (elevation < BLUE_HOUR_LOW) return 'Night';
  if (elevation < GOLDEN_HOUR_LOW) return 'BlueHour';
  if (elevation < 1) return morning ? 'Sunrise' : 'Sunset';
  if (elevation < GOLDEN_HOUR_HIGH) return morning ? 'GoldenHourMorning' : 'GoldenHourEvening';
  return null;
}

export type PhaseKind = 'golden' | 'blue' | 'day' | 'night';

export interface LightPhase {
  kind: PhaseKind;
  /** "Trwa złota godzina", "Dzień", "Noc". */
  label: string;
  /** When the current golden/blue window ends. */
  endsAt?: Date;
  /** The next golden/blue window today, if any. */
  next?: { label: string; kind: 'golden' | 'blue'; startsAt: Date };
}

const WINDOWS: { key: keyof Pick<SunTimesResponse, 'morningBlueHour' | 'morningGoldenHour' | 'eveningGoldenHour' | 'eveningBlueHour'>; kind: 'golden' | 'blue'; label: string }[] = [
  { key: 'morningBlueHour', kind: 'blue', label: 'poranna niebieska godzina' },
  { key: 'morningGoldenHour', kind: 'golden', label: 'poranna złota godzina' },
  { key: 'eveningGoldenHour', kind: 'golden', label: 'wieczorna złota godzina' },
  { key: 'eveningBlueHour', kind: 'blue', label: 'wieczorna niebieska godzina' },
];

const toDate = (iso: string | null) => (iso ? new Date(iso) : null);

/** The golden/blue window that `now` falls into, if any (instants, so the time zone doesn't matter). */
export function isWindowActive(window: TimeWindow, now: Date): boolean {
  const start = toDate(window.start);
  const end = toDate(window.end);
  return !!start && !!end && start <= now && now < end;
}

/** What the light is doing at `now` for the day in `sun` (today at the spot), and what comes next. */
export function currentPhase(sun: SunTimesResponse, now: Date, latitude: number, longitude: number): LightPhase {
  let next: LightPhase['next'];
  for (const w of WINDOWS) {
    const window = sun[w.key];
    if (isWindowActive(window, now)) {
      return {
        kind: w.kind,
        label: w.kind === 'golden' ? 'Trwa złota godzina' : 'Trwa niebieska godzina',
        endsAt: toDate(window.end)!,
      };
    }
    const start = toDate(window.start);
    if (!next && start && start > now) next = { label: w.label, kind: w.kind, startsAt: start };
  }
  const { elevation } = sunPosition(now, latitude, longitude);
  return elevation >= GOLDEN_HOUR_HIGH ? { kind: 'day', label: 'Dzień', next } : { kind: 'night', label: 'Noc', next };
}

/** "25 min", "1 h 10 min", "3 h". */
export function formatCountdown(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / 60_000));
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}
