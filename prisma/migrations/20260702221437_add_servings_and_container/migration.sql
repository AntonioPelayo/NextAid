-- AlterTable
ALTER TABLE "NutritionItem" ADD COLUMN "calories" INTEGER;
ALTER TABLE "NutritionItem" ADD COLUMN "carbsG" REAL;
ALTER TABLE "NutritionItem" ADD COLUMN "proteinG" REAL;
ALTER TABLE "NutritionItem" ADD COLUMN "servingSize" REAL;
ALTER TABLE "NutritionItem" ADD COLUMN "servingUnit" TEXT;

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_LogEntry" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "workoutId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "containerId" TEXT,
    "quantity" REAL NOT NULL DEFAULT 1,
    "timeOffsetSec" INTEGER,
    "distanceOffsetM" REAL,
    "rating" INTEGER,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "LogEntry_workoutId_fkey" FOREIGN KEY ("workoutId") REFERENCES "Workout" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "LogEntry_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "NutritionItem" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "LogEntry_containerId_fkey" FOREIGN KEY ("containerId") REFERENCES "NutritionItem" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_LogEntry" ("createdAt", "distanceOffsetM", "id", "itemId", "notes", "rating", "timeOffsetSec", "workoutId") SELECT "createdAt", "distanceOffsetM", "id", "itemId", "notes", "rating", "timeOffsetSec", "workoutId" FROM "LogEntry";
DROP TABLE "LogEntry";
ALTER TABLE "new_LogEntry" RENAME TO "LogEntry";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
