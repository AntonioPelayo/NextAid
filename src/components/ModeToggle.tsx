import Link from "next/link";

export type ActivityMode = "review" | "edit";

/** Reads the `?mode=` search param; anything but "edit" is Review. */
export function parseMode(value: string | string[] | undefined): ActivityMode {
  return value === "edit" ? "edit" : "review";
}

export function modeHref(basePath: string, mode: ActivityMode): string {
  return mode === "edit" ? `${basePath}?mode=edit` : basePath;
}

// Review is the read-only view of a run; Log & edit holds the log form,
// timeline editing and the carrying cards. The mode lives in the URL so it
// survives router.refresh() after a save, reloads and shared links.
export default function ModeToggle({ basePath, mode }: { basePath: string; mode: ActivityMode }) {
  const options: { mode: ActivityMode; label: string }[] = [
    { mode: "review", label: "Review" },
    { mode: "edit", label: "Log & edit" },
  ];
  return (
    <nav aria-label="View mode" className="inline-flex rounded-lg bg-black/5 p-1">
      {options.map((o) => {
        const active = o.mode === mode;
        return (
          <Link
            key={o.mode}
            href={modeHref(basePath, o.mode)}
            scroll={false}
            aria-current={active ? "page" : undefined}
            className={`rounded-md px-4 py-1.5 text-sm font-medium transition-colors ${
              active ? "bg-white text-forest-900 shadow-sm" : "text-black/60 hover:text-black"
            }`}
          >
            {o.label}
          </Link>
        );
      })}
    </nav>
  );
}
