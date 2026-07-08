-- CreateTable
CREATE TABLE "AidStation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "workoutId" TEXT NOT NULL,
    "distanceOffsetM" REAL NOT NULL,
    "name" TEXT NOT NULL,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AidStation_workoutId_fkey" FOREIGN KEY ("workoutId") REFERENCES "Workout" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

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
    "uploadedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO "new_Workout" ("distanceM", "durationSec", "id", "name", "points", "sourceType", "startedAt", "uploadedAt") SELECT "distanceM", "durationSec", "id", "name", "points", "sourceType", "startedAt", "uploadedAt" FROM "Workout";
DROP TABLE "Workout";
ALTER TABLE "new_Workout" RENAME TO "Workout";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
