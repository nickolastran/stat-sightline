import type { Metadata } from "next";
import Notice from "@/components/ui/Notice";
import Panel from "@/components/ui/Panel";
import { Table } from "@/components/ui/StatTable";
import PlayerLink from "@/components/mlb/PlayerLink";
import TeamLink from "@/components/mlb/TeamLink";
import { getMilestones, type MilestoneBoard } from "@/lib/milestones";

/*
 * The milestone tracker: active players within a big season of a round career
 * number. Off reads cached for a day: a career total moves by one or two a night.
 */
export const revalidate = 86400;

export const metadata: Metadata = {
  title: "Milestone Tracker",
  description:
    "Active MLB players closing in on 3,000 hits, 500 home runs, 3,000 strikeouts and other career milestones, and how far off they are.",
};

const CELL = "border-b border-grid px-3 py-1.5 whitespace-nowrap text-ink-2";
const NUM = `${CELL} text-right tabular-nums`;

function Board({ board, season }: { board: MilestoneBoard; season: number }) {
  return (
    <Panel title={board.spec.label} className="mb-3 break-inside-avoid">
      {board.chasers.length === 0 ? (
        <Notice what="NOBODY WITHIN REACH" />
      ) : (
        <Table head={["PLAYER", "TEAM", "CAREER", `IN ${season}`, "NEXT", "TO GO"]} align="llrrrr" maxHeight="none">
          {board.chasers.map((c) => (
            <tr key={c.id} className="hover:bg-surface-2">
              <td className={CELL}>
                <PlayerLink id={c.id}>{c.name}</PlayerLink>
              </td>
              <td className={CELL}>
                {c.team ? <TeamLink id={c.teamId ?? undefined} name={c.team} /> : "—"}
              </td>
              <td className={NUM}>{c.total.toLocaleString("en-US")}</td>
              <td className={NUM}>{c.last ?? "—"}</td>
              <td className={NUM}>{c.mark.toLocaleString("en-US")}</td>
              <td className={`${NUM} font-bold text-ink`}>{c.left}</td>
            </tr>
          ))}
        </Table>
      )}
    </Panel>
  );
}

export default async function MilestonesPage() {
  const { season, boards } = await getMilestones();
  return (
    <div className="mx-auto max-w-[88rem] space-y-3 p-3">
      <Panel title="Milestone Tracker" heading="h1">
        <p className="text-xs text-ink-2">
          Active players about one big season or less from their next round number, closest first.
          Regular-season career totals.
        </p>
      </Panel>
      {/* Columns rather than a grid: the boards run from three rows to twenty,
          and a grid would leave the short one's row empty beside the long. */}
      <div className="gap-3 lg:columns-2">
        {boards.map((b) => (
          <Board key={b.spec.key} board={b} season={season} />
        ))}
      </div>
    </div>
  );
}
