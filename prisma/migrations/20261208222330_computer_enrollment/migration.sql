-- CreateEnum
CREATE TYPE "ComputerKind" AS ENUM ('EDITING', 'OTHER');

-- AlterEnum
ALTER TYPE "AuditAction" ADD VALUE 'COMPUTER_CREATED';
ALTER TYPE "AuditAction" ADD VALUE 'COMPUTER_UPDATED';
ALTER TYPE "AuditAction" ADD VALUE 'COMPUTER_INSTALL_CODE_ISSUED';

-- AlterTable
ALTER TABLE "Computer" DROP COLUMN "agentSub",
ADD COLUMN     "installCodeExpiresAt" TIMESTAMP(3),
ADD COLUMN     "installCodeHash" TEXT,
ADD COLUMN     "kind" "ComputerKind" NOT NULL DEFAULT 'EDITING',
ADD COLUMN     "name" TEXT,
ADD COLUMN     "tokenHash" TEXT,
ALTER COLUMN "lastSeenAt" DROP NOT NULL,
ALTER COLUMN "metadata" SET DEFAULT '{}';

-- The name every machine was shown under until now
UPDATE "Computer" SET "name" = UPPER("id");

-- AlterTable
ALTER TABLE "Computer" ALTER COLUMN "name" SET NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "Computer_tokenHash_key" ON "Computer"("tokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "Computer_installCodeHash_key" ON "Computer"("installCodeHash");
