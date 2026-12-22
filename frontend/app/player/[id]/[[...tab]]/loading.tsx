import { Skeleton, SkeletonPanel, SkeletonTiles } from "@/components/ui/Skeleton";

/* Instant shell for a player page: identity strip, tab strip, then the
   section — tiles and panels, which is what the overview opens on. */
export default function PlayerLoading() {
  return (
    <div className="mx-auto max-w-[96rem] space-y-3 p-3">
      <div className="flex min-h-28 items-center gap-4 border border-l-4 border-line bg-surface px-4 py-3">
        <Skeleton className="h-16 w-16 sm:h-22 sm:w-22 shrink-0" />
        <Skeleton className="h-10 w-10 sm:h-14 sm:w-14 shrink-0" delay={0.06} />
        <div className="min-w-0 flex-1 space-y-2">
          <Skeleton className="h-4 w-56" delay={0.1} />
          <Skeleton className="h-2.5 w-72" delay={0.14} />
        </div>
      </div>
      <div className="flex flex-wrap gap-2 border border-line bg-surface p-1">
        {[0, 1, 2, 3, 4].map((i) => (
          <Skeleton key={i} className="h-6 w-20" delay={i * 0.05} />
        ))}
      </div>
      <SkeletonTiles />
      {[0, 1].map((i) => (
        <SkeletonPanel key={i} delay={i * 0.1} right>
          <Skeleton className="h-40 w-full" delay={i * 0.1 + 0.05} />
        </SkeletonPanel>
      ))}
    </div>
  );
}
