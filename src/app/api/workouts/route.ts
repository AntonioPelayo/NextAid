import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withUser } from "@/lib/session";
import { parseGpx } from "@/lib/gpx";
import { computePreview, previewColumns } from "@/lib/workoutPreview";

export const GET = withUser(async (_req, userId) => {
  const workouts = await prisma.workout.findMany({
    where: { userId },
    orderBy: { uploadedAt: "desc" },
    select: {
      id: true,
      name: true,
      distanceM: true,
      durationSec: true,
      startedAt: true,
      uploadedAt: true,
    },
  });
  return NextResponse.json(workouts);
});

export const POST = withUser(async (req, userId) => {
  const formData = await req.formData();
  const file = formData.get("file");
  const kind = formData.get("kind") === "PLAN" ? "PLAN" : "ACTIVITY";

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file provided" }, { status: 400 });
  }

  if (!file.name.toLowerCase().endsWith(".gpx")) {
    return NextResponse.json(
      { error: "Only .gpx files are supported right now" },
      { status: 400 }
    );
  }

  const text = await file.text();

  let parsed;
  try {
    parsed = parseGpx(text);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to parse GPX file" },
      { status: 400 }
    );
  }

  const workout = await prisma.workout.create({
    data: {
      userId,
      name: file.name.replace(/\.gpx$/i, ""),
      kind,
      sourceType: "gpx",
      points: JSON.stringify(parsed.points),
      distanceM: parsed.distanceM,
      durationSec: parsed.durationSec,
      startedAt: parsed.startedAt,
      ...previewColumns(computePreview(parsed.points)),
    },
    select: { id: true, name: true },
  });

  return NextResponse.json(workout, { status: 201 });
});
