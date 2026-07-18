-- Smart Data Task Management SaaS V7.3.4
-- Additive-only upgrade. No tables or columns are dropped.

DO $$ BEGIN
  CREATE TYPE "ChecklistActivityType" AS ENUM ('CHECKLIST','INSPECTION');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "ChecklistFrequencyType" AS ENUM (
    'EXACT_TIMES','TIMES_IN_WINDOW','DAILY','WEEKLY','FORTNIGHTLY','MONTHLY',
    'QUARTERLY','YEARLY','TIMES_PER_WEEK','TIMES_PER_MONTH','CUSTOM_INTERVAL_DAYS','CUSTOM_DATES'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN ALTER TYPE "ChecklistItemStatus" ADD VALUE 'COMPLETED_LATE'; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TYPE "ChecklistItemStatus" ADD VALUE 'NOT_DONE'; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TYPE "ChecklistItemStatus" ADD VALUE 'REASON_PENDING_APPROVAL'; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN ALTER TYPE "ChecklistItemStatus" ADD VALUE 'RESCHEDULED'; EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "ChecklistTemplateItem" ADD COLUMN IF NOT EXISTS "activityType" "ChecklistActivityType" NOT NULL DEFAULT 'CHECKLIST';
ALTER TABLE "ChecklistTemplateItem" ADD COLUMN IF NOT EXISTS "frequencyType" "ChecklistFrequencyType" NOT NULL DEFAULT 'EXACT_TIMES';
ALTER TABLE "ChecklistTemplateItem" ADD COLUMN IF NOT EXISTS "windowStart" TEXT;
ALTER TABLE "ChecklistTemplateItem" ADD COLUMN IF NOT EXISTS "windowEnd" TEXT;
ALTER TABLE "ChecklistTemplateItem" ADD COLUMN IF NOT EXISTS "requiredCount" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "ChecklistTemplateItem" ADD COLUMN IF NOT EXISTS "periodAnchorDay" INTEGER;
ALTER TABLE "ChecklistTemplateItem" ADD COLUMN IF NOT EXISTS "minimumGapDays" INTEGER;
ALTER TABLE "ChecklistTemplateItem" ADD COLUMN IF NOT EXISTS "intervalDays" INTEGER;
ALTER TABLE "ChecklistTemplateItem" ADD COLUMN IF NOT EXISTS "customDates" JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE "ChecklistExecution" ADD COLUMN IF NOT EXISTS "endedAt" TIMESTAMP(3);
ALTER TABLE "ChecklistExecution" ADD COLUMN IF NOT EXISTS "durationMinutes" INTEGER;
ALTER TABLE "ChecklistExecution" ADD COLUMN IF NOT EXISTS "notDoneReason" TEXT;
ALTER TABLE "ChecklistExecution" ADD COLUMN IF NOT EXISTS "notDoneDetails" TEXT;
ALTER TABLE "ChecklistExecution" ADD COLUMN IF NOT EXISTS "rescheduledFor" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "ChecklistTemplateItem_activityType_idx" ON "ChecklistTemplateItem"("activityType");
CREATE INDEX IF NOT EXISTS "ChecklistTemplateItem_frequencyType_idx" ON "ChecklistTemplateItem"("frequencyType");
CREATE INDEX IF NOT EXISTS "ChecklistExecution_rescheduledFor_idx" ON "ChecklistExecution"("rescheduledFor");

CREATE UNIQUE INDEX IF NOT EXISTS "ChecklistExecution_itemId_scheduledFor_key" ON "ChecklistExecution"("itemId", "scheduledFor");
