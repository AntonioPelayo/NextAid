import Link from "next/link";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/session";

export default async function Home() {
  if (await getUser()) redirect("/workouts");

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-3xl font-semibold tracking-tight">Know what you&apos;ll eat, drink and carry</h1>
      <p className="max-w-prose text-black/70">
        Plan your fueling for a race, log what you actually took in, and see how the two compare.
      </p>
      <div className="mt-2 flex gap-3">
        <Link
          href="/sign-up"
          className="rounded-md bg-forest-700 px-4 py-2 text-sm font-medium text-white hover:bg-forest-800"
        >
          Create an account
        </Link>
        <Link href="/sign-in" className="rounded-md border border-black/15 px-4 py-2 text-sm font-medium hover:bg-black/5">
          Sign in
        </Link>
      </div>
    </div>
  );
}
