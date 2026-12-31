# One-to-one voice calls

Voice calls use the current active random match as their conversation. `POST /api/voice-calls/matches/:matchId/request` creates a 30-second invitation; only the other match participant can accept or reject it. Call state is stored in PostgreSQL, a Redis per-match lock serializes transitions, and a partial unique database index allows only one ringing or accepted call per match. Incoming, accepted, rejected, expired, and ended events are relayed by Redis Pub/Sub through the authenticated `/voice` Socket.IO namespace. Reconnecting sockets receive pending invitations again.

The server checks Firebase identity, adult/onboarding eligibility at socket setup, and active match membership on every call API action. It returns LiveKit credentials only after mutual call acceptance and rechecks both membership and call status for every credential request. Tokens expire after 90 seconds, use a random room name, identify the participant by backend user ID, and allow publishing microphone audio only. The server API key and secret never leave NestJS. LiveKit recording/egress is not requested or enabled by this feature.

Calls can be reported or blocked from the call UI. Blocking closes the current match and call, stores a durable block, deletes the LiveKit room, and signals both clients to disconnect. Ending/leaving a match also ends active voice-call rows. Call invitations expire after 30 seconds. A retry after network loss obtains a fresh token only while the call remains accepted and the conversation remains active.

Configure `LIVEKIT_URL` as a `wss://` URL in production, along with server-only `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET`. Development may use `ws://`. The mobile app receives the URL and a short-lived token from the authenticated backend.

## Device validation

The Flutter widget tests cover outgoing calls, accepting a call, and microphone denial recovery. For physical Android/iOS validation, run the app on devices with microphone permission enabled and denied, test speaker routing, background/foreground transitions, Wi-Fi-to-cellular changes, a dropped network, and ending/blocking from either side. This workspace currently has no attached Android or iOS device toolchain, so physical-device checks have not been run here.
