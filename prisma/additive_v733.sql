DO $$ BEGIN CREATE TYPE "ChecklistScope" AS ENUM ('SMART_DATA','CLIENT'); EXCEPTION WHEN duplicate_object THEN null; END $$;
DO $$ BEGIN CREATE TYPE "ChecklistItemStatus" AS ENUM ('SCHEDULED','DUE','IN_PROGRESS','SUBMITTED','APPROVED','REJECTED','MISSED','OVERDUE','REOPENED','NOT_APPLICABLE'); EXCEPTION WHEN duplicate_object THEN null; END $$;

CREATE TABLE IF NOT EXISTS "ChecklistTemplate" (
  "id" TEXT PRIMARY KEY,
  "scope" "ChecklistScope" NOT NULL DEFAULT 'SMART_DATA',
  "tenantId" TEXT,
  "name" TEXT NOT NULL,
  "category" TEXT,
  "description" TEXT,
  "locationName" TEXT,
  "floorName" TEXT,
  "genderArea" TEXT,
  "activeDays" TEXT,
  "validFrom" TIMESTAMP(3),
  "validTo" TIMESTAMP(3),
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ChecklistTemplate_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "ChecklistTemplate_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "ChecklistTemplate_tenantId_idx" ON "ChecklistTemplate"("tenantId");
CREATE INDEX IF NOT EXISTS "ChecklistTemplate_scope_idx" ON "ChecklistTemplate"("scope");

CREATE TABLE IF NOT EXISTS "ChecklistTemplateItem" (
  "id" TEXT PRIMARY KEY,
  "templateId" TEXT NOT NULL,
  "itemName" TEXT NOT NULL,
  "description" TEXT,
  "areaName" TEXT,
  "sequence" INTEGER NOT NULL DEFAULT 1,
  "timelineType" TEXT NOT NULL DEFAULT 'EXACT_TIME',
  "timeSlots" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "frequencyMinutes" INTEGER,
  "imageRequired" BOOLEAN NOT NULL DEFAULT true,
  "remarksRequired" BOOLEAN NOT NULL DEFAULT false,
  "approvalRequired" BOOLEAN NOT NULL DEFAULT true,
  "slaMinutes" INTEGER NOT NULL DEFAULT 30,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ChecklistTemplateItem_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "ChecklistTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "ChecklistTemplateItem_templateId_idx" ON "ChecklistTemplateItem"("templateId");

CREATE TABLE IF NOT EXISTS "ChecklistExecution" (
  "id" TEXT PRIMARY KEY,
  "templateId" TEXT NOT NULL,
  "itemId" TEXT NOT NULL,
  "tenantId" TEXT,
  "scheduledFor" TIMESTAMP(3) NOT NULL,
  "dueAt" TIMESTAMP(3),
  "status" "ChecklistItemStatus" NOT NULL DEFAULT 'SCHEDULED',
  "assignedToId" TEXT,
  "submittedById" TEXT,
  "reviewedById" TEXT,
  "startedAt" TIMESTAMP(3),
  "submittedAt" TIMESTAMP(3),
  "reviewedAt" TIMESTAMP(3),
  "liveImageUrl" TEXT,
  "remarks" TEXT,
  "reviewRemarks" TEXT,
  "latitude" DECIMAL(65,30),
  "longitude" DECIMAL(65,30),
  "slaBreached" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ChecklistExecution_templateId_fkey" FOREIGN KEY ("templateId") REFERENCES "ChecklistTemplate"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ChecklistExecution_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "ChecklistTemplateItem"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ChecklistExecution_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "ChecklistExecution_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "ChecklistExecution_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "ChecklistExecution_tenantId_idx" ON "ChecklistExecution"("tenantId");
CREATE INDEX IF NOT EXISTS "ChecklistExecution_scheduledFor_idx" ON "ChecklistExecution"("scheduledFor");
CREATE INDEX IF NOT EXISTS "ChecklistExecution_status_idx" ON "ChecklistExecution"("status");
CREATE INDEX IF NOT EXISTS "ChecklistExecution_assignedToId_idx" ON "ChecklistExecution"("assignedToId");
