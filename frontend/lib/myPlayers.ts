/*
 * The starred players' lines — each one's season and last game, for the MY
 * PLAYERS page. One people call answers for the whole list, trimmed to the
 * fields read; the names a reader starred never leave their browser, only the
 * ids do, to our own route.
 */
import { mlb } from "./mlb/core";

/** As many as one request will be asked for, and as many as can be starred. */
export const MAX_PLAYERS = 30;

export interface MyPlayer {
  id: number;
  name: string;
  pos: string;
  team: string;
  teamId: number | null;
  /** The season in a few words; empty for someone who hasn't played in it. */
  line: string;
  last: {
    pk: number;
    date: string;
    /** "vs Boston Red Sox", "@ Boston Red Sox". */
    opponent: string;
    /** MLB's own summary of the day: "2-4 | HR, 3 RBI". */
    summary: string;
  } | null;
}

/** `?ids=` as ids: whole, positive, once each, and no more than the page asks for. */
export const pickIds = (raw: string | null): number[] =>
  [...new Set((raw ?? "").split(",").map(Number))]
    .filter((id) => Number.isInteger(id) && id > 0)
    .sort((a, b) => a - b)
    .slice(0, MAX_PLAYERS);

/**
 * One hydrated person. A pitcher is read as a pitcher and everyone else as a
 * hitter; a man who changed clubs has a season split per club and one total
 * without a team, which is the one wanted.
 */
export function toMyPlayer(p: any): MyPlayer {
  const group = p.primaryPosition?.type === "Pitcher" ? "pitching" : "hitting";
  const splits = (type: string): any[] =>
    (p.stats ?? []).find(
      (s: any) => s.type?.displayName === type && s.group?.displayName === group,
    )?.splits ?? [];
  const seasons = splits("season");
  const s = (seasons.find((x) => !x.team) ?? seasons[0])?.stat;
  const last = splits("gameLog").reduce<any>(
    (best, g) => (!best || (g.date ?? "") >= best.date ? g : best),
    null,
  );
  return {
    id: p.id,
    name: p.fullName ?? "—",
    pos: p.primaryPosition?.abbreviation ?? "",
    team: p.currentTeam?.name ?? "",
    teamId: p.currentTeam?.id ?? null,
    line: !s
      ? ""
      : group === "pitching"
        ? `${s.wins ?? 0}-${s.losses ?? 0} · ${s.era ?? "—"} ERA · ${s.strikeOuts ?? 0} K · ${s.inningsPitched ?? "0.0"} IP`
        : `${s.avg ?? "—"} AVG · ${s.homeRuns ?? 0} HR · ${s.rbi ?? 0} RBI · ${s.ops ?? "—"} OPS`,
    last: last && {
      pk: last.game?.gamePk ?? 0,
      date: last.date ?? "",
      opponent: `${last.isHome ? "vs" : "@"} ${last.opponent?.name ?? "—"}`,
      summary: last.stat?.summary ?? "",
    },
  };
}

const FIELDS =
  "people,id,fullName,currentTeam,name,primaryPosition,abbreviation,type,stats," +
  "displayName,group,splits,team,date,isHome,opponent,game,gamePk,stat,summary," +
  "avg,homeRuns,rbi,ops,wins,losses,era,strikeOuts,inningsPitched";

/** The starred players' lines, for `season` or — before anyone has played in
 *  it — the one before. */
export async function getMyPlayers(
  ids: number[],
  season: number,
): Promise<{ season: number; players: MyPlayer[] }> {
  const read = async (year: number) => ({
    season: year,
    players: (
      ((
        await mlb(
          `/people?personIds=${ids.join(",")}&hydrate=currentTeam,` +
            `stats(group=[hitting,pitching],type=[season,gameLog],season=${year})&fields=${FIELDS}`,
          300,
        )
      ).people ?? []) as any[]
    ).map(toMyPlayer),
  });
  if (ids.length === 0) return { season, players: [] };
  const now = await read(season);
  return now.players.some((p) => p.line) ? now : read(season - 1);
}
