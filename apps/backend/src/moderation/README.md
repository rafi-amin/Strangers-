# Safety and moderation

## Report review

Users can report the other participant in a current conversation and attach a message or call reference. The API verifies that the reporter is a current participant, the target is the other participant, and each evidence reference belongs to that conversation. Reports store a reason category and a short description. The review API returns only a display name, country, account status, report text, and the referenced message excerpt or call timestamp. It does not return phone, email, birth date, biography, Firebase identifiers, or full profile records.

The `MODERATOR` role can read and review reports, read limited account summaries, suspend and restore users, review appeals, and view report analytics. The `ADMIN` role also can ban accounts, change rate settings, and read audit logs. `PermissionsGuard` applies these permissions on every route. The service also prevents moderators from changing administrator accounts.

## Account actions and appeals

Suspension can have an optional expiry of up to one year. An expired suspension becomes active on the user's next authenticated request. Bans do not expire. Restricting an account removes it from the matchmaking queue, ends active match and call records, and closes authenticated matchmaking, messaging, and voice sockets. Restricted accounts can still inspect their session, submit an appeal, or delete their account. An appeal references the durable audit record for the action and can be created only once per action.

Self-service account deletion removes Firebase identity and the application user in a database transaction. Reports, appeals, and audit entries retain their moderation history with user foreign keys set to null; historical evidence fields contain only conversation/message/call identifiers and are not expanded after the account is removed.

## Abuse controls

Redis fixed-window counters enforce message (8 / 10 seconds), voice request (5 / 60 seconds), report (5 / hour), and appeal (3 / day) limits. Admin settings can tune each action's limit and window (up to 100 actions and 86,400 seconds). These limits are per account ID, shared across application instances. The configured values are read from PostgreSQL, while counters remain ephemeral in Redis. The controls do not prove that separate accounts belong to different people, and a fixed window can allow a burst across a window boundary. Additional IP/device reputation controls require a privacy-reviewed identity and retention policy and are not inferred here.

## Audit and operations

Every report review, account status action, appeal decision, and rate setting update writes an audit row in the same database transaction where practical. Apply the migration in `prisma/migrations/20261231010000_safety_moderation` before deploying the new server. Assign `MODERATOR` and `ADMIN` roles through a trusted database/admin provisioning process; there is no client-side role elevation endpoint.

The admin dashboard is a Flutter Web route at `/admin`. Its presentation is responsive, but API permission checks are authoritative. A moderator may see an unavailable settings panel because those endpoints return 403; there is no private-data fallback in the client.
