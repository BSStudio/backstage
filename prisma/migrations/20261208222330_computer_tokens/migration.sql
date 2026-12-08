-- AlterEnum
ALTER TYPE "AuditAction" ADD VALUE 'COMPUTER_CREATED';
ALTER TYPE "AuditAction" ADD VALUE 'COMPUTER_INSTALL_CODE_ISSUED';

-- AlterTable
ALTER TABLE "Computer" DROP COLUMN "agentSub",
ADD COLUMN     "installCodeExpiresAt" TIMESTAMP(3),
ADD COLUMN     "installCodeHash" TEXT,
ADD COLUMN     "tokenHash" TEXT,
ALTER COLUMN "lastSeenAt" DROP NOT NULL,
ALTER COLUMN "metadata" SET DEFAULT '{}';

-- CreateIndex
CREATE UNIQUE INDEX "Computer_tokenHash_key" ON "Computer"("tokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "Computer_installCodeHash_key" ON "Computer"("installCodeHash");
