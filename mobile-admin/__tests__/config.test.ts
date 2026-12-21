import { isAndroidEmulator } from '../src/config';

describe('isAndroidEmulator', () => {
  it('detects standard Android Studio emulators', () => {
    expect(
      isAndroidEmulator({
        Fingerprint: 'google/sdk_gphone64_x86_64/emu64xa:14/UE1A/123:userdebug/dev-keys',
        Model: 'sdk_gphone64_x86_64',
        Manufacturer: 'Google',
        Brand: 'google',
      }),
    ).toBe(true);

    expect(
      isAndroidEmulator({
        Fingerprint: 'generic_x86/sdk_phone_x86/generic_x86:11/RSR1/1:userdebug/test-keys',
        Model: 'Android SDK built for x86',
        Manufacturer: 'Google',
        Brand: 'generic_x86',
      }),
    ).toBe(true);
  });

  it('treats physical Android phones as non-emulators', () => {
    expect(
      isAndroidEmulator({
        Fingerprint: 'google/shiba/shiba:14/UQ1A/123:user/release-keys',
        Model: 'Pixel 8',
        Manufacturer: 'Google',
        Brand: 'google',
      }),
    ).toBe(false);

    expect(
      isAndroidEmulator({
        Fingerprint: 'samsung/dm3qxxx/dm3q:14/UP1A/123:user/release-keys',
        Model: 'SM-S918B',
        Manufacturer: 'samsung',
        Brand: 'samsung',
      }),
    ).toBe(false);
  });
});
