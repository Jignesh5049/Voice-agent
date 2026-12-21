import { Platform } from 'react-native';

// Set this to your own trusted HTTPS NestJS API before a release build.
// Build-time only: the login screen never offers a user-editable credential destination.
export const PRODUCTION_API: string = '';

// Local development API endpoints:
// - Android emulator reaches the host machine via 10.0.2.2
// - Physical USB Android devices use localhost with: adb reverse tcp:3000 tcp:3000
export const DEVELOPMENT_API_ANDROID_EMULATOR = 'http://10.0.2.2:3000/api/v1';
export const DEVELOPMENT_API_ANDROID_DEVICE = 'http://localhost:3000/api/v1';

type AndroidDeviceConstants = {
  Fingerprint?: string;
  Model?: string;
  Manufacturer?: string;
  Brand?: string;
};

export function isAndroidEmulator(
  constants?: AndroidDeviceConstants,
): boolean {
  const info =
    constants ??
    (Platform.OS === 'android'
      ? (Platform.constants as AndroidDeviceConstants | undefined)
      : undefined);
  if (!info) return false;

  const fingerprint = (info.Fingerprint ?? '').toLowerCase();
  const model = (info.Model ?? '').toLowerCase();
  const manufacturer = (info.Manufacturer ?? '').toLowerCase();
  const brand = (info.Brand ?? '').toLowerCase();

  return (
    fingerprint.startsWith('generic') ||
    fingerprint.startsWith('unknown') ||
    fingerprint.includes('vbox') ||
    fingerprint.includes('sdk_gphone') ||
    fingerprint.includes('emulator') ||
    model.includes('emulator') ||
    model.includes('android sdk built for') ||
    model.includes('sdk_gphone') ||
    model.includes('google_sdk') ||
    manufacturer.includes('genymotion') ||
    brand.startsWith('generic')
  );
}

export const DEVELOPMENT_API_ANDROID = isAndroidEmulator()
  ? DEVELOPMENT_API_ANDROID_EMULATOR
  : DEVELOPMENT_API_ANDROID_DEVICE;
