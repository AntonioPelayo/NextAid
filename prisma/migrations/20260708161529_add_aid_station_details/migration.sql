-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_AidStation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "workoutId" TEXT NOT NULL,
    "distanceOffsetM" REAL NOT NULL,
    "name" TEXT NOT NULL,
    "hasWater" BOOLEAN NOT NULL DEFAULT false,
    "dropOnly" BOOLEAN NOT NULL DEFAULT false,
    "hasDropBag" BOOLEAN NOT NULL DEFAULT false,
    "crewAccessible" BOOLEAN NOT NULL DEFAULT false,
    "cutoffTimeSec" INTEGER,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AidStation_workoutId_fkey" FOREIGN KEY ("workoutId") REFERENCES "Workout" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_AidStation" ("createdAt", "distanceOffsetM", "id", "name", "notes", "workoutId") SELECT "createdAt", "distanceOffsetM", "id", "name", "notes", "workoutId" FROM "AidStation";
DROP TABLE "AidStation";
ALTER TABLE "new_AidStation" RENAME TO "AidStation";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
