import Panel from "@/components/ui/Panel";
import PlayerLink from "@/components/mlb/PlayerLink";
import type { SimilarPlayer } from "@/lib/advanced";

/* The players this one's percentile card looks most like. Nothing at all for
   a player who hasn't played enough to say. */
export default function SimilarPlayers({
  players,
  season,
}: {
  players: SimilarPlayer[];
  season: number;
}) {
  if (players.length === 0) return null;
  return (
    <Panel title={`Similar Players — ${season}`}>
      <ol className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
        {players.map((p) => (
          <li
            key={p.id}
            className="flex items-center justify-between gap-2 border border-line bg-bg px-3 py-2 text-xs text-ink-2"
          >
            <PlayerLink id={p.id}>{p.name}</PlayerLink>
            <span className="shrink-0 tabular-nums text-ink">±{Math.round(p.gap)}</span>
          </li>
        ))}
      </ol>
      <p className="mt-2 text-[12px] tracking-wider text-ink-3">
        CLOSEST QUALIFIED PLAYERS BY SAVANT PERCENTILES. ± IS THE TYPICAL GAP, IN PERCENTILE POINTS
      </p>
    </Panel>
  );
}
