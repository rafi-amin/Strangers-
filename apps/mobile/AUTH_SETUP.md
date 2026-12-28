# Authentication setup

The client uses Firebase Authentication for phone, Google, and Apple sign-in. Firebase Auth owns its persisted session; the app never writes Firebase ID tokens or provider credentials to app storage. NestJS requests obtain a fresh Firebase ID token and send it in `Authorization: Bearer ...` over HTTPS.

## Firebase values

Pass the Firebase client options at build time. These are public app configuration, not Admin credentials:

    --dart-define=FIREBASE_API_KEY=...
    --dart-define=FIREBASE_APP_ID=...
    --dart-define=FIREBASE_MESSAGING_SENDER_ID=...
    --dart-define=FIREBASE_PROJECT_ID=...
    --dart-define=FIREBASE_AUTH_DOMAIN=...
    --dart-define=API_BASE_URL=https://api.example.com

Keep `FIREBASE_PRIVATE_KEY` and the Firebase Admin service account only in the NestJS server environment.

## Android

- Enable Phone and Google in Firebase Authentication.
- Register `com.strangersplus.strangers_plus` in Firebase and add the SHA-1 and SHA-256 fingerprints for debug and release signing certificates.
- For Google sign-in, set the web OAuth client ID as `GOOGLE_SERVER_CLIENT_ID` with `--dart-define`.
- Phone sign-in requires a real device or Firebase test phone numbers; configure Play Integrity and SHA fingerprints. Firebase may fall back to reCAPTCHA.

## iOS

- Enable Phone, Google, and Apple in Firebase Authentication.
- Enable the **Sign in with Apple** capability for the Runner App ID in Apple Developer and add the capability to the Xcode Runner target.
- Configure Google’s iOS client ID and reversed client ID URL scheme in Runner `Info.plist`.
- Configure an APNs authentication key in Firebase and enable Push Notifications plus Background Modes > Remote notifications for silent phone-auth verification. Firebase phone auth can fall back to reCAPTCHA on simulators or when silent verification is unavailable.
- Use a physical device to validate both silent APNs verification and the reCAPTCHA fallback.

## Server requirements

Set `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, and `FIREBASE_PRIVATE_KEY` only in the backend environment. Apply the new Prisma migration before launching the app. Seed the `interests` table so onboarding can select at least one interest. Account deletion requires a recent sign-in; if the server responds that reauthentication is required, sign out and sign in again before retrying.

Age eligibility is calculated from the birth date on the server. The mobile check improves the flow, but server-side profile validation is authoritative. Adult-only endpoints should use `AdultEligibilityGuard` after `FirebaseAuthGuard`.
