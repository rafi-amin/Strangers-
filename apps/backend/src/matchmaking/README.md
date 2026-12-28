# Random matchmaking

## Flow

1. An authenticated, adult eligible account with a completed profile and match preferences joins the Redis sorted set `random-match:queue`. The score is the enqueue time. `ZADD NX` makes repeated joins idempotent.
2. The API takes the Redis lock `lock:random-match:queue` before changing queue or match state. It drops entries older than 120 seconds, then checks queued candidates in enqueue order. Candidates with more shared interests are tried first.
3. Compatibility is reciprocal: both users must have the same language, each must satisfy the other's age and gender preferences, country preferences must agree, voice-only preferences require both users to have voice available, and there must be at least one shared interest. A block in either direction excludes the pair. A candidate must have a live presence key.
4. A successful candidate pair is written as a durable `random_matches` row plus two `random_match_participants` rows in one PostgreSQL transaction. Each user receives their own invitation payload. Both people must accept within 30 seconds before the match becomes `ACTIVE`.
5. Accept, decline, expiration, completion, and block operations use the same lock. Finishing a match or expiring/declining an invitation removes both participant rows, freeing the users for another match. `GET /api/matchmaking/current` and the Socket.IO `session:ready` event restore the current invitation or match after reconnect.

## Invariants and operations

- `random_match_participants.userId` is the primary key. PostgreSQL therefore rejects any transaction that tries to give one user a second invited or active match. Redis locking reduces conflicts and keeps queue transitions ordered; the database key is the final invariant.
- Redis stores only temporary queue membership and presence. Match state and block relationships are durable in PostgreSQL. A Redis failure makes queue operations fail and retry; it does not erase existing match records.
- Queue timeout is 120 seconds. Presence expires after 45 seconds and is refreshed by socket heartbeats. A disconnect keeps a 15-second grace presence for brief reconnections. Invitations expire after 30 seconds; a worker timer checks expirations every 5 seconds, and API reads/accepts also check them.
- Redis Pub/Sub relays match events across backend instances. Clients should reconnect with a Firebase ID token and request the current match after receiving `session:ready`.
- The queue lock has a 10-second lease. If a database operation outlives the lease, a second worker can enter; transaction uniqueness still prevents double assignment. The losing request receives a retryable error or rechecks its state.

## Limitations

- Language matching is exact, and at least one shared interest is required. This can reduce the pool for uncommon preferences.
- Country preference is a hard country-code match. The existing profile has no reliable geographic coordinates, so the stored distance preference is not used and this system does not promise geographic radius matching.
- Presence is a short TTL approximation. A crashed device may remain eligible briefly, and a user with multiple sockets can have presence shortened when one socket disconnects. The invitation timeout and mutual acceptance limit the impact.
- Queue state is intentionally ephemeral. Restarting Redis loses queued users, who need to rejoin. Durable invitations and active match rows remain in PostgreSQL.
- Redis Pub/Sub is at-most-once. A disconnected client can miss an event; the current-match endpoint is the recovery path. For durable event delivery, add an outbox or a stream-based transport.
- Preference fields `voiceAvailable` and `voiceOnly` express user-declared availability/requirements; they do not provision a voice room. Voice transport setup remains a separate subsystem.

## HTTP and Socket.IO surface

HTTP routes are under `/api/matchmaking`: `POST queue`, `DELETE queue`, `GET current`, `POST matches/:matchId/accept`, `POST matches/:matchId/decline`, `POST matches/:matchId/finish`, and `POST blocks/:userId`. The `/matchmaking` Socket.IO namespace supports `queue:join`, `queue:cancel`, `match:accept`, `match:decline`, and `presence:ping`. The socket handshake requires a Firebase ID token in `auth.token`.

All entry points enforce server-side authentication and adult eligibility. Chat must independently verify an `ACTIVE` match participant row and adult eligibility before opening a room; a client-side onboarding flag is not an authorization check.
