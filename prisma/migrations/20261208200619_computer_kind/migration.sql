-- CreateEnum
CREATE TYPE "ComputerKind" AS ENUM ('EDITING', 'OTHER');

-- AlterTable
ALTER TABLE "Computer" ADD COLUMN     "kind" "ComputerKind" NOT NULL DEFAULT 'EDITING',
ADD COLUMN     "name" TEXT;

-- The name every machine was shown under until now
UPDATE "Computer" SET "name" = UPPER("id");

-- AlterTable
ALTER TABLE "Computer" ALTER COLUMN "name" SET NOT NULL;
