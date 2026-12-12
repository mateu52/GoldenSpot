import { Linking, Platform, Share, StyleSheet, View } from 'react-native';

import type { ConditionsResponse, PhotoSpotResponse } from '../api/types';
import { spacing } from '../theme';
import { notify } from '../utils/confirm';
import { formatWindow, timeOfDayLabels } from '../utils/format';
import { Button } from './ui';

/** Universal map link: opens Google Maps in the app or the browser on any device. */
export function googleMapsLink(latitude: number, longitude: number): string {
  return `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`;
}

/**
 * Opens the phone's maps app at the spot: a labelled `geo:` pin on Android (the user picks the app and
 * starts navigation there), Apple Maps directions on iOS. Falls back to the Google Maps web link.
 */
async function openInMaps(spot: PhotoSpotResponse) {
  const { latitude: lat, longitude: lon } = spot;
  const label = encodeURIComponent(spot.title);
  const native =
    Platform.OS === 'android'
      ? `geo:${lat},${lon}?q=${lat},${lon}(${label})`
      : Platform.OS === 'ios'
        ? `https://maps.apple.com/?daddr=${lat},${lon}&q=${label}`
        : null;

  // No canOpenURL: on Android 11+ it needs <queries> in the manifest; trying is simpler and as reliable.
  if (native) {
    try {
      await Linking.openURL(native);
      return;
    } catch {
      // No app for geo: (rare) – the web link below still works.
    }
  }
  try {
    await Linking.openURL(googleMapsLink(lat, lon));
  } catch {
    notify('Nie udało się otworzyć map', 'Na tym urządzeniu nie ma aplikacji, która otworzy mapę.');
  }
}

/** Plain text for sharing: title, best time of day, today's golden hours (when known) and a map link. */
export function shareText(spot: PhotoSpotResponse, todaysConditions: ConditionsResponse | null): string {
  const lines = [spot.title, `Najlepsza pora: ${timeOfDayLabels[spot.bestTimeOfDay]}`];
  if (todaysConditions) {
    const { morningGoldenHour, eveningGoldenHour } = todaysConditions.sun;
    const parts = [
      morningGoldenHour.start || morningGoldenHour.end ? `rano ${formatWindow(morningGoldenHour)}` : null,
      eveningGoldenHour.start || eveningGoldenHour.end ? `wieczorem ${formatWindow(eveningGoldenHour)}` : null,
    ].filter(Boolean);
    if (parts.length) lines.push(`Dziś złota godzina: ${parts.join(', ')} (czas lokalny)`);
  }
  lines.push(`Mapa: ${googleMapsLink(spot.latitude, spot.longitude)}`, '', 'Z aplikacji GoldenSpot');
  return lines.join('\n');
}

/**
 * "Prowadź (Mapy)" and "Udostępnij" for a spot. `todaysConditions` are the conditions for today at the
 * spot, or null when they aren't loaded (or the screen shows another day); the share text then skips them.
 */
export default function SpotActions({
  spot,
  todaysConditions,
}: {
  spot: PhotoSpotResponse;
  todaysConditions: ConditionsResponse | null;
}) {
  const share = async () => {
    try {
      await Share.share({ title: spot.title, message: shareText(spot, todaysConditions) });
    } catch {
      notify('Nie udało się udostępnić', 'Spróbuj ponownie.');
    }
  };

  return (
    <View style={styles.row}>
      <Button title="Prowadź (Mapy)" icon="navigate-outline" onPress={() => void openInMaps(spot)} style={styles.button} />
      <Button title="Udostępnij" icon="share-social-outline" variant="outline" onPress={() => void share()} style={styles.button} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.sm },
  button: { flex: 1 },
});
