-- Unify consumption into LogEntry. Containers now hold inventory (FILL events)
-- only; drinking/eating is a LogEntry, optionally sourced from a container.

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_LogEntry" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "workoutId" TEXT NOT NULL,
    "itemId" TEXT,
    "sourceInstanceId" TEXT,
    "quantity" REAL NOT NULL DEFAULT 1,
    "volumeMl" REAL,
    "timeOffsetSec" INTEGER,
    "distanceOffsetM" REAL,
    "rating" INTEGER,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "LogEntry_workoutId_fkey" FOREIGN KEY ("workoutId") REFERENCES "Workout" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "LogEntry_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "NutritionItem" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "LogEntry_sourceInstanceId_fkey" FOREIGN KEY ("sourceInstanceId") REFERENCES "ContainerInstance" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- Existing entries: the old containerId pointed at a container *definition*
-- (a label that deducted nothing). Map it to that container's instance in the
-- same workout only for SOLID containers, where "item X from the belt" keeps
-- its meaning. A LIQUID-sourced entry now means "volumeMl of the mix", so
-- item entries tagged with a flask stay unsourced (counted exactly as before).
INSERT INTO "new_LogEntry" ("createdAt", "distanceOffsetM", "id", "itemId", "sourceInstanceId", "notes", "quantity", "rating", "timeOffsetSec", "workoutId")
SELECT l."createdAt", l."distanceOffsetM", l."id", l."itemId",
       (SELECT ci."id" FROM "ContainerInstance" ci
         JOIN "NutritionItem" c ON c."id" = ci."containerId"
         WHERE ci."workoutId" = l."workoutId" AND ci."containerId" = l."containerId"
           AND c."carryMode" = 'SOLID'),
       l."notes", l."quantity", l."rating", l."timeOffsetSec", l."workoutId"
FROM "LogEntry" l;

-- EAT events -> sourced item entries (servings of the packed item).
INSERT INTO "new_LogEntry" ("id", "workoutId", "itemId", "sourceInstanceId", "quantity", "timeOffsetSec", "distanceOffsetM", "notes", "createdAt")
SELECT e."id", ci."workoutId", e."itemId", e."instanceId", COALESCE(e."quantity", 1),
       e."timeOffsetSec", e."distanceOffsetM", e."notes", e."createdAt"
FROM "ContainerEvent" e
JOIN "ContainerInstance" ci ON ci."id" = e."instanceId"
WHERE e."type" = 'EAT' AND e."itemId" IS NOT NULL;

-- DRINK events -> sourced liquid entries (volume; nutrition from the mix).
INSERT INTO "new_LogEntry" ("id", "workoutId", "itemId", "sourceInstanceId", "volumeMl", "timeOffsetSec", "distanceOffsetM", "notes", "createdAt")
SELECT e."id", ci."workoutId", NULL, e."instanceId", e."volumeMl",
       e."timeOffsetSec", e."distanceOffsetM", e."notes", e."createdAt"
FROM "ContainerEvent" e
JOIN "ContainerInstance" ci ON ci."id" = e."instanceId"
WHERE e."type" = 'DRINK' AND e."volumeMl" IS NOT NULL;

DROP TABLE "LogEntry";
ALTER TABLE "new_LogEntry" RENAME TO "LogEntry";

-- Consumption now lives in LogEntry.
DELETE FROM "ContainerEvent" WHERE "type" IN ('DRINK', 'EAT');

PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
