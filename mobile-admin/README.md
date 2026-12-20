# Voice Agent Admin

A standalone, bare React Native app for the Voice-agent restaurant staff dashboard. Uses the React Native Community CLI with checked-in Android and iOS projects. No Expo or webview. The existing Next.js dashboard and NestJS API are unchanged.

## Run locally

1. Complete the [native environment setup](https://reactnative.dev/docs/set-up-your-environment) for React Native 0.89.1. Use Node.js 22.11+; the Android project specifies SDK 37, Build Tools 37.0.0, and NDK 28.2.13676358. For iOS, use macOS with Xcode and CocoaPods.
2. Start the NestJS API separately using the repository's usual setup (`pnpm dev:api` at the repository root, with its local PostgreSQL/Redis configuration). Use an existing staff account on that environment.
3. From `mobile-admin/`, run `npm ci`, then `npm start`.
4. In another terminal in `mobile-admin/`, run `npm run android`. For iOS on macOS, run `bundle install`, then `cd ios && bundle exec pod install`, then run `npm run ios` from `mobile-admin/`.

In debug builds, an Android emulator reaches the local API via `http://10.0.2.2:3000/api/v1` and an iOS simulator uses `http://localhost:3000/api/v1`. For an Android device on USB, run `adb reverse tcp:3000 tcp:3000` and change `DEVELOPMENT_API_ANDROID` in `src/config.ts` to `http://localhost:3000/api/v1`.

For a production-connected build, set `PRODUCTION_API` in `src/config.ts` to your approved HTTPS API ending in `/api/v1` (the API origin, not the dashboard). Release mode rejects unset or non-HTTPS endpoints. The URL is build-time and is not editable at login. Keep credentials and signing materials out of Git; release signing is not provisioned. Android uses the Gradle-generated local debug key only for the debug variant.

## What is included

| Mobile view | Existing API | Capability |
| --- | --- | --- |
| Sign-in / Account | `POST /auth/login`, `GET /auth/me`, `POST /auth/refresh`, `POST /auth/logout` | Existing staff credentials, profile, rotating sessions and sign-out |
| Overview | `GET /metrics/sales-summary` | Gross sales, order count, average order value and active orders |
| Orders | `GET /orders`, `GET /orders/:id`, `PATCH /orders/:id/status` | Search, pagination, status filter, order items/modifiers and kitchen progression. The list refreshes every 20 seconds while in the foreground, or on pull-to-refresh. |
| Menu | `GET /menu`, `PATCH /menu/items/:id` | Category navigation, price changes and availability |
| Customers | `GET /customers/sms/lookup` | Exact phone lookup and loyalty balance. It does not send SMS. |

The server remains the authority for authentication, permissions, and mutations. Access and refresh tokens stay in memory, not local storage. A cold start requires sign-in. The mobile app intentionally does not include manual order creation, refunds, CSV import, bulk SMS, printer configuration, or writable restaurant settings. Use the web dashboard for those workflows.

## Verify

```sh
npm run typecheck
npm run lint
npm test -- --runInBand
```

Tests use fixtures for staff login, sales overview, token rotation, sign-out, order request parameters and failure handling. For a native smoke test, run against a local or staging API with a test account and order. Verify login, status changes in the web dashboard, menu edits, customer lookup, and sign-out. Do not test mutations against a live restaurant unless separately authorised.
