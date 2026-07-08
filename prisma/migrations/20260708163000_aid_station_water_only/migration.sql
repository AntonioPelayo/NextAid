-- RenameColumn
ALTER TABLE "AidStation" RENAME COLUMN "hasWater" TO "waterOnly";

-- DropColumn
ALTER TABLE "AidStation" DROP COLUMN "dropOnly";
