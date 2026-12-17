import WorkoutDetailView from "@/components/WorkoutDetailView";

export const dynamic = "force-dynamic";

export default async function WorkoutDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <WorkoutDetailView id={id} kind="ACTIVITY" />;
}
