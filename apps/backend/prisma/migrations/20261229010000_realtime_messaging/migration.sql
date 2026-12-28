CREATE TABLE "messages" (
  "id" TEXT NOT NULL,
  "matchId" TEXT NOT NULL,
  "senderId" TEXT NOT NULL,
  "recipientId" TEXT NOT NULL,
  "clientMessageId" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "deliveredAt" TIMESTAMP(3),
  "readAt" TIMESTAMP(3),
  "expiresAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "messages_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "messages_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "random_matches"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "messages_senderId_fkey" FOREIGN KEY ("senderId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "messages_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "messages_matchId_senderId_clientMessageId_key" ON "messages"("matchId", "senderId", "clientMessageId");
CREATE INDEX "messages_matchId_createdAt_id_idx" ON "messages"("matchId", "createdAt", "id");
CREATE INDEX "messages_expiresAt_idx" ON "messages"("expiresAt");

CREATE TABLE "message_reports" (
  "id" TEXT NOT NULL,
  "matchId" TEXT NOT NULL,
  "reporterId" TEXT NOT NULL,
  "messageId" TEXT,
  "reason" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "message_reports_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "message_reports_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "message_reports_reporterId_createdAt_idx" ON "message_reports"("reporterId", "createdAt");
