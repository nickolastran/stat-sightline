/*
 * Who is closing in on a round number: the active players within one big
 * season of the next career milestone, and how far off they are.
 *
 * Career totals come off MLB's career boards, one per stat, since a board
 * sorted by hits stops long before a slugger with few of them. Those run the
 * whole of history, so they are cut to this season's players first, and the
 * few left are looked up once for their club and their last season's count.
 */
import { isClub, mlb, seasonOf, todayPT } from "./mlb";

export interface MilestoneSpec {
  key: string;
  group: "hitting" | "pitching";
  label: string;
  /** The totals worth counting down to, lowest first. */
  marks: number[];
  /** How close is close: about as many as the best get in a season. */
  within: number;
}

export const MILESTONES: MilestoneSpec[] = [
  { key: "hits", group: "hitting", label: "Hits", marks: [2000, 2500, 3000, 3500], within: 200 },
  { key: "homeRuns", group: "hitting", label: "Home Runs", marks: [300, 400, 500, 600, 700], within: 50 },
  { key: "rbi", group: "hitting", label: "RBI", marks: [1000, 1500, 2000], within: 120 },
  { key: "runs", group: "hitting", label: "Runs", marks: [1000, 1500, 2000], within: 120 },
  { key: "doubles", group: "hitting", label: "Doubles", marks: [400, 500, 600], within: 45 },
  { key: "stolenBases", group: "hitting", label: "Stolen Bases", marks: [300, 400, 500], within: 50 },
  { key: "strikeOuts", group: "pitching", label: "Strikeouts", marks: [2000, 2500, 3000, 3500, 4000], within: 250 },
  { key: "wins", group: "pitching", label: "Wins", marks: [150, 200, 250, 300], within: 18 },
  { key: "saves", group: "pitching", label: "Saves", marks: [200, 300, 400, 500], within: 40 },
];

/** The next mark ahead of a total, if it is within reach. */
export function nextMark(
  spec: Pick<MilestoneSpec, "marks" | "within">,
  total: number,
): { mark: number; left: number } | null {
  const mark = spec.marks.find((m) => m > total);
  return mark !== undefined && mark - total <= spec.within
    ? { mark, left: mark - total }
    : null;
}

export interface Chaser {
  id: number;
  name: string;
  /** His big-league club; blank for a man without one just now. */
  team: string;
  teamId: number | null;
  total: number;
  mark: number;
  left: number;
  /** What he added in `season` — null for a man who didn't play in it. */
  last: number | null;
}

export interface MilestoneBoard {
  spec: MilestoneSpec;
  chasers: Chaser[];
}

const DAY = 86400;

/** The players on a major-league roster in `season`, or the last one that has
 *  any — a January asks before the new year's are posted. */
async function activeIn(season: number): Promise<{ season: number; ids: Set<number> }> {
  const read = async (year: number) =>
    ((await mlb(`/sports/1/players?season=${year}&fields=people,id,active`, DAY)).people ??
      []) as any[];
  const now = await read(season);
  const people = now.length ? now : await read(season - 1);
  return {
    season: now.length ? season : season - 1,
    ids: new Set(people.filter((p) => p.active).map((p) => p.id)),
  };
}

export async function getMilestones(): Promise<{ season: number; boards: MilestoneBoard[] }> {
  const { season, ids } = await activeIn(seasonOf(todayPT()));
  const found = await Promise.all(
    MILESTONES.map(async (spec) => {
      const data = await mlb(
        `/stats?stats=career&group=${spec.group}&sportId=1&gameType=R&playerPool=ALL` +
          `&sortStat=${spec.key}&order=desc&limit=1000` +
          `&fields=stats,splits,player,id,fullName,stat,${spec.key}`,
        DAY,
      );
      return ((data.stats?.[0]?.splits ?? []) as any[]).flatMap((s) => {
        const total = Number(s.stat?.[spec.key]);
        const next = ids.has(s.player?.id) ? nextMark(spec, total) : null;
        return next ? [{ id: s.player.id as number, name: s.player.fullName ?? "—", total, ...next }] : [];
      });
    }),
  );

  /* Clubs and last season's counts, for the few dozen who made a list. */
  const who = [...new Set(found.flat().map((c) => c.id))].sort((a, b) => a - b);
  const keys = [...new Set(MILESTONES.map((m) => m.key))].join(",");
  const people = who.length
    ? await mlb(
        `/people?personIds=${who.join(",")}&hydrate=currentTeam,` +
          `stats(group=[hitting,pitching],type=[season],season=${season})` +
          `&fields=people,id,currentTeam,name,stats,group,displayName,splits,team,stat,${keys}`,
        DAY,
      ).catch(() => ({ people: [] }))
    : { people: [] };
  const byId = new Map<number, any>((people.people ?? []).map((p: any) => [p.id, p]));

  return {
    season,
    boards: MILESTONES.map((spec, i) => ({
      spec,
      chasers: found[i]
        .map((c): Chaser => {
          const p = byId.get(c.id);
          /* A man traded in season has a split per club and a total with none. */
          const splits: any[] =
            (p?.stats ?? []).find((s: any) => s.group?.displayName === spec.group)?.splits ?? [];
          const line = splits.find((s) => !s.team) ?? splits[0];
          /* A free agent's "current team" is often the one he winters with. */
          const club = isClub(p?.currentTeam?.id) ? p.currentTeam : null;
          return {
            ...c,
            team: club?.name ?? "",
            teamId: club?.id ?? null,
            last: line?.stat?.[spec.key] ?? null,
          };
        })
        .sort((a, b) => a.left - b.left || b.total - a.total),
    })),
  };
}
