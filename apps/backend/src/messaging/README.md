# Real-time messaging

Messages belong to an active random match. The match ID is the conversation ID. Every HTTP request and Socket.IO event checks that the authenticated user still has a participant row for that match and that the match remains `ACTIVE`. Leaving ends the match and removes participant rows, which immediately revokes history and send access for both people.

## Delivery and recovery

- Socket namespace: `/messaging`. Firebase ID token is required in `auth.token` at connection. Socket handlers also validate payload shape and membership.
- HTTP history/send endpoints use the existing Firebase bearer guard and adult eligibility guard. History is newest-first at the database, returned in chronological order in pages of 30; pass `before=<messageId>` to page older.
- HTTP send persists before publishing `message:new` through Redis Pub/Sub. A client supplied `clientMessageId` is unique per match and sender; retries return the original row. The client should retain this ID while retrying.
- Recipient clients send `message:delivered` after receiving messages. `message:read` updates unread rows and emits the IDs to the sender. Delivery and read timestamps are persisted in PostgreSQL.
- Socket.IO reconnects automatically. On reconnect, the server verifies the Firebase token again, restores user and active conversation rooms, and emits `session:ready`. The Flutter client then loads HTTP history, which covers missed Pub/Sub events.
- Typing is ephemeral and sent only to the other match participant.

## Limits, reports, and retention

- Message body length is 1 to 2,000 characters after trimming. The server rate-limits each sender to 8 newly persisted messages per 10 seconds in Redis. Idempotent retries do not consume the quota.
- Messages expire 90 days after creation. A backend cleanup task deletes expired rows hourly; deployments should keep this worker running and monitor Redis/PostgreSQL availability. Expired rows are also unavailable after cleanup. There is no per-message edit or user-side delete operation.
- Reports store the reporter, match, optional message ID, reason, and timestamp. Report records are retained for moderation; they do not store a duplicate of the reported message body. Message deletion does not delete reports.
- Blocking creates a durable user block and closes the conversation. Redis Pub/Sub is at-most-once, so a missed live event is recovered by history and the active membership check.
- This is transport encryption via HTTPS/WSS plus Firebase authentication; message bodies are stored as readable PostgreSQL text and are not end-to-end encrypted. Configure TLS at the public ingress and protect database backups accordingly.

## Events

Client events: `conversation:join`, `message:send`, `message:delivered`, `message:read`, `conversation:typing`, `conversation:leave`, `conversation:block`, `conversation:report`. Server events: `session:ready`, `message:new`, `message:status`, `message:read`, `conversation:typing`, `conversation:left`, and `auth:error`. HTTP endpoints under `/api/conversations/:matchId` provide history, send, delivered/read, leave, block, and report actions.
