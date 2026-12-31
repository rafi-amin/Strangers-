# Strangers+ Bangladesh public release review

**Review date:** 1 January 2027  
**Decision:** **Not ready for public release**  
**Scope:** Repository and available local build/test tooling. This review did not use production credentials, deploy infrastructure, submit to either store, or test physical devices.

## Verification performed

| Check | Result | Evidence / limitation |
|---|---|---|
| NestJS production TypeScript build | Pass | `apps/backend`: `npm run build` completed. |
| Backend automated tests | Pass | `npm test -- --runInBand`: 10 suites, 47 tests passed. These are mostly unit/service tests with mocks; this is not a production database or load test. |
| Prisma schema validation | Pass | `pnpm exec prisma validate` completed with a temporary local URL. No database was contacted. |
| Flutter static analysis | Pass with informational lints | `dart analyze` completed with no errors. It reported four info-level lint notices. |
| Flutter Web build | Pass | `flutter_tools.snapshot build web --no-wasm-dry-run` completed and wrote `apps/mobile/build/web`. This only proves a Web compile, not a tested admin workflow or hosted deployment. |
| Flutter widget tests | **Blocked** | Attempted the admin dashboard and chat widget tests. Windows Application Control blocked `flutter_tester.exe`; the tests did not execute. |
| Android release App Bundle | **Failed** | Attempted `build appbundle --release`. Flutter rejected Gradle 8.12.0 because this installed Flutter requires Gradle 9.3.1. No App Bundle was produced. |
| iOS build/signing | **Not run** | This Windows environment does not provide Xcode or Apple signing. |
| PostgreSQL migration application / e2e | **Not run** | Docker Engine was unavailable (`docker compose ps` could not connect); there is no local backend `.env`. |
| Redis reliability / load / physical-device tests | **Not run** | No deployed Redis, load harness, Android device, or iOS device was available. |

The missing Prisma `migration_lock.toml` was found during this review and added with the PostgreSQL provider. That does not establish that the migrations apply cleanly to an existing database.

## Release blockers and remaining issues

