"use client";

import { useEffect, useState } from "react";
import Link from "@/components/ui/Link";
import Notice from "@/components/ui/Notice";
import Panel from "@/components/ui/Panel";
import { SkeletonTable } from "@/components/ui/Skeleton";
import { Table } from "@/components/ui/StatTable";
import FavoritePlayerStar from "@/components/mlb/FavoritePlayerStar";
import PlayerLink from "@/components/mlb/PlayerLink";
import TeamLink from "@/components/mlb/TeamLink";
import { shortDate } from "@/lib/mlb";
import type { MyPlayer } from "@/lib/myPlayers";
import { useFavoritePlayers } from "@/lib/useFavoritePlayers";

/*
 * Everyone the reader has starred, with their season and their last game. The
 * list is in this browser, so the page asks for the lines from here.
 */

type Answer = { season: number; players: MyPlayer[] };

const CELL = "border-b border-grid px-3 py-2 whitespace-nowrap text-ink-2";

export default function MyPlayers() {
  const ids = useFavoritePlayers();
  const [data, setData] = useState<Answer | null | undefined>(); // undefined = loading
  /* False on the server and the first paint, when the list can't be known —
     without it everyone would see the empty page flash by. */
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);

  /* Sorted, so the same players starred in another order share a cached
     answer. Un-starring one here only drops its row: nothing is re-asked
     until there is someone the last answer didn't cover. */
  const covered = ids.every((id) => data?.players.some((p) => p.id === id));
  const query = [...ids].sort((a, b) => a - b).join(",");
  useEffect(() => {
    if (!query || covered) return;
    let alive = true;
    fetch(`/api/players?ids=${query}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => alive && setData(d))
      .catch(() => alive && setData(null));
    return () => {
      alive = false;
    };
  }, [query, covered]);

  const rows = ids.flatMap((id) => data?.players.find((p) => p.id === id) ?? []);

  return (
    <Panel title={data ? `My Players — ${data.season}` : "My Players"} heading="h1">
      {ready && ids.length === 0 ? (
        <Notice what="NO PLAYERS STARRED YET — PRESS THE ☆ BESIDE A PLAYER'S NAME ON THEIR PAGE TO FOLLOW THEM HERE" />
      ) : data === null ? (
        <Notice what="UNAVAILABLE — MLB API UNREACHABLE" />
      ) : !data ? (
        <SkeletonTable rows={Math.max(ids.length, 3)} heading={false} />
      ) : (
        <Table
          head={["PLAYER", "POS", "TEAM", "SEASON", "LAST GAME", ""]}
          align="lclllr"
          maxHeight="none"
        >
          {rows.map((p) => (
            <tr key={p.id} className="hover:bg-surface-2">
              <td className={CELL}>
                <PlayerLink id={p.id}>{p.name}</PlayerLink>
              </td>
              <td className={`${CELL} text-center`}>{p.pos || "—"}</td>
              <td className={CELL}>
                {p.team ? <TeamLink id={p.teamId ?? undefined} name={p.team} /> : "—"}
              </td>
              <td className={`${CELL} tabular-nums`}>{p.line || "—"}</td>
              <td className={`${CELL} tabular-nums`}>
                {p.last ? (
                  <>
                    <Link href={`/game/${p.last.pk}`} className="hover:text-accent">
                      {shortDate(p.last.date)} {p.last.opponent}
                    </Link>
                    <span className="ml-2 text-ink">{p.last.summary}</span>
                  </>
                ) : (
                  "—"
                )}
              </td>
              <td className={`${CELL} text-right`}>
                <FavoritePlayerStar id={p.id} name={p.name} />
              </td>
            </tr>
          ))}
        </Table>
      )}
      <p className="mt-2 text-[12px] tracking-wider text-ink-3">
        YOUR LIST IS SAVED IN THIS BROWSER ONLY
      </p>
    </Panel>
  );
}
