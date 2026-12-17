-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Workout" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'ACTIVITY',
    "sourceType" TEXT NOT NULL DEFAULT 'gpx',
    "points" TEXT NOT NULL,
    "distanceM" REAL NOT NULL,
    "durationSec" INTEGER NOT NULL,
    "startedAt" DATETIME,
    "uploadedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "basedOnPlanId" TEXT,
    CONSTRAINT "Workout_basedOnPlanId_fkey" FOREIGN KEY ("basedOnPlanId") REFERENCES "Workout" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_Workout" ("distanceM", "durationSec", "id", "kind", "name", "points", "sourceType", "startedAt", "uploadedAt") SELECT "distanceM", "durationSec", "id", "kind", "name", "points", "sourceType", "startedAt", "uploadedAt" FROM "Workout";
DROP TABLE "Workout";
ALTER TABLE "new_Workout" RENAME TO "Workout";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
