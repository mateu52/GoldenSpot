import { Platform } from 'react-native';

/**
 * Template of src/config.ts, which is local (gitignored). `npm install` copies this file to
 * src/config.ts when it is missing (scripts/ensure-local-config.js); then edit your copy.
 *
 * Where is the GoldenSpot.Api running?
 *
 *  - 'emulator' – Android emulator reaches the host's localhost via 10.0.2.2;
 *                 iOS simulator and web use localhost directly.
 *                 Run the API with:  dotnet run --project GoldenSpot.Api
 *  - 'device'   – a real phone on the same Wi-Fi as the computer. Set DEV_MACHINE_LAN_IP
 *                 to the computer's IP (Windows: `ipconfig`, IPv4 Address) and run the API with:
 *                 dotnet run --project GoldenSpot.Api --launch-profile lan
 *
 * EXPO_PUBLIC_API_URL (e.g. in GoldenSpot.Mobile/.env.local) overrides both, without code edits.
 * EAS builds set it in eas.json (preview: https://goldenspot-api.onrender.com), so they never
 * use the local addresses below.
 */
const API_TARGET: 'emulator' | 'device' = 'emulator';
const DEV_MACHINE_LAN_IP = '192.168.0.100'; // your computer's Wi-Fi IPv4 address
const API_PORT = 5109;

function resolveApiBaseUrl(): string {
  const fromEnv = process.env.EXPO_PUBLIC_API_URL;
  if (fromEnv) return fromEnv.replace(/\/+$/, '');

  if (API_TARGET === 'device') return `http://${DEV_MACHINE_LAN_IP}:${API_PORT}`;

  const host = Platform.OS === 'android' ? '10.0.2.2' : 'localhost';
  return `http://${host}:${API_PORT}`;
}

export const API_BASE_URL = resolveApiBaseUrl();
