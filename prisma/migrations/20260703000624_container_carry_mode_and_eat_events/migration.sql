-- AlterTable
ALTER TABLE "NutritionItem" ADD COLUMN "carryMode" TEXT;

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_ContainerEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "instanceId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "itemId" TEXT,
    "quantity" REAL,
    "volumeMl" REAL,
    "timeOffsetSec" INTEGER,
    "distanceOffsetM" REAL,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ContainerEvent_instanceId_fkey" FOREIGN KEY ("instanceId") REFERENCES "ContainerInstance" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ContainerEvent_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "NutritionItem" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_ContainerEvent" ("createdAt", "distanceOffsetM", "id", "instanceId", "itemId", "notes", "quantity", "timeOffsetSec", "type", "volumeMl") SELECT "createdAt", "distanceOffsetM", "id", "instanceId", "itemId", "notes", "quantity", "timeOffsetSec", "type", "volumeMl" FROM "ContainerEvent";
DROP TABLE "ContainerEvent";
ALTER TABLE "new_ContainerEvent" RENAME TO "ContainerEvent";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
