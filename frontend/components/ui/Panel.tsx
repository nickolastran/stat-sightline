import { Fragment } from "react";

/*
 * Titled bordered panel — the same chrome DashboardClient uses for its
 * cards, shared here so the MLB overview/games pages match exactly.
 */
export default function Panel({
  title,
  right,
  children,
  className = "",
  tight = title !== title.toUpperCase(),
  heading: Heading = "h2",
}: {
  title: string;
  right?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  /** Tighter letter-spacing — the default for a heading set in mixed case,
   *  where the spacing capitals are given reads as a gap rather than as spacing. */
  tight?: boolean;
  /** "h1" for the one panel that heads its page. */
  heading?: "h1" | "h2";
}) {
  return (
    <section className={`flex flex-col border border-line bg-surface ${className}`}>
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2">
        <Heading
          className={`text-sm font-bold text-ink ${tight ? "tracking-wider" : "tracking-widest"}`}
        >
          {title}
        </Heading>
        {/* Keyed rather than dropped in bare: `right` is usually a control bar
            built in a server component, and an element that reaches this array
            through the RSC payload has lost the mark that says a static child
            needs no key — React warns about it on hydration otherwise. */}
        <Fragment key="right">{right}</Fragment>
      </header>
      <div className="flex-1 p-3">{children}</div>
    </section>
  );
}
