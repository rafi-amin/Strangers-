
# Strangers+

## Product
Build a safe stranger discovery and communication application.
Launch in Bangladesh first, then expand internationally.
Audience: adults aged 18 and above.
Features: text chat, voice calls, matchmaking, profiles,
interests, friends, reporting and blocking.

## Mobile
- Flutter and Dart
- Riverpod
- GoRouter
- Feature first Clean Architecture
- Android and iOS

## Backend
- NestJS and TypeScript
- PostgreSQL
- Prisma ORM
- Redis
- Socket.IO
- Firebase Authentication
- Firebase Cloud Messaging

## Architecture
Use a modular monolith initially.
Keep modules independent and maintain clear boundaries.
Do not introduce microservices without approval.

## Security
- Verify Firebase ID tokens on the backend.
- Derive user identity from authenticated sessions.
- Never trust client supplied user IDs.
- Enforce age eligibility and privacy checks.
- Implement blocking, reporting and moderation.
- Protect all chat and voice operations with membership checks.
- Never expose private email addresses or phone numbers.

## Development rules
- Inspect existing files before changing them.
- Do not overwrite existing work without approval.
- Do not install dependencies without explaining why.
- Implement one feature at a time.
- Write tests for important business logic.
- Run analysis and tests after changes.
- Explain errors and their fixes.
- Never commit secrets or .env files.
- Do not generate the entire application at once.
