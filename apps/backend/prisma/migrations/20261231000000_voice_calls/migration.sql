CREATE TYPE "VoiceCallStatus" AS ENUM ('RINGING', 'ACCEPTED', 'REJECTED', 'ENDED', 'EXPIRED');

CREATE TABLE "voice_calls" (
  "id" TEXT NOT NULL,
  "matchId" TEXT NOT NULL,
  "requesterId" TEXT NOT NULL,
  "receiverId" TEXT NOT NULL,
  "roomName" TEXT NOT NULL,
  "status" "VoiceCallStatus" NOT NULL DEFAULT 'RINGING',
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "acceptedAt" TIMESTAMP(3),
  "endedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "voice_calls_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "voice_calls_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "random_matches"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "voice_calls_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "voice_calls_receiverId_fkey" FOREIGN KEY ("receiverId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "voice_calls_distinct_users" CHECK ("requesterId" <> "receiverId")
);
CREATE UNIQUE INDEX "voice_calls_roomName_key" ON "voice_calls"("roomName");
CREATE INDEX "voice_calls_matchId_status_createdAt_idx" ON "voice_calls"("matchId", "status", "createdAt");
CREATE INDEX "voice_calls_status_expiresAt_idx" ON "voice_calls"("status", "expiresAt");
CREATE UNIQUE INDEX "voice_calls_one_active_per_match_key" ON "voice_calls"("matchId") WHERE "status" IN ('RINGING', 'ACCEPTED');

CREATE TABLE "voice_call_reports" (
  "id" TEXT NOT NULL,
  "callId" TEXT NOT NULL,
  "reporterId" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "voice_call_reports_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "voice_call_reports_callId_fkey" FOREIGN KEY ("callId") REFERENCES "voice_calls"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "voice_call_reports_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "voice_call_reports_reporterId_createdAt_idx" ON "voice_call_reports"("reporterId", "createdAt");
