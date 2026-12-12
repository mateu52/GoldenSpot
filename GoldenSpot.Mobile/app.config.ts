import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * Build-time additions on top of app.json (which stays the main config).
 *
 * - Plain HTTP to the dev API (http://<LAN IP>:5109) is blocked in Android release builds unless
 *   cleartext traffic is allowed. It's allowed for every build except the EAS "production"
 *   profile, which must talk to an HTTPS API.
 * - react-native-maps needs a Google Maps key in any build outside Expo Go, otherwise the map
 *   screens crash. Set GOOGLE_MAPS_ANDROID_API_KEY as an EAS environment variable (expo.dev ->
 *   project -> Environment variables) or in your shell. It's never committed.
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const isProduction = process.env.EAS_BUILD_PROFILE === 'production';
  const androidMapsKey = process.env.GOOGLE_MAPS_ANDROID_API_KEY;

  return {
    ...(config as ExpoConfig),
    plugins: [
      ...(config.plugins ?? []),
      [
        'expo-build-properties',
        {
          android: {
            usesCleartextTraffic: !isProduction,
            // R8 in release builds stripped Room's generated WorkDatabase_Impl (WorkManager, pulled in
            // by react-native-maps), so the APK crashed at start in androidx.startup.InitializationProvider:
            // "Failed to create an instance of class androidx.work.impl.WorkDatabase". Room finds these
            // classes by reflection, so keep them.
            extraProguardRules: [
              '-keep class androidx.work.impl.WorkDatabase_Impl { *; }',
              '-keep class * extends androidx.room.RoomDatabase { <init>(); }',
            ].join('\n'),
          },
        },
      ],
      ['react-native-maps', androidMapsKey ? { androidGoogleMapsApiKey: androidMapsKey } : {}],
    ],
  };
};