| ID | Priority | Area | Remaining issue and release action |
|---|---|---|---|
| R-01 | **P0** | Product | The signed-in landing page is still a placeholder: `AuthenticatedHome` says “Discover is coming soon.” There is no Flutter matchmaking/discovery queue or complete path into chat. Replace the placeholder with the released product flow and verify it end to end before store review. |
| R-02 | **P0** | Android | Android release build is blocked by Gradle 8.12.0 vs the installed Flutter SDK’s 9.3.1 minimum. Upgrade and align Gradle, Android Gradle Plugin, Kotlin, and Flutter migration flags, then build and install an AAB. |
| R-03 | **P0** | Android signing | `android/app/build.gradle.kts` signs release with the **debug** signing config. Configure a protected production upload key / Play App Signing, remove debug signing, and verify the uploaded artifact certificate. |
| R-04 | **P0** | Apple review / product | This is a random stranger matching and chat product. Apple’s current Guideline 1.2 explicitly says UGC experiences primarily used for “Chatroulette-style experiences, random or anonymous chat” do not belong on the App Store. Treat iOS distribution as a serious policy blocker: obtain a platform/product decision or redesign the core interaction before submission. [Apple App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) |
| R-05 | **P0** | Privacy / Bangladesh | No privacy policy exists in the repository or app. The app processes phone/email or Firebase identity, DOB, profile/interests, messages, reports, and microphone access, while production data regions and processors are unspecified. Map actual Firebase, hosting, database, Redis, and LiveKit data flows; set purposes, retention, rights, deletion, transfers, security, and contact details; obtain Bangladesh counsel review against the [Personal Data Protection Act 2026](https://bdlaws.minlaw.gov.bd/act-details-1692.html?lang=en). Publish the policy in-app and in store listings. |
| R-06 | **P0** | Terms / UGC | Terms of service and community guidelines are absent. Define prohibited content/behavior, moderation process, appeals, enforcement, retention, and support/contact information. Obtain clear acceptance before users enter UGC/chat. |
| R-07 | **P0** | Age assurance | The current gate uses a user-entered birth date and checkbox. The `AgeVerification` model has no implemented verification flow. This is self-declaration, not robust age assurance; define and implement the Bangladesh launch assurance standard, abuse handling, and how uncertain or underage accounts are excluded. |
| R-08 | **P0** | UGC safety | There is no objectionable-content filter and no operational moderation service level/on-call process. The app has report/block controls, but chat reporting is conversation-level and does not let a user select/report a specific message from the UI. Add adequate text/content moderation, report-content UX, reviewer coverage, escalation, and response targets. Apple Guideline 1.2 requires filtering, reporting with timely response, blocking, and published contact information. Google Play requires in-app UGC reporting and blocking and appropriate action. [Apple](https://developer.apple.com/app-store/review/guidelines/) · [Google Play UGC policy](https://support.google.com/googleplay/android-developer/answer/18977446) |
| R-09 | **P0** | Store deletion | In-app deletion exists in the current placeholder home, but there is no public web deletion-request page. Google Play requires both an in-app deletion path and a web resource, plus accurate Data Safety answers. Add and test the public flow, retention exceptions, and reauthentication recovery. [Google Play account deletion](https://support.google.com/googleplay/android-developer/answer/13327111) |
| R-10 | **P0** | Legal / consent | There is no in-app privacy notice or consent record. Onboarding only asks for age confirmation. Add the appropriate notice/consent flow before relevant personal-data processing and microphone access, and record policy version/time. Do not submit Data Safety/App Privacy answers until they match deployed data flows. |
| R-11 | **P1** | iOS | iOS has not been built or signed. The iOS bundle identifier (`com.strangersplus.strangersPlus`) differs from Android (`com.strangersplus.strangers_plus`); choose and register a stable production identifier, set the Apple team/capabilities, configure Firebase/Google/Apple credentials and APNs, then build and test on physical iPhones. |
| R-12 | **P1** | Notifications | There is no Firebase Messaging dependency or push-token, APNs, notification-permission, foreground/background routing, or server delivery implementation. iOS has a `remote-notification` background mode without an implemented push system. Implement push or remove unused declarations and explicitly scope launch behavior to foreground-only. |
| R-13 | **P1** | Crash handling | There is no Crashlytics/Sentry integration or global Flutter/framework/platform error capture. Add privacy-reviewed crash reporting, release-symbol upload, alert ownership, and a verified test crash in non-production. |
| R-14 | **P1** | Production configuration | Backend configuration permits incomplete Firebase and LiveKit credentials and defaults CORS to `http://localhost:5173`. Production must fail fast on missing required secrets/config, use an exact production origin allowlist and HTTPS, and have secret rotation procedures. No production deployment configuration is present. |
| R-15 | **P1** | Monitoring/logging | Current backend logging is largely startup logging. Periodic matchmaking, invitation, and message-retention job failures are swallowed with `.catch(() => undefined)`. Add structured/redacted request and job logs, metrics, traces, alerts, dashboards, incident ownership, and remove silent failure handling. |
| R-16 | **P1** | API security | No global HTTP rate limiting, security-header middleware, or production edge/WAF configuration is present. Redis action counters cover message, voice request, report, and appeal actions, but not general API abuse/auth flows. Define and test limits at API and edge layers. |
| R-17 | **P1** | Realtime security | WebSocket connections authenticate at connect and account restrictions disconnect sockets, but long-lived sockets do not visibly revalidate Firebase token expiry/revocation. Add bounded session revalidation/token refresh and test revoked/expired sessions. |
| R-18 | **P1** | Database | Migration files and schema validate, but no migration was applied or tested against a real PostgreSQL database. Run migrations on a clean database and a production-like prior schema; verify indexes, enum changes, rollback/forward recovery, backup/restore, and deletion/report-retention behavior before release. |
| R-19 | **P1** | Redis / concurrency | Matchmaking has a Redis lease and database participant uniqueness, but no real multi-instance/Redis-failure or load tests were run. The documented 10-second lock lease can expire during a slow DB operation. Validate under contention and latency, define Redis HA/persistence/recovery and Pub/Sub behavior, and alert on queue/lock failures. |
| R-20 | **P1** | Load testing | No load-test scripts or measured capacity/SLOs exist. Test API, sockets, matchmaking contention, Redis Pub/Sub, database pool saturation, reconnect storms, and rate controls at expected Bangladesh launch traffic. |
| R-21 | **P1** | Tests | Flutter widget tests exist but were blocked by Windows Application Control. No executed Android/iOS integration tests or physical-device network/permission/reconnect tests are available. Run in an approved CI runner and device matrix; add backend database-backed e2e and multi-instance tests. |
| R-22 | **P1** | Store assets | Android launcher icon is the default Flutter logo; splash assets are template assets. Replace with approved Strangers+ brand assets and verify adaptive Android icons and iOS app icons on-device. |
| R-23 | **P1** | Store listing | No store screenshots, feature graphics, app preview, store descriptions, reviewer notes, age/content rating answers, or Data Safety/App Privacy forms are present. Capture truthful screenshots from a working release build and complete console metadata. |
| R-24 | **P1** | Play target API | The Gradle file delegates target SDK to Flutter; installed Flutter currently defaults to API 36, matching Google Play’s current requirement for new apps from 31 August 2026. The failed Android build means no artifact was inspected. Verify the final uploaded AAB targets API 36+. [Google Play target API policy](https://support.google.com/googleplay/android-developer/answer/11926878) |
| R-25 | **P2** | Bangladesh localization | Onboarding offers Bangla and English, but the product UI is mostly hard-coded English and there is no localization framework/content review. Complete Bangla translations, formatting/accessibility review, and test on small Android devices before claiming Bangla support. |
| R-26 | **P2** | Privacy controls | There is no user-facing privacy/settings area or block-list management screen. The backend exposes block listing/unblock, but the app does not surface them. Account deletion is currently tucked into the placeholder landing screen and has no visible reauthentication recovery flow. Add settings and test unblock, visibility, and deletion paths. |
| R-27 | **P2** | Branding/identity | Store-facing identifiers and display names are still template-like (`strangers_plus`, mismatched application IDs). Choose a final legal publisher name, app display name, package/bundle IDs, support domain/email, and reserve them in both consoles. |
| R-28 | **P2** | Policy operations | The moderation dashboard/queue exists in source, but no production moderator accounts, role provisioning/audit procedure, coverage schedule, escalation policy, or abuse-response playbook is documented. Establish these before opening public UGC. |
| R-29 | **P2** | Retention | Message cleanup is implemented for 90 days. Report, appeal, and audit retention/deletion periods and legal holds are not defined in a published policy or operational job. Define and implement retention consistently with legal review. |
| R-30 | **P2** | Project documentation | The root and app READMEs still describe the repository as an initial foundation and say business features are not implemented. Update setup, architecture, operational, and test instructions so maintainers and store reviewers do not rely on obsolete documentation. |

## Final release checklist

### Flutter and platform release

- [ ] Replace the signed-in placeholder with complete discovery/matchmaking, chat, voice, profile, and settings flows.
- [ ] Upgrade the Android Gradle/AGP/Kotlin stack and produce an installable release AAB.
- [ ] Replace debug signing with the production Play signing arrangement; store keys outside source control.
- [ ] Standardize Android/iOS identifiers, versioning, display name, and Firebase OAuth/app registrations.
- [ ] Build/sign iOS on macOS with the correct Apple team, Sign in with Apple, Google sign-in, APNs, and microphone capabilities.
- [ ] Decide and implement push notifications, or remove unused background notification declarations.
- [ ] Add crash reporting and verify release symbolication/alerts.
- [ ] Test auth, onboarding, navigation, chat, voice permissions, reconnect, account deletion, and responsive layouts on physical Android/iOS devices and supported OS versions.
- [ ] Complete and pass Flutter widget/integration tests in CI; retain logs and artifacts.
- [ ] Replace template icons/splash assets, then capture approved store screenshots from the final build.

### Backend and operations

- [ ] Configure production Firebase, LiveKit, database, Redis, CORS, domain, TLS, secrets, and secret rotation; fail startup for missing required production configuration.
- [ ] Apply all migrations to a clean and production-like database; verify backup, restore, and recovery procedures.
- [ ] Establish production PostgreSQL/Redis HA, persistence, access controls, network policy, and tested failover.
- [ ] Add request/session rate limits, structured privacy-safe logs, metrics/traces, alerts, incident ownership, and actionable job failure reporting.
- [ ] Stress test concurrent matchmaking, lock expiry, multiple backend instances, reconnects, Redis outages, report spam, and message/voice limits.
- [ ] Revalidate WebSocket sessions and test token expiry/revocation behavior.
- [ ] Run database-backed backend e2e/security tests and archive results.

### Safety, privacy, and Bangladesh launch

- [ ] Select and implement a defensible adult age-assurance process; test underage/restricted users cannot enter matchmaking, chat, or voice.
- [ ] Complete the Bangladesh data-flow map and legal review against the Personal Data Protection Act 2026; document processors, data regions/transfers, purposes, rights, retention, and contact route.
- [ ] Publish privacy policy, terms, community guidelines, support contact, and an external account/data-deletion page; link them in-app and in both store listings.
- [ ] Add pre-UGC acceptance/consent records and clear notices for profile data, messages, microphone use, and vendors.
- [ ] Add content-level reporting, filtering/moderation, appeal and escalation procedures, reviewer coverage, and a response SLA.
- [ ] Decide whether the random-stranger experience is compatible with Apple Guideline 1.2 before spending on iOS submission.
- [ ] Add a block-list/privacy settings UI and verify deleted-account and moderation-data retention behavior.

### Store submission

- [ ] Complete Google Play developer identity, app setup, target API 36 verification, App Bundle upload, testing tracks, Data Safety, content rating, account deletion URL, and reviewer instructions/demo account.
- [ ] Complete Apple Developer/App Store Connect identity, app privacy, age rating, privacy/support URLs, review notes/demo account, and signed archive validation.
- [ ] Review all screenshots, descriptions, age claims, and feature claims against the actual working product.
- [ ] Submit only after all P0 and P1 issues above are closed and the release evidence is recorded.

## Source review notes

- Flutter currently has sign-in and onboarding code, a chat screen, a LiveKit call screen, and an admin dashboard. Their presence does not establish complete production behavior; the default signed-in screen remains a placeholder.
- Firebase credentials are provided by build-time defines and the app source contains no Firebase private service-account credential. Production platform registration, allowed domains, OAuth clients, phone/SMS quotas, APNs, and Firebase project policy were not verifiable from this workspace.
- The backend has Firebase ID-token guards, adult-profile checks, database-backed match participation, message authorization, shared moderation permissions, and Redis action counters. Deployment-level TLS, secrets, access control, service availability, and abuse operations were not verified.
- Docker Compose is development infrastructure with local default credentials and published database/Redis ports. It is not a production deployment blueprint.
- Android and iOS build outputs have not been device-installed or store-validated. The only successful mobile build verified during this review was Flutter Web.
