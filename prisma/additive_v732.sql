-- V7.3.2 production-safe additive database upgrade.
-- This script only ADDS task-level objects. It never drops or alters existing tables.

DO $$ BEGIN
  CREATE TYPE "TaskLevelStatus" AS ENUM ('NOT_STARTED','IN_PROGRESS','WAITING_CONFIRMATION','WAITING_APPROVAL','COMPLETED','REJECTED','SKIPPED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "TaskLevelActivityType" AS ENUM ('EMAIL','PHONE_CALL','MESSAGE','WHATSAPP','MEETING','VENDOR_VISIT','FOLLOW_UP','QUOTATION_RECEIVED','CONFIRMATION_RECEIVED','NOTE','ATTACHMENT');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "TaskLevelApprovalStatus" AS ENUM ('PENDING','APPROVED','REJECTED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "TaskLevel" (
  "id" TEXT NOT NULL,
  "taskId" TEXT,
  "internalTaskId" TEXT,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "sequence" INTEGER NOT NULL,
  "targetMinutes" INTEGER,
  "completionCriteria" TEXT,
  "evidenceRequired" BOOLEAN NOT NULL DEFAULT false,
  "approvalRequired" BOOLEAN NOT NULL DEFAULT false,
  "status" "TaskLevelStatus" NOT NULL DEFAULT 'NOT_STARTED',
  "assignedToId" TEXT,
  "startedAt" TIMESTAMP(3),
  "completedAt" TIMESTAMP(3),
  "completedById" TEXT,
  "slaBreached" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TaskLevel_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "TaskLevel_parent_check" CHECK (("taskId" IS NOT NULL) <> ("internalTaskId" IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS "TaskLevelActivity" (
  "id" TEXT NOT NULL,
  "taskLevelId" TEXT NOT NULL,
  "userId" TEXT,
  "type" "TaskLevelActivityType" NOT NULL DEFAULT 'NOTE',
  "note" TEXT,
  "reference" TEXT,
  "evidenceUrl" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "TaskLevelActivity_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "TaskLevelApproval" (
  "id" TEXT NOT NULL,
  "taskLevelId" TEXT NOT NULL,
  "requestedById" TEXT,
  "decidedById" TEXT,
  "status" "TaskLevelApprovalStatus" NOT NULL DEFAULT 'PENDING',
  "remarks" TEXT,
  "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "decidedAt" TIMESTAMP(3),
  CONSTRAINT "TaskLevelApproval_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "TaskLevel_taskId_sequence_key" ON "TaskLevel"("taskId", "sequence");
CREATE UNIQUE INDEX IF NOT EXISTS "TaskLevel_internalTaskId_sequence_key" ON "TaskLevel"("internalTaskId", "sequence");
CREATE INDEX IF NOT EXISTS "TaskLevel_taskId_idx" ON "TaskLevel"("taskId");
CREATE INDEX IF NOT EXISTS "TaskLevel_internalTaskId_idx" ON "TaskLevel"("internalTaskId");
CREATE INDEX IF NOT EXISTS "TaskLevel_assignedToId_idx" ON "TaskLevel"("assignedToId");
CREATE INDEX IF NOT EXISTS "TaskLevel_status_idx" ON "TaskLevel"("status");
CREATE INDEX IF NOT EXISTS "TaskLevelActivity_taskLevelId_idx" ON "TaskLevelActivity"("taskLevelId");
CREATE INDEX IF NOT EXISTS "TaskLevelApproval_taskLevelId_idx" ON "TaskLevelApproval"("taskLevelId");
CREATE INDEX IF NOT EXISTS "TaskLevelApproval_status_idx" ON "TaskLevelApproval"("status");

DO $$ BEGIN
  ALTER TABLE "TaskLevel" ADD CONSTRAINT "TaskLevel_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "TaskLevel" ADD CONSTRAINT "TaskLevel_internalTaskId_fkey" FOREIGN KEY ("internalTaskId") REFERENCES "InternalTask"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "TaskLevel" ADD CONSTRAINT "TaskLevel_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "TaskLevel" ADD CONSTRAINT "TaskLevel_completedById_fkey" FOREIGN KEY ("completedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "TaskLevelActivity" ADD CONSTRAINT "TaskLevelActivity_taskLevelId_fkey" FOREIGN KEY ("taskLevelId") REFERENCES "TaskLevel"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "TaskLevelActivity" ADD CONSTRAINT "TaskLevelActivity_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "TaskLevelApproval" ADD CONSTRAINT "TaskLevelApproval_taskLevelId_fkey" FOREIGN KEY ("taskLevelId") REFERENCES "TaskLevel"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "TaskLevelApproval" ADD CONSTRAINT "TaskLevelApproval_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "TaskLevelApproval" ADD CONSTRAINT "TaskLevelApproval_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
