-- AlterEnum
ALTER TYPE "SyncOperation" ADD VALUE 'SEND_DATA_REVIEW_EMAIL';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AuditAction" ADD VALUE 'DATA_REVIEW_STARTED';
ALTER TYPE "AuditAction" ADD VALUE 'DATA_VALIDATED';

-- AlterTable
ALTER TABLE "Member" ADD COLUMN     "dataValidatedAt" TIMESTAMP(3);
