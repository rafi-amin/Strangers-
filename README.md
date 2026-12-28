# Strangers+

Production-oriented monorepo foundation for the Strangers+ social discovery application.

## Applications

- `apps/mobile`: Flutter for Android and iOS. Uses Riverpod, GoRouter, Firebase Auth configuration, Socket.IO client dependencies, LiveKit client dependencies, and feature-first Clean Architecture directories.
- `apps/backend`: NestJS with modular configuration, Prisma/PostgreSQL, Redis, Firebase Admin, Socket.IO server dependencies, LiveKit server dependencies, and health checks.
- `apps/admin`: React and Vite TypeScript foundation for an administration interface.

Business features, domain models, authentication flows, matchmaking behavior, and realtime business handlers are intentionally not implemented.

## Prerequisites

- Node.js 22+
- pnpm 10+
- Docker Desktop or Docker Engine with Compose
- Flutter stable SDK with Android and iOS tooling
- PostgreSQL and Redis are provided by Docker Compose

## Initial setup

1. Copy the environment template:

   ```powershell
   Copy-Item .env.example .env
   Copy-Item apps/backend/.env.example apps/backend/.env
   ```

2. Start PostgreSQL and Redis:

   ```powershell
   pnpm docker:up
   ```

3. Install JavaScript dependencies:

   ```powershell
   pnpm install
   ```

4. Generate the Prisma client:

   ```powershell
   pnpm --dir apps/backend prisma:generate
   ```

5. Start the backend:

   ```powershell
   pnpm dev:backend
   ```

6. Start the admin application:

   ```powershell
   pnpm --dir apps/admin dev
   ```

7. Start the mobile application:

   ```powershell
   flutter run --dart-define=API_BASE_URL=http://10.0.2.2:3000/api --project-directory apps/mobile
   ```

   On iOS use `http://localhost:3000/api` for the API base URL.

## Environment

The backend validates required variables at startup. Copy `.env.example` and provide the values for the environment you are running.

Firebase Admin credentials are optional in the environment schema but must be complete together when server authentication is enabled. LiveKit credentials are likewise required together for server-side room operations.

Mobile Firebase configuration is supplied with `--dart-define`:

- `FIREBASE_API_KEY`
- `FIREBASE_APP_ID`
- `FIREBASE_MESSAGING_SENDER_ID`
- `FIREBASE_PROJECT_ID`
- `FIREBASE_AUTH_DOMAIN`
- `API_BASE_URL`
- `SOCKET_URL`
- `LIVEKIT_URL`

## Health endpoints

- `GET /api/health/live`: process liveness
- `GET /api/health/ready`: PostgreSQL and Redis readiness

## Quality commands

```powershell
pnpm build
pnpm lint
pnpm format
pnpm test
flutter analyze --project-directory apps/mobile
flutter test --project-directory apps/mobile
```

Stop infrastructure with:

```powershell
pnpm docker:down
```
