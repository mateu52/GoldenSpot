import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

import { imageSource } from '../api/client';
import { colors, radius, spacing } from '../theme';

// "Klimat światła": the same scene in golden vs blue hour. With a spot photo, the photo gets a warm or a
// cool tint; without one, a stylised sky with a horizon. An illustration, not a simulation.

type Mood = 'golden' | 'blue';

const MOODS: Record<
  Mood,
  { title: string; icon: 'sunny' | 'moon-outline'; accent: string; sky: [string, string, string]; tint: [string, string, string]; text: string }
> = {
  golden: {
    title: 'Złota godzina',
    icon: 'sunny',
    accent: colors.gold,
    sky: ['#3B2A5C', '#E0785A', '#F6C25B'],
    tint: ['rgba(255, 196, 92, 0.10)', 'rgba(242, 150, 60, 0.28)', 'rgba(217, 110, 43, 0.50)'],
    text: 'Ciepłe, miękkie światło z boku, długie cienie, złote refleksy i rozświetlone kontury.',
  },
  blue: {
    title: 'Niebieska godzina',
    icon: 'moon-outline',
    accent: colors.blue,
    sky: ['#0B1230', '#22356E', '#5E79B8'],
    tint: ['rgba(20, 30, 80, 0.45)', 'rgba(40, 70, 150, 0.40)', 'rgba(10, 16, 48, 0.62)'],
    text: 'Chłodne, równe światło bez cieni, nasycony błękit nieba, dobry moment na światła miasta.',
  },
};

function MoodCard({ mood, imageUrl, time }: { mood: Mood; imageUrl?: string; time?: string }) {
  const m = MOODS[mood];
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const loaded = imageSource(imageUrl);
  // A photo that fails to load falls back to the stylised sky.
  const source = loaded && loaded.uri !== failedUri ? loaded : null;
  return (
    <View style={styles.card}>
      <View style={styles.frame}>
        {source ? (
          <>
            <Image
              source={source}
              style={StyleSheet.absoluteFill}
              resizeMode="cover"
              onError={() => setFailedUri(source.uri ?? null)}
            />
            <LinearGradient colors={m.tint} style={StyleSheet.absoluteFill} start={{ x: 0.5, y: 0 }} end={{ x: 0.5, y: 1 }} />
          </>
        ) : (
          <>
            <LinearGradient colors={m.sky} style={StyleSheet.absoluteFill} start={{ x: 0.5, y: 0 }} end={{ x: 0.5, y: 1 }} />
            {mood === 'golden' && <View style={styles.sunDisc} />}
            {/* Horizon silhouette: two hills. */}
            <View style={[styles.hill, styles.hillBack, { backgroundColor: mood === 'golden' ? '#5A2E2A' : '#0E1636' }]} />
            <View style={[styles.hill, styles.hillFront, { backgroundColor: mood === 'golden' ? '#2A1716' : '#070B1E' }]} />
            {mood === 'blue' && (
              <View style={styles.cityLights}>
                {[0, 1, 2, 3, 4, 5].map((i) => (
                  <View key={i} style={styles.cityLight} />
                ))}
              </View>
            )}
          </>
        )}
        <View style={[styles.badge, { borderColor: m.accent }]}>
          <Ionicons name={m.icon} size={12} color={m.accent} />
          <Text style={[styles.badgeText, { color: m.accent }]}>{m.title}</Text>
        </View>
      </View>
      {time && <Text style={[styles.time, { color: m.accent }]}>{time}</Text>}
      <Text style={styles.text}>{m.text}</Text>
    </View>
  );
}

/** Two cards side by side. `goldenTime` / `blueTime`: e.g. "19:42 – 20:31" (evening windows). */
export default function LightMoodPreview({ imageUrl, goldenTime, blueTime }: { imageUrl?: string; goldenTime?: string; blueTime?: string }) {
  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <MoodCard mood="golden" imageUrl={imageUrl} time={goldenTime} />
        <MoodCard mood="blue" imageUrl={imageUrl} time={blueTime} />
      </View>
      <Text style={styles.note}>
        {imageUrl
          ? 'Poglądowe zabarwienie zdjęcia spotu, nie symulacja rzeczywistego światła.'
          : 'Poglądowa ilustracja klimatu. Otwórz planer ze spotu, żeby zobaczyć jego zdjęcie.'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.md },
  card: { flex: 1, gap: spacing.xs + 2 },
  frame: { aspectRatio: 3 / 4, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.surfaceRaised },
  sunDisc: {
    position: 'absolute',
    left: '50%',
    bottom: '26%',
    width: 34,
    height: 34,
    marginLeft: -17,
    borderRadius: 17,
    backgroundColor: '#FFD27A',
    shadowColor: '#FFB347',
    shadowOpacity: 0.9,
    shadowRadius: 14,
    elevation: 6,
  },
  hill: { position: 'absolute', borderTopLeftRadius: 200, borderTopRightRadius: 200 },
  hillBack: { left: '-20%', right: '25%', bottom: 0, height: '34%' },
  hillFront: { left: '30%', right: '-25%', bottom: 0, height: '26%' },
  cityLights: { position: 'absolute', left: '38%', bottom: '10%', flexDirection: 'row', gap: 6 },
  cityLight: { width: 3, height: 3, borderRadius: 2, backgroundColor: '#FFD98A' },
  badge: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 3,
    borderRadius: radius.pill,
    borderWidth: 1,
    backgroundColor: 'rgba(11, 11, 13, 0.7)',
  },
  badgeText: { fontSize: 11, fontWeight: '800' },
  time: { fontSize: 13, fontWeight: '800' },
  text: { color: colors.textMuted, fontSize: 12, lineHeight: 16 },
  note: { color: colors.textFaint, fontSize: 11 },
});
