import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import type { SunTimesResponse } from '../api/types';
import { colors, radius, spacing } from '../theme';
import { currentPhase, formatAzimuth, formatCountdown, sunPosition } from '../utils/sun';

/** True when `sun` describes the day that is "today" at the place (solar noon within 12 h of now). */
export function isTodayThere(sun: SunTimesResponse, now: Date = new Date()): boolean {
  return Math.abs(new Date(sun.solarNoon).getTime() - now.getTime()) < 12 * 3_600_000;
}

/** Re-renders every minute (countdowns, sun position). */
export function useNow(intervalMs = 60_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(timer);
  }, [intervalMs]);
  return now;
}

/**
 * "Trwa złota godzina · jeszcze 25 min" / "Następna: wieczorna złota godzina za 1 h 10 min", plus where the
 * sun is right now. Only meaningful for today at the place; the caller checks that.
 */
export default function LightNow({ sun, latitude, longitude }: { sun: SunTimesResponse; latitude: number; longitude: number }) {
  const now = useNow();
  const phase = currentPhase(sun, now, latitude, longitude);
  const position = sunPosition(now, latitude, longitude);

  const accent = phase.kind === 'golden' ? colors.gold : phase.kind === 'blue' ? colors.blue : colors.textMuted;
  const background = phase.kind === 'golden' ? colors.goldSoft : phase.kind === 'blue' ? colors.blueSoft : colors.surface;
  const icon = phase.kind === 'golden' ? 'sunny' : phase.kind === 'blue' ? 'moon-outline' : phase.kind === 'day' ? 'sunny-outline' : 'moon';

  let detail: string | null = null;
  if (phase.endsAt) detail = `jeszcze ${formatCountdown(phase.endsAt.getTime() - now.getTime())}`;
  else if (phase.next) detail = `Następna: ${phase.next.label} za ${formatCountdown(phase.next.startsAt.getTime() - now.getTime())}`;
  else if (sun.note) detail = sun.note;
  else detail = 'Dziś nie będzie już złotej ani niebieskiej godziny.';

  const elevation = Math.round(position.elevation);
  const height =
    elevation >= 0 ? `${elevation}° nad horyzontem` : `${Math.abs(elevation)}° pod horyzontem`;

  return (
    <View style={[styles.box, { backgroundColor: background, borderColor: accent }]}>
      <View style={styles.row}>
        <Ionicons name={icon} size={18} color={accent} />
        <Text style={[styles.phase, { color: accent }]}>{phase.endsAt ? phase.label : `Teraz: ${phase.label.toLowerCase()}`}</Text>
      </View>
      {detail && <Text style={styles.detail}>{detail}</Text>}
      <View style={styles.row}>
        {/* The arrow points where the sun is (0° = north = up). */}
        <Ionicons
          name="arrow-up"
          size={14}
          color={colors.textMuted}
          style={{ transform: [{ rotate: `${Math.round(position.azimuth)}deg` }] }}
        />
        <Text style={styles.sun}>
          Słońce: {height} · azymut {formatAzimuth(position.azimuth)}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: spacing.xs + 2, padding: spacing.md, borderRadius: radius.md, borderWidth: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  phase: { fontSize: 15, fontWeight: '800' },
  detail: { color: colors.text, fontSize: 13 },
  sun: { color: colors.textMuted, fontSize: 12, flexShrink: 1 },
});
