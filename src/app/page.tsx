import Link from "next/link";

export default function Home() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">NextAid</h1>
      <p className="text-sm text-black/70 dark:text-white/70 max-w-prose">
        Track and build nutrition plans for endurance events. Upload workouts,
        log what you ate and drank and when, then rate how it went.
      </p>
      <div className="flex gap-4 mt-2">
        <Link
          href="/workouts"
          className="rounded-md bg-forest-700 text-white hover:bg-forest-800 px-4 py-2 text-sm font-medium"
        >
          View activities
        </Link>
        <Link
          href="/nutrition"
          className="rounded-md border border-black/15 dark:border-white/20 px-4 py-2 text-sm font-medium"
        >
          Manage nutrition items
        </Link>
      </div>
    </div>
  );
}
