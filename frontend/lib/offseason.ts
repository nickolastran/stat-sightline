/*
 * One club's winter: who came, who went, and what they were worth.
 *
 * Read as two rosters rather than off the transaction log. The log is how a
 * club got there — a man can be claimed, cut and signed back inside a month —
 * while the forty-man on the season's last day against the forty-man now is
 * what actually changed. The log then says how each of them moved.
 *
 * Worth is the season just played: WAR off MLB's sabermetrics feed, and the
 * salary data/salaries.csv has for that year. A new contract isn't in either.
 */
import { getSalaries } from "./salaries";
import { getTeamTransactions, mlb, seasonWar, todayPT, type Transaction } from "./mlb";

export interface Winter {
  /** The season just played: 2026 for the winter of 2026–27. */
  season: number;
  /** The last day of its regular season. */
  from: string;
  /** Opening Day of the next, or today if that is still ahead. */
  to: string;
}

export interface Mover {
  id: number;
  name: string;
  pos: string;
  /** "Trade", "Signed as Free Agent" — blank where the log has nothing. */
  how: string;
  /** MLB's own sentence for the move. */
  note: string;
  war: number | null;
  salary: number | null;
}

interface RosterMan {
  id: number;
  name: string;
  pos: string;
}

/* A man taken off the injured list or given a new number hasn't moved. */
const NOT_A_MOVE = /status change|number change/i;

/** Everyone on `now` who wasn't on `then` — swap the two for who left. Best
 *  season first, and those with no line last. */
export function movers(
  then: RosterMan[],
  now: RosterMan[],
  /** Newest first, as the club's log comes. */
  log: Transaction[],
  war: (id: number) => number | null,
  salary: (id: number) => number | null,
): Mover[] {
  const before = new Set(then.map((p) => p.id));
  return now
    .filter((p) => !before.has(p.id))
    .map((p): Mover => {
      const move = log.find((t) => t.personId === p.id && !NOT_A_MOVE.test(t.type));
      return {
        ...p,
        /* MLB's bare "Selected" is a minor leaguer added to the forty-man. */
        how: move?.type === "Selected" ? "Contract Selected" : (move?.type ?? ""),
        note: move?.description ?? "",
        war: war(p.id),
        salary: salary(p.id),
      };
    })
    .sort((a, b) => (b.war ?? -99) - (a.war ?? -99) || a.name.localeCompare(b.name));
}

/** What a list of movers adds up to, to the tenth WAR is printed in, so the net
 *  of two totals is the net of the two on screen. A man with no figure counts
 *  for nothing. */
export const total = (list: Mover[], key: "war" | "salary"): number =>
  Math.round(list.reduce((s, m) => s + (m[key] ?? 0), 0) * 10) / 10;

const seasonDates = async (season: number) =>
  (await mlb(`/seasons?sportId=1&season=${season}`, 86400)).seasons?.[0];

/** The winter after `season`, or — while that season is still being played —
 *  the one that led into it. */
export async function winterOf(season: number, today = todayPT()): Promise<Winter | null> {
  const from: string | undefined = (await seasonDates(season))?.regularSeasonEndDate;
  if (!from) return null;
  if (from >= today) return winterOf(season - 1, today);
  /* Next year's dates may not be posted yet, which means it hasn't started. */
  const next: string | undefined = (await seasonDates(season + 1).catch(() => null))
    ?.regularSeasonStartDate;
  return { season, from, to: next && next < today ? next : today };
}

const roster = async (id: number, date: string): Promise<RosterMan[]> =>
  (
    ((await mlb(`/teams/${id}/roster?rosterType=40Man&date=${date}`, 3600)).roster ??
      []) as any[]
  ).map((r) => ({
    id: r.person?.id,
    name: r.person?.fullName ?? "—",
    pos: r.position?.abbreviation ?? "",
  }));

export interface Offseason {
  winter: Winter;
  added: Mover[];
  lost: Mover[];
  /** The club's whole payroll in the season just played — null with none on file. */
  payroll: number | null;
}

export async function getOffseason(id: number, season: number): Promise<Offseason | null> {
  const winter = await winterOf(season);
  if (!winter) return null;
  const { season: played, from, to } = winter;
  const none = () => [] as Transaction[];
  const [then, now, fall, spring, bats, arms, salaries] = await Promise.all([
    roster(id, from),
    roster(id, to),
    getTeamTransactions(id, played).catch(none),
    getTeamTransactions(id, played + 1).catch(none),
    seasonWar(played, "hitting"),
    seasonWar(played, "pitching"),
    getSalaries(played).catch(() => []),
  ]);
  /* A roster that came back empty would read as a club that lost everyone. */
  if (then.length === 0 || now.length === 0) return null;

  const log = [...spring, ...fall].filter((t) => t.date > from && t.date <= to);
  const war = (pid: number) => {
    const b = bats.player.get(pid);
    const a = arms.player.get(pid);
    return b === undefined && a === undefined ? null : (b ?? 0) + (a ?? 0);
  };
  const pay = new Map(salaries.flatMap((s) => (s.id ? [[s.id, s.salary] as const] : [])));
  const salary = (pid: number) => pay.get(pid) ?? null;
  const own = salaries.filter((s) => s.teamId === id && s.salary !== null);

  return {
    winter,
    added: movers(then, now, log, war, salary),
    lost: movers(now, then, log, war, salary),
    payroll: own.length ? own.reduce((s, p) => s + p.salary!, 0) : null,
  };
}
