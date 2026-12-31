ALTER TYPE "Role" ADD VALUE 'MODERATOR';
CREATE TYPE "AccountStatus" AS ENUM ('ACTIVE', 'SUSPENDED', 'BANNED');
CREATE TYPE "SafetyReportReason" AS ENUM ('SPAM', 'HARASSMENT', 'THREATS', 'SEXUAL_CONTENT', 'SCAM', 'UNDERAGE', 'OTHER');
CREATE TYPE "SafetyReportStatus" AS ENUM ('OPEN', 'UNDER_REVIEW', 'RESOLVED', 'DISMISSED');
CREATE TYPE "AppealStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED');

ALTER TABLE "users"
  ADD COLUMN "accountStatus" "AccountStatus" NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN "suspendedUntil" TIMESTAMP(3);

CREATE TABLE "safety_reports" (
  "id" TEXT NOT NULL,
  "reporterId" TEXT,
  "reportedUserId" TEXT,
  "assignedToId" TEXT,
  "matchId" TEXT,
  "messageId" TEXT,
  "voiceCallId" TEXT,
  "reason" "SafetyReportReason" NOT NULL,
  "description" TEXT NOT NULL,
  "status" "SafetyReportStatus" NOT NULL DEFAULT 'OPEN',
  "resolution" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "safety_reports_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "safety_reports_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "safety_reports_reportedUserId_fkey" FOREIGN KEY ("reportedUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "safety_reports_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "safety_reports_status_createdAt_idx" ON "safety_reports"("status", "createdAt");
CREATE INDEX "safety_reports_reportedUserId_createdAt_idx" ON "safety_reports"("reportedUserId", "createdAt");
CREATE INDEX "safety_reports_assignedToId_status_idx" ON "safety_reports"("assignedToId", "status");

CREATE TABLE "moderation_appeals" (
  "id" TEXT NOT NULL,
  "userId" TEXT,
  "actionRef" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "status" "AppealStatus" NOT NULL DEFAULT 'PENDING',
  "reviewerId" TEXT,
  "response" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "moderation_appeals_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "moderation_appeals_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "moderation_appeals_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "moderation_appeals_status_createdAt_idx" ON "moderation_appeals"("status", "createdAt");
CREATE INDEX "moderation_appeals_userId_createdAt_idx" ON "moderation_appeals"("userId", "createdAt");

CREATE TABLE "admin_audit_logs" (
  "id" TEXT NOT NULL,
  "actorId" TEXT,
  "action" TEXT NOT NULL,
  "targetType" TEXT NOT NULL,
  "targetId" TEXT NOT NULL,
  "details" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "admin_audit_logs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "admin_audit_logs_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "admin_audit_logs_createdAt_idx" ON "admin_audit_logs"("createdAt");
CREATE INDEX "admin_audit_logs_targetType_targetId_createdAt_idx" ON "admin_audit_logs"("targetType", "targetId", "createdAt");
CREATE INDEX "admin_audit_logs_actorId_createdAt_idx" ON "admin_audit_logs"("actorId", "createdAt");

CREATE TABLE "moderation_settings" (
  "key" TEXT NOT NULL,
  "value" JSONB NOT NULL,
  "updatedById" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "moderation_settings_pkey" PRIMARY KEY ("key"),
  CONSTRAINT "moderation_settings_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
