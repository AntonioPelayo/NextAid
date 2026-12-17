import WorkoutDetailView from "@/components/WorkoutDetailView";
import { parseMode } from "@/components/ModeToggle";

export const dynamic = "force-dynamic";

export default async function WorkoutDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const { id } = await params;
  const { mode } = await searchParams;
  return <WorkoutDetailView id={id} kind="ACTIVITY" mode={parseMode(mode)} />;
}
