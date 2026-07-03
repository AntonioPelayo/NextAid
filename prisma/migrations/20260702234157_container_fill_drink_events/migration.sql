-- CreateTable
CREATE TABLE "ContainerInstance" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "workoutId" TEXT NOT NULL,
    "containerId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ContainerInstance_workoutId_fkey" FOREIGN KEY ("workoutId") REFERENCES "Workout" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ContainerInstance_containerId_fkey" FOREIGN KEY ("containerId") REFERENCES "NutritionItem" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ContainerEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "instanceId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "itemId" TEXT,
    "quantity" REAL,
    "volumeMl" REAL NOT NULL,
    "timeOffsetSec" INTEGER,
    "distanceOffsetM" REAL,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ContainerEvent_instanceId_fkey" FOREIGN KEY ("instanceId") REFERENCES "ContainerInstance" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ContainerEvent_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "NutritionItem" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
