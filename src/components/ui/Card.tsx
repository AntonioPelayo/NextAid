import type { ReactNode } from "react";

/** The white panel used across the activity page. */
export const cardClass = "rounded-xl border border-black/10 bg-white";

export default function Card({
  title,
  meta,
  action,
  className = "",
  bodyClassName = "p-4",
  children,
}: {
  title?: ReactNode;
  /** Muted text after the title, e.g. "· 18 events". */
  meta?: ReactNode;
  /** Right-aligned header content (a button, a toggle). */
  action?: ReactNode;
  className?: string;
  bodyClassName?: string;
  children: ReactNode;
}) {
  return (
    <section className={`${cardClass} ${className}`}>
      {(title || action) && (
        <header className="flex items-center justify-between gap-3 border-b border-black/5 px-4 py-3">
          <h2 className="text-base font-semibold">
            {title}
            {meta && <span className="ml-1.5 text-sm font-normal text-black/50">{meta}</span>}
          </h2>
          {action}
        </header>
      )}
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}
