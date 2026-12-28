# Strangers+ Backend

Authentication and database foundation for the Strangers+ social app.

## Stack

- [NestJS](https://nestjs.com/) — Node.js framework
- [PostgreSQL](https://www.postgresql.org/) — relational database
- [Prisma](https://www.prisma.io/) — ORM
- [Firebase Admin SDK](https://firebase.google.com/docs/admin/setup) — ID token verification
- [Joi](https://joi.dev/) — DTO validation
- [Jest](https://jestjs.io/) — testing

## Prerequisites

- Node.js (v20+)
- pnpm
- PostgreSQL (see `docker:up` below)
- Firebase project with service account credentials

## Setup

### 1. Install dependencies

From the repository root:

```bash
pnpm install
```

### 2. Environment variables

Create `apps/backend/.env` (copy from `.env.example`):

```env
NODE_ENV=development
PORT=3000

POSTGRES_DB=strangers_plus
POSTGRES_USER=strangers
POSTGRES_PASSWORD=strangers
POSTGRES_PORT=5432
DATABASE_URL=postgresql://strangers:strangers@localhost:5432/strangers_plus?schema=public

REDIS_HOST=127.0.0.1
REDIS_PORT=6379

FIREBASE_PROJECT_ID=<your-firebase-project-id>
FIREBASE_CLIENT_EMAIL=<firebase-service-account-email>
FIREBASE_PRIVATE_KEY=<firebase-service-account-private-key>

LIVEKIT_URL=
LIVEKIT_API_KEY=
LIVEKIT_API_SECRET=

CORS_ORIGIN=http://localhost:5173
```

| Variable | Required | Description |
|---|---|---|
| `NODE_ENV` | No | `development`, `test`, or `production` (default: `development`) |
| `PORT` | No | HTTP server port (default: `3000`) |
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `REDIS_HOST` | No | Redis host (default: `127.0.0.1`) |
| `REDIS_PORT` | No | Redis port (default: `6379`) |
| `FIREBASE_PROJECT_ID` | Yes | Firebase project ID |
| `FIREBASE_CLIENT_EMAIL` | Yes | Firebase service account client email |
| `FIREBASE_PRIVATE_KEY` | Yes | Firebase service account private key (with literal `\n` escapes) |
| `LIVEKIT_URL` | No | LiveKit server URL |
| `LIVEKIT_API_KEY` | No | LiveKit API key |
| `LIVEKIT_API_SECRET` | No | LiveKit API secret |
| `CORS_ORIGIN` | No | Allowed CORS origin (default: `http://localhost:5173`) |

The Firebase private key should be the full private key from your service account JSON, with newlines escaped as `\n`.

### 3. Start PostgreSQL and Redis

From the repository root:

```bash
pnpm docker:up
```

This starts PostgreSQL and Redis via Docker Compose. Stop them with:

```bash
pnpm docker:down
```

### 4. Generate Prisma client and run migrations

From the `apps/backend` directory:

```bash
# Generate the Prisma client
pnpm prisma:generate

# Create and apply the initial migration
pnpm prisma:migrate
```

The initial migration (`prisma/migrations/20251225000000_init/migration.sql`) creates:

- `users` — id, firebaseUid (unique), email (unique), role (USER|ADMIN), timestamps
- `profiles` — id, userId (unique), displayName, bio, birthdate, gender, phoneNumber, avatarUrl, timestamps
- `age_verifications` — id, userId (unique), status, verifiedAt, documentUrl, rejectionReason, timestamps
- `interests` — id, name (unique), timestamps
- `user_interests` — userId + interestId (composite PK), FKs to users and interests
- `match_preferences` — id, userId (unique), minAge, maxAge, preferredGender, distance, timestamps

### 5. Run the backend

```bash
# Development (watch mode)
pnpm start:dev

# Production build
pnpm build
pnpm start:prod
```

The API is available at `http://localhost:3000`.

## Authentication

All authenticated endpoints expect a Firebase ID token in the `Authorization` header:

```
Authorization: Bearer <FIREBASE_ID_TOKEN>
```

The `FirebaseAuthGuard` verifies the token via the Firebase Admin SDK and attaches the decoded user identity to `request.user`. Client-supplied user IDs are never trusted — identity is always derived from the verified token.

### Register

`POST /auth/register` — body: `{ "firebaseIdToken": "..." }`

Creates a new `User` record from the verified Firebase token. Returns the user id, email, firebaseUid, and role. Private data (email is stored but not exposed publicly) is not leaked in public responses.

### Current user

`GET /auth/me` — requires authentication. Returns the authenticated user's profile (id, email, role). Sensitive fields are not included.

## Users (Profiles)

- `POST /users/profile` (auth) — create a profile (displayName, bio, birthdate, gender)
- `GET /users/profile` (auth) — retrieve the current user's profile
- `PATCH /users/profile` (auth) — update the current user's profile

**Security:** `phoneNumber` and `email` are never exposed in public profile responses. Only the authenticated user's own profile can be retrieved or updated.

## Interests

- `GET /interests` — list all public interests
- `POST /interests` (auth, admin) — create a new interest (name)
- `POST /interests/me` (auth) — set the current user's interests (replaces existing)
- `GET /interests/me` (auth) — get the current user's interests

## Match Preferences

- `POST /match-preferences` (auth) — create or update match preferences (minAge, maxAge, preferredGender, distance)
- `GET /match-preferences` (auth) — get the current user's match preferences

## Role-Based Authorization

- `Roles` decorator — restrict an endpoint to specific roles, e.g. `@Roles('ADMIN')`
- `FirebaseAuthGuard` — verifies Firebase ID tokens and populates `request.user`
- `RolesGuard` — enforces role-based access control on top of authentication

## Testing

### Unit tests

Run all unit tests (mocked Prisma, no database required):

```bash
pnpm test
```

### End-to-end tests

E2E tests require a running PostgreSQL instance. Start Docker, run migrations, then:

```bash
pnpm test:e2e
```

## Project Structure

```
src/
  app/
    app.module.ts            # Root module, wires everything together
  auth/
    auth.module.ts           # Auth module
    auth.controller.ts       # /auth/register, /auth/me
    auth.service.ts          # Registration + profile lookup
    guards/
      firebase-auth.guard.ts # Firebase ID token verification guard
      roles.guard.ts         # Role-based authorization guard
    dto/
      register.schema.ts     # Joi schema for registration
  users/
    users.module.ts
    users.controller.ts      # /users/profile (create, get, update)
    users.service.ts         # Profile CRUD, phoneNumber hidden in responses
  interests/
    interests.module.ts
    interests.controller.ts  # /interests (list, create, my interests)
    interests.service.ts     # Interest + user-interest management
  match-preferences/
    match-preferences.module.ts
    match-preferences.controller.ts
    match-preferences.service.ts
  infrastructure/
    prisma/
      prisma.service.ts      # Prisma client wrapper
    redis/
      redis.service.ts       # Redis client wrapper
    firebase/
      firebase.service.ts    # Firebase Admin SDK wrapper
      firebase.module.ts
prisma/
  schema.prisma              # Prisma data model
  migrations/
    20251225000000_init/
      migration.sql          # Initial database migration
test/
  auth.e2e-spec.ts           # Authentication integration tests
```

## Security Notes

- User identity is always derived from the verified Firebase ID token — never trust client-supplied user IDs.
- `phoneNumber` and `email` are excluded from all public profile responses.
- All incoming request bodies are validated with Joi schemas.
- Admin-only endpoints require the `ADMIN` role on the authenticated user.
