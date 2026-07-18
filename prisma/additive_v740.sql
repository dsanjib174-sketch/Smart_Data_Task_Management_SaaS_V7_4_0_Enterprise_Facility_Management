DO $$ BEGIN
  CREATE TYPE "ServiceStaffRole" AS ENUM ('HOUSEKEEPING','SUPERVISOR','SECURITY','MAINTENANCE','PANTRY','OTHER');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  CREATE TYPE "ServiceStaffStatus" AS ENUM ('ACTIVE','INACTIVE');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE "Location" ADD COLUMN IF NOT EXISTS "hubUrl" TEXT;
ALTER TABLE "Location" ADD COLUMN IF NOT EXISTS "checklistEnabled" BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE "Location" ADD COLUMN IF NOT EXISTS "complaintEnabled" BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE "Location" ADD COLUMN IF NOT EXISTS "inspectionEnabled" BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE "ChecklistTemplate" ADD COLUMN IF NOT EXISTS "locationId" TEXT;
ALTER TABLE "ChecklistExecution" ADD COLUMN IF NOT EXISTS "serviceStaffId" TEXT;

CREATE TABLE IF NOT EXISTS "ServiceStaff" (
  "id" TEXT PRIMARY KEY,
  "tenantId" TEXT NOT NULL,
  "employeeCode" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "mobile" TEXT,
  "vendorName" TEXT,
  "role" "ServiceStaffRole" NOT NULL DEFAULT 'HOUSEKEEPING',
  "pinHash" TEXT NOT NULL,
  "status" "ServiceStaffStatus" NOT NULL DEFAULT 'ACTIVE',
  "createdById" TEXT,
  "lastLoginAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ServiceStaff_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "ServiceStaff_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "ServiceStaff_tenantId_employeeCode_key" ON "ServiceStaff"("tenantId","employeeCode");
CREATE INDEX IF NOT EXISTS "ServiceStaff_tenantId_idx" ON "ServiceStaff"("tenantId");
CREATE INDEX IF NOT EXISTS "ServiceStaff_status_idx" ON "ServiceStaff"("status");

CREATE TABLE IF NOT EXISTS "LocationStaffAssignment" (
  "id" TEXT PRIMARY KEY,
  "tenantId" TEXT NOT NULL,
  "locationId" TEXT NOT NULL,
  "serviceStaffId" TEXT NOT NULL,
  "canChecklist" BOOLEAN NOT NULL DEFAULT TRUE,
  "canComplaint" BOOLEAN NOT NULL DEFAULT TRUE,
  "canInspection" BOOLEAN NOT NULL DEFAULT FALSE,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LocationStaffAssignment_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "LocationStaffAssignment_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "LocationStaffAssignment_serviceStaffId_fkey" FOREIGN KEY ("serviceStaffId") REFERENCES "ServiceStaff"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "LocationStaffAssignment_locationId_serviceStaffId_key" ON "LocationStaffAssignment"("locationId","serviceStaffId");
CREATE INDEX IF NOT EXISTS "LocationStaffAssignment_tenantId_idx" ON "LocationStaffAssignment"("tenantId");
CREATE INDEX IF NOT EXISTS "LocationStaffAssignment_serviceStaffId_idx" ON "LocationStaffAssignment"("serviceStaffId");

DO $$ BEGIN
  ALTER TABLE "ChecklistTemplate" ADD CONSTRAINT "ChecklistTemplate_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE "ChecklistExecution" ADD CONSTRAINT "ChecklistExecution_serviceStaffId_fkey" FOREIGN KEY ("serviceStaffId") REFERENCES "ServiceStaff"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS "ChecklistTemplate_locationId_idx" ON "ChecklistTemplate"("locationId");
CREATE INDEX IF NOT EXISTS "ChecklistExecution_serviceStaffId_idx" ON "ChecklistExecution"("serviceStaffId");
