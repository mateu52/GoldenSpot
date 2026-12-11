import type { IsoDate, IsoDateTime, TimeOfDay, TimeWindow } from '../api/types';

export const timeOfDayLabels: Record<TimeOfDay, string> = {
  Any: 'Dowolna pora',
  Sunrise: 'Wschód słońca',
  GoldenHourMorning: 'Poranna złota godzina',
  Morning: 'Rano',
  Midday: 'Południe',
  Afternoon: 'Popołudnie',
  GoldenHourEvening: 'Wieczorna złota godzina',
  Sunset: 'Zachód słońca',
  BlueHour: 'Niebieska godzina',
  Night: 'Noc',
};

/**
 * "HH:mm" as wall-clock time at the spot. The API sends DateTimeOffset with the spot's offset,
 * so we read it straight from the string instead of converting to the phone's time zone.
 */
export function formatClock(value: IsoDateTime | null | undefined): string {
  if (!value) return '—';
  const match = /T(\d{2}:\d{2})/.exec(value);
  return match ? match[1] : '—';
}

export function formatWindow(window: TimeWindow): string {
  if (!window.start && !window.end) return 'brak';
  return `${formatClock(window.start)} – ${formatClock(window.end)}`;
}

/** C# TimeSpan "hh:mm:ss(.fffffff)" or "d.hh:mm:ss" -> "10 h 25 min". */
export function formatTimeSpan(value: string): string {
  const match = /^(?:(\d+)\.)?(\d{1,2}):(\d{2})/.exec(value);
  if (!match) return value;
  const hours = Number(match[1] ?? 0) * 24 + Number(match[2]);
  return `${hours} h ${Number(match[3])} min`;
}

/** "yyyy-MM-dd" -> "wt., 9 gru 2026" (date-only, no time-zone shift). */
export function formatDate(value: IsoDate): string {
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.toLocaleDateString('pl-PL', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function addDays(value: IsoDate, days: number): IsoDate {
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(Date.UTC(y, m - 1, d + days));
  return date.toISOString().slice(0, 10);
}

/** Great-circle distance in km. */
export function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}

export function formatDistance(km: number): string {
  if (km < 1) return `${Math.round(km * 1000)} m`;
  if (km < 100) return `${km.toFixed(1).replace('.', ',')} km`;
  return `${Math.round(km)} km`;
}

/** "11 grudnia 2026" from an ISO timestamp (join date, last spot), in the phone's time zone. */
export function formatDayLong(iso: IsoDateTime): string {
  return new Date(iso).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', year: 'numeric' });
}

/** "1 spot", "3 spoty", "5 spotów", "22 spoty" (Polish plural). */
export function spotsLabel(n: number): string {
  if (n === 1) return '1 spot';
  const last = n % 10;
  const lastTwo = n % 100;
  return last >= 2 && last <= 4 && (lastTwo < 12 || lastTwo > 14) ? `${n} spoty` : `${n} spotów`;
}

/** "11 gru 2026, 18:05" (comments), in the phone's time zone. */
export function formatDateTimeShort(iso: IsoDateTime): string {
  const d = new Date(iso);
  const day = d.toLocaleDateString('pl-PL', { day: 'numeric', month: 'short', year: 'numeric' });
  const time = d.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
  return `${day}, ${time}`;
}
