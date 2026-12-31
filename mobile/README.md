# RO-Wise Mobile

React Native (Expo SDK 58, Expo Router) companion app for RO-Wise. It talks to the
**same Express API and PostgreSQL database** as the web app; no separate backend or
schema exists for mobile.

The screens follow the "Deep Water" design system and the mobile concept mockups in
`docs/screenshots/mobile/`.

## Run

For the web and Android demo, connect the phone and run `npm run dev` at the repository root. For mobile development with Expo Go and live reload, use Node 22.13+ on the 22.x line or Node 24.3+ on the 24.x line and run the following in a second terminal.

```bash
cd mobile
npm ci
npm start            # Open with a matching Expo Go client
```

For a local native build, use `npm run android` with an Android device or emulator,
or `npm run ios` on macOS with Xcode. The Android debug APK uses Metro during development.
For a browser preview use `npm run web`.

### Present on an Android phone over USB (Windows)

The bundled demo APK runs on 64-bit ARM Android phones. It includes the app's JavaScript, fonts and images. The PC runs Express and PostgreSQL. Keep it awake and leave the USB cable connected.

1. Enable Developer options and USB debugging on the phone. Connect it with a USB data cable, unlock it and accept the debugging authorization prompt.
2. From the project root run:

```powershell
npm run dev
```

The launcher starts or reuses the database, API and web server, opens the browser, then waits for a phone. When one is connected it installs RO-Wise, forwards port 4000 over USB and opens the app. You can plug the phone in before or after running the command, and unplug and reconnect it at any time. Keep the terminal open. If the device list is empty, check the data cable and Windows USB driver. If it says `unauthorized`, unlock the phone and accept the prompt.

3. Sign in as `admin@ro-wise.local` using its seeded password. When the verification screen appears, open a second PowerShell terminal on the PC:

```powershell
Get-Content "$env:USERPROFILE\.ro-wise-demo-mail\admin@ro-wise.local.txt"
```

Enter that six-digit code on the phone. Each new sign-in request replaces the previous code. Development accounts under `@ro-wise.local` use this local mailbox. Real addresses use SMTP and require network access. For another demo user, substitute their email in the path.

**The phone app rebuilds itself.** When `mobile/` or `packages/shared` changed since the last build, `npm run dev` builds a new version (about 5 minutes, log in `.tmp/phone-build.log`), installs it and opens it. Nothing changed means no build. It needs the Android SDK and Java, both of which come with Android Studio. To build without a phone connected, run `node mobile/build-apk.mjs`.

The local demo build uses the Android development signing key. Its APK is at `mobile/android/app/build/outputs/apk/release/app-release.apk`. The debug APK remains available for development with Metro. For that variant, also forward port 8081 with `adb reverse tcp:8081 tcp:8081`, set the API URL as above, and run `npx.cmd expo start --localhost` from `mobile`.

### API address

The app resolves the API in this order:

1. `EXPO_PUBLIC_API_URL` (copy `.env.example` to `.env` and set your PC's LAN IP for a
   physical phone).
2. The Metro dev-server host on port 4000 — a phone on the same Wi-Fi reaches your
   development machine automatically.
3. Platform fallback: `10.0.2.2:4000` on Android emulators, `localhost:4000` elsewhere.

The base path is `/api/v1`. Set `EXPO_PUBLIC_API_URL` before exporting for a deployed server. For an Expo web preview, the browser origin must be allowed by the API's CORS configuration. A static web host must serve `index.html` for application routes.

## Auth on mobile

The backend sets the refresh token as an httpOnly cookie for browsers. Native apps
have no trustworthy cookie jar, so the same `/auth/*` endpoints accept an explicit
`x-ro-client: mobile` header: OTP verification and refresh return `refreshToken` in the response
body and set no cookie. The app stores it in the platform keystore
(`expo-secure-store`) and sends it in the request body on refresh/logout. The web
cookie flow is unchanged.

## Architecture

```
src/
  app/              Expo Router routes only — thin re-exports of feature screens
  components/
    ui/             Design-system primitives (Button, Card, Input, SheetSelect, …)
    charts/         SVG charts: trend chart, radial gauge, mass-balance diagram
    layout/         ScreenHeader, PlantSwitcher, AppTabBar
  features/
    auth/           api.ts, authSlice.ts, screens, components
    dashboard/      api.ts, screens, components
    water-quality/  api.ts, screens, components
    plants/         api.ts, screens
    chemicals/      api.ts (chemical master + inventory), screens, components
    calculations/   api.ts, screens, components
    users/          api.ts, screens
    selection/      selectionSlice.ts — selected plant shared across tabs
  lib/              api base URL, session token store, formatters, errors, palette
  store/            Redux store and typed hooks
  theme/            Colour, typography and spacing tokens
tests/              Jest + React Native Testing Library suites
```

Layering follows the web client: routes delegate to feature screens; screens call
RTK Query endpoints; shared contracts and validation rules come from
`@ro-wise/shared` (the same Zod schemas the API enforces).

## Test

```bash
npm run typecheck
npm test
npx expo export --platform web   # proves the bundle compiles
```
