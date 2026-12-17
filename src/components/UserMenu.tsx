"use client";

import { authClient } from "@/lib/authClient";

export default function UserMenu({ name, email }: { name: string; email: string }) {
  async function signOut() {
    await authClient.signOut();
    window.location.assign("/sign-in"); // a full load, so no private page stays cached
  }

  return (
    <details className="relative ml-auto">
      <summary
        aria-label="Account"
        className="flex h-8 w-8 cursor-pointer list-none items-center justify-center rounded-full bg-forest-700 text-sm font-semibold [&::-webkit-details-marker]:hidden"
      >
        {(name.trim() || email).charAt(0).toUpperCase()}
      </summary>
      <div className="absolute right-0 z-20 mt-2 w-60 rounded-lg border border-black/10 bg-white p-3 text-sm text-black shadow-lg">
        <p className="truncate font-medium">{name}</p>
        <p className="truncate text-xs text-black/60">{email}</p>
        <button
          type="button"
          onClick={signOut}
          className="mt-3 w-full rounded-md border border-black/15 px-3 py-1.5 text-left hover:bg-black/5"
        >
          Sign out
        </button>
      </div>
    </details>
  );
}
