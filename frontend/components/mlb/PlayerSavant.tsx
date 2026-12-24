"use client";

import { useEffect, useState } from "react";
import Notice from "@/components/ui/Notice";
import { Skeleton, SkeletonPanel } from "@/components/ui/Skeleton";
import SprayChart from "@/components/mlb/SprayChart";
import { rollText, type RollRole, type Streak } from "@/lib/rolling";
import type { Park, SprayHit } from "@/lib/spray";

/*
 * The two parts of a player's page that wait on Savant, asked for from the
 * browser so the page itself can be cached and arrive whole.
 */

/** One JSON read: undefined while it is out, null if it failed. */
function useJson<T>(url: string): T | null | undefined {
  const [data, setData] = useState<T | null>();
  useEffect(() => {
    const ctl = new AbortController();
    setData(undefined);
    fetch(url, { signal: ctl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then(setData)
      .catch(() => !ctl.signal.aborted && setData(null));
    return () => ctl.abort();
  }, [url]);
  return data;
}

/** HOT or COLD off his rolling xwOBA, this season and only while it is going.
 *  A dead feed just means no badge. */
export function StreakBadge({ id, role }: { id: number; role: RollRole }) {
  const s = useJson<{ streak: Streak | null }>(
    `/api/player/${id}/streak?role=${role}`,
  )?.streak;
  if (!s) return null;
  return (
    <span
      title={`xwOBA${role === "pitcher" ? " allowed" : ""} ${rollText("xwoba", s.value)} over his ${s.label} vs ${rollText("xwoba", s.season)} on the season`}
      className={`shrink-0 border px-1.5 py-px text-[12px] font-bold tracking-wider ${s.hot ? "border-crit text-crit" : "border-accent text-accent"}`}
    >
      {s.hot ? "HOT" : "COLD"} · {s.label.toUpperCase()}
    </span>
  );
}

/** Every hit of the career on the club's own park. */
export function PlayerSpray({ id, teamId }: { id: number; teamId: number | null }) {
  const data = useJson<{ hits: SprayHit[]; park: Park | null }>(
    `/api/player/${id}/spray${teamId ? `?team=${teamId}` : ""}`,
  );
  if (data === null) return <Notice what="SPRAY CHART UNAVAILABLE — SAVANT UNREACHABLE" />;
  if (!data)
    return (
      <SkeletonPanel right>
        <Skeleton className="h-96 w-full" />
      </SkeletonPanel>
    );
  return <SprayChart hits={data.hits} park={data.park} />;
}
