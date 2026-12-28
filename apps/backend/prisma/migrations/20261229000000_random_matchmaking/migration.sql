CREATE TYPE "RandomMatchStatus" AS ENUM ('INVITED', 'ACTIVE', 'EXPIRED', 'CANCELLED', 'DECLINED', 'COMPLETED');

ALTER TABLE "match_preferences"
  ADD COLUMN "preferredCountry" TEXT,
  ADD COLUMN "voiceAvailable" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "voiceOnly" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "random_matches" (
  "id" TEXT NOT NULL,
  "userOneId" TEXT NOT NULL,
  "userTwoId" TEXT NOT NULL,
  "status" "RandomMatchStatus" NOT NULL DEFAULT 'INVITED',
  "userOneAcceptedAt" TIMESTAMP(3),
  "userTwoAcceptedAt" TIMESTAMP(3),
  "invitationExpiresAt" TIMESTAMP(3) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "random_matches_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "random_matches_userOneId_fkey" FOREIGN KEY ("userOneId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "random_matches_userTwoId_fkey" FOREIGN KEY ("userTwoId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "random_matches_distinct_users" CHECK ("userOneId" <> "userTwoId")
);
CREATE INDEX "random_matches_status_invitationExpiresAt_idx" ON "random_matches"("status", "invitationExpiresAt");
CREATE INDEX "random_matches_userOneId_createdAt_idx" ON "random_matches"("userOneId", "createdAt");
CREATE INDEX "random_matches_userTwoId_createdAt_idx" ON "random_matches"("userTwoId", "createdAt");

CREATE TABLE "random_match_participants" (
  "userId" TEXT NOT NULL,
  "matchId" TEXT NOT NULL,
  CONSTRAINT "random_match_participants_pkey" PRIMARY KEY ("userId"),
  CONSTRAINT "random_match_participants_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "random_match_participants_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "random_matches"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "random_match_participants_matchId_idx" ON "random_match_participants"("matchId");

CREATE TABLE "user_blocks" (
  "blockerId" TEXT NOT NULL,
  "blockedId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "user_blocks_pkey" PRIMARY KEY ("blockerId", "blockedId"),
  CONSTRAINT "user_blocks_distinct_users" CHECK ("blockerId" <> "blockedId"),
  CONSTRAINT "user_blocks_blockerId_fkey" FOREIGN KEY ("blockerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "user_blocks_blockedId_fkey" FOREIGN KEY ("blockedId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "user_blocks_blockedId_idx" ON "user_blocks"("blockedId");
