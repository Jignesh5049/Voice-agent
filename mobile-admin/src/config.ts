// Set this to your own trusted HTTPS NestJS API before a release build.
// Build-time only: the login screen never offers a user-editable credential destination.
export const PRODUCTION_API: string = '';

// For a USB Android device with adb reverse tcp:3000 tcp:3000, use localhost instead.
export const DEVELOPMENT_API_ANDROID = 'http://10.0.2.2:3000/api/v1';
