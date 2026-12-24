import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Skeleton, SkeletonPanel } from "@/components/ui/Skeleton";
import JsonLd, { breadcrumbs } from "@/components/JsonLd";
import ClubBanner from "@/components/mlb/ClubBanner";
import FavoriteStar from "@/components/mlb/FavoriteStar";
import Freshen from "@/components/mlb/Freshen";
import TeamOffseason from "@/components/mlb/TeamOffseason";
import TeamTabs, { isTeamTab, type TeamTab } from "@/components/mlb/TeamTabs";
import TeamHome from "@/components/mlb/TeamHome";
import PlayerStatTables from "@/components/mlb/PlayerStatTables";
import SeasonSelect from "@/components/mlb/SeasonSelect";
import ParamSelect from "@/components/mlb/ParamSelect";
import ParamTabs from "@/components/mlb/ParamTabs";
import {
  SchedulePanel,
  SplitsPanels,
  RosterPanel,
  InjuriesPanel,
  TransactionsPanel,
} from "@/components/mlb/TeamPanels";
import {
  getBreakDate,
  breakIndex,
  getPitcherRecords,
  getTeamIdentity,
  getTeamInjuries,
  getTeamPlayerStats,
  getTeamRecord,
  getTeamRosterGroups,
  getTeamSchedule,
  getTeamSplits,
  getTeamTransactions,
  tradedPlayers,
  pickPlayerGameType,
  playerCols,
  seasonOf,
  teamHref,
  teamIdOf,
  FIRST_SEASON,
  PLAYER_GAME_TYPES,
  type Game,
  type PitcherRecord,
  type PlayerGameType,
  type StatGroup,
  teamLogo,
  todayPT,
  type TeamIdentity,
} from "@/lib/mlb";

/*
 * One club's season page — the target of every TeamLink, reached from the
 * team-statistics section and from any standings row. An identity bar and a
 * tab strip over one section at a time: the home summary, then the schedule,
 * season lines, roster, splits, injury list and transactions.
 *
 * The tabs are segments of this one optional catch-all route rather than
 * files of their own, so identity and chrome are fetched and written once and
 * each tab pays only for its own payload.
 *
 * Only identity is awaited before rendering; the body streams in behind a
 * skeleton, so the page has shape immediately and a slow roster never holds
 * back the header. That also keeps the 404 honest — see lib/mlb's note on
 * getTeamIdentity. A dead MLB API degrades to a notice inside the tab rather
 * than blanking the page.
 *
 * Cached the way the player page is — see the note there.
 */
export const dynamic = "force-static";
export const revalidate = 300;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string; tab?: string[] }>;
}): Promise<Metadata> {
  const { id, tab } = await params;
  const season = seasonOf(todayPT());
  const t = await getTeamIdentity(teamIdOf(id), season).catch(() => null);
  if (!t) return {};
  const facts = [t.division, t.venue && `home of ${t.venue}`].filter(Boolean);
  return {
    title: t.name,
    description: `${t.name} ${season} — roster, schedule, stats, splits, injuries and transactions.${facts.length ? ` ${facts.join(", ")}.` : ""}`,
    /* The slug is part of the club's URL, but a bare /team/147 renders too;
       both name the slugged one, so they read as one page. */
    alternates: {
      canonical: teamHref(t.id, t.name, tab?.[0] === "home" ? "" : (tab?.[0] ?? "")),
    },
  };
}

function Unavailable({ what }: { what: string }) {
  return (
    <p className="border border-line bg-bg px-3 py-6 text-center text-xs text-ink-3">
      {what} UNAVAILABLE — MLB API UNREACHABLE
    </p>
  );
}

function Identity({
  t,
  season,
  first,
  last,
}: {
  t: TeamIdentity;
  season: number;
  first: number;
  last: number;
}) {
  const facts = [
    t.division,
    t.league,
    t.venue.toUpperCase(),
    t.firstYear && `EST ${t.firstYear}`,
  ].filter(Boolean);

  return (
    <ClubBanner teamId={t.id}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={teamLogo(t.id)}
        alt=""
        width={80}
        height={80}
        className="h-12 w-12 sm:h-20 sm:w-20 shrink-0"
      />
      <div className="relative min-w-0">
        <div className="flex items-center gap-2">
          <h1 className="truncate text-lg font-bold sm:text-2xl tracking-wider text-ink">
            {t.name.toUpperCase()}
          </h1>
          <FavoriteStar id={t.id} name={t.name} />
        </div>
        <p className="mt-1 truncate text-[12px] tracking-widest text-ink-3">
          {[`${season} SEASON`, ...facts].join(" · ")}
        </p>
      </div>
      <div className="relative ml-auto shrink-0">
        <SeasonSelect value={season} first={first} last={last} />
      </div>
    </ClubBanner>
  );
}

/* ── Placeholders ───────────────────────────────────────────────────── */

const RosterSkeleton = () => (
  <SkeletonPanel right>
    <div className="space-y-3">
      {Array.from({ length: 4 }).map((_, i) => (
        <Skeleton key={i} className="h-40 w-full" delay={i * 0.1} />
      ))}
    </div>
  </SkeletonPanel>
);

/* ── Schedule ───────────────────────────────────────────────────────── */

/* Half a season at a time, because the whole of one is 162 rows and the point
 * of dropping the scrollbar was to see a stretch of it whole. The halves part
 * at the All-Star break, the way a season is actually talked about, not at the
 * 81st game. */
const HALVES = [
  { value: "1", label: "FIRST HALF" },
  { value: "2", label: "SECOND HALF" },
  { value: "all", label: "FULL SEASON" },
] as const;

/**
 * Which half to open on: for the season being played, the one it has reached,
 * so a club lands on the games in front of it rather than on opening day. A
 * season already in the books has no current half, so it opens whole.
 */
function pickHalf(
  raw: string | undefined,
  games: Game[],
  mid: number,
  season: number
): string {
  if (HALVES.some((h) => h.value === raw)) return raw!;
  if (season !== seasonOf(todayPT())) return "all";
  return games.filter((g) => g.state === "Final").length > mid ? "2" : "1";
}

async function TeamSchedule({
  id,
  season,
  half,
}: {
  id: number;
  season: number;
  half: string | undefined;
}) {
  const [games, records, breakAt] = await Promise.all([
    getTeamSchedule(id, season),
    /* The decision columns are a nicety — a slow stats payload shouldn't
       cost the reader their schedule. */
    getPitcherRecords(season).catch(() => new Map<string, PitcherRecord>()),
    getBreakDate(season).catch(() => null),
  ]);
  const mid = breakIndex(games, breakAt);
  const shown = pickHalf(half, games, mid, season);
  const range =
    shown === "all" ? games : shown === "1" ? games.slice(0, mid) : games.slice(mid);

  return (
    <SchedulePanel
      id={id}
      games={range}
      records={records}
      title={`Schedule — ${season}`}
      controls={
        <ParamSelect param="half" label="SHOW" value={shown} options={HALVES} />
      }
    />
  );
}

/* ── Player stats ───────────────────────────────────────────────────── */

const STAT_GROUPS: { value: StatGroup; label: string }[] = [
  { value: "hitting", label: "BATTING" },
  { value: "pitching", label: "PITCHING" },
  { value: "fielding", label: "FIELDING" },
];

/* Every group splits — a fielding line has no situation codes behind it, so
   its sections are counted off the game log instead. */
const SPLIT_GROUPS = STAT_GROUPS;

/* One group at a time, the way MLB's own stats page reads, rather than three
   tables stacked: a reader is looking at one of them, and the other two cost a
   request each. Anything but a group name reads as batting. */
const pickStatGroup = (raw: string | undefined): StatGroup =>
  raw === "pitching" || raw === "fielding" ? raw : "hitting";

/**
 * Every player's line in one group, for the season and slice of the calendar
 * the controls name — the club's leaders in that group over the table. Its own
 * totals ride along underneath, but only for a regular season: there is no team
 * stats payload for October, and the standings line it leads with would be a
 * blank row.
 */
async function PlayerStats({
  id,
  season,
  gameType,
  group,
}: {
  id: number;
  season: number;
  gameType: PlayerGameType;
  group: StatGroup;
}) {
  const [rows, moves, record] = await Promise.all([
    getTeamPlayerStats(id, season, group, gameType),
    /* The marks beside the names are a nicety — a slow transaction log
       shouldn't cost the reader their stats. */
    getTeamTransactions(id, season).catch(() => []),
    /* The title bars are per regular-season game; October has no title. */
    gameType === "R" ? getTeamRecord(id, season).catch(() => null) : null,
  ]);

  return (
    <PlayerStatTables
      group={group}
      columns={playerCols(group)}
      rows={rows}
      season={season}
      traded={tradedPlayers(moves)}
      teamGames={record ? record.wins + record.losses : null}
    />
  );
}

/* ── Tabs ───────────────────────────────────────────────────────────── */

/**
 * One tab's content. Everything but the home summary is a single request, so
 * a failure is caught here and shown as a notice in place of the section.
 */
async function TabBody({
  tab,
  id,
  season,
  gameType,
  group,
  half,
}: {
  tab: TeamTab;
  id: number;
  season: number;
  gameType: PlayerGameType;
  /** Which table the stats tab is showing. */
  group: StatGroup;
  half: string | undefined;
}) {
  try {
    switch (tab) {
      case "home":
        return <TeamHome id={id} season={season} />;
      case "schedule":
        return <TeamSchedule id={id} season={season} half={half} />;
      case "stats":
        return (
          <PlayerStats
            id={id}
            season={season}
            gameType={gameType}
            group={group}
          />
        );
      case "roster":
        return <RosterPanel groups={await getTeamRosterGroups(id, season)} />;
      case "splits":
        return (
          <SplitsPanels
            group={group}
            sections={await getTeamSplits(id, season, group)}
            season={season}
          />
        );
      case "injuries":
        return <InjuriesPanel players={await getTeamInjuries(id, season)} />;
      case "transactions":
        return (
          <TransactionsPanel moves={await getTeamTransactions(id, season)} />
        );
      case "offseason":
        return <TeamOffseason id={id} season={season} />;
    }
  } catch {
    return <Unavailable what={tab.toUpperCase()} />;
  }
}

/** The placeholder each tab streams in behind — panel-shaped, tab-sized. */
function TabSkeleton({ tab }: { tab: TeamTab }) {
  if (tab === "roster") return <RosterSkeleton />;
  if (tab === "stats")
    return (
      <SkeletonPanel right>
        <div className="mb-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-20 w-full" delay={i * 0.04} />
          ))}
        </div>
        <Skeleton className="h-96 w-full" delay={0.2} />
      </SkeletonPanel>
    );
  return (
    <SkeletonPanel right>
      <Skeleton className="h-96 w-full" />
    </SkeletonPanel>
  );
}

/* ── Page ───────────────────────────────────────────────────────────── */

/** A `?season=` the club can actually have played, else the running one. */
function pickSeason(
  raw: string | undefined,
  first: number,
  current: number
): number {
  const n = Number(raw);
  return Number.isInteger(n) && n >= first && n <= current ? n : current;
}

export default async function TeamPage({
  params,
  searchParams,
}: {
  /* The catch-all is optional, so /team/120 arrives with no segment at all —
     that is the home tab, which keeps the club's canonical URL clean. */
  params: Promise<{ id: string; tab?: string[] }>;
  searchParams: Promise<{
    season?: string;
    type?: string;
    group?: string;
    half?: string;
  }>;
}) {
  const { id, tab } = await params;
  const teamId = teamIdOf(id);
  if (!Number.isFinite(teamId)) notFound();
  const section = tab?.[0] ?? "home";
  if (tab && (tab.length > 1 || !isTeamTab(section))) notFound();
  const current = seasonOf(todayPT());

  /* Left to throw, as the player page's is. */
  const team = await getTeamIdentity(teamId, current);
  if (!team) notFound();

  /* One season for the whole page: the picker sits in the identity bar and
     every tab reads it, so a year chosen on the home summary is still the
     year the roster and the stat tables show. */
  const stats = section === "stats";
  const splits = section === "splits";
  const sp = await searchParams;
  const first = Number(team.firstYear) || FIRST_SEASON;
  const season = pickSeason(sp.season, first, current);
  const gameType = pickPlayerGameType(sp.type);
  const statGroup = pickStatGroup(sp.group);


  return (
    <div className="mx-auto max-w-7xl space-y-3 p-3">
      <Freshen at={Date.now()} seconds={revalidate * 2} />
      <JsonLd
        data={breadcrumbs([
          ["Home", "/"],
          ["Standings", "/league/standings"],
          [team.name, teamHref(team.id, team.name)],
        ])}
      />
      <Identity t={team} season={season} first={first} last={current} />
      <TeamTabs
        id={teamId}
        name={team.name}
        active={section}
        season={season === current ? undefined : season}
      />
      {(stats || splits) && (
        <div className="flex flex-wrap items-center gap-3 border border-line bg-surface px-3 py-2">
          <ParamTabs
            param="group"
            ariaLabel="Stat group"
            size="lg"
            value={statGroup}
            options={splits ? SPLIT_GROUPS : STAT_GROUPS}
          />
          <div className="ml-auto flex flex-wrap items-center gap-3">
          {stats && (
            <ParamSelect
              param="type"
              label="TYPE"
              value={gameType}
              options={PLAYER_GAME_TYPES}
            />
          )}
          </div>
        </div>
      )}
      {/* Keyed on the tab, so switching re-suspends into the skeleton rather
          than holding the last section on screen. */}
      <Suspense
        key={`${section}-${season}-${gameType}-${statGroup}-${sp.half ?? ""}`}
        fallback={<TabSkeleton tab={section as TeamTab} />}
      >
        <div className="space-y-3">
          <TabBody
            tab={section as TeamTab}
            id={teamId}
            season={season}
            gameType={gameType}
            group={statGroup}
            half={sp.half}
          />
        </div>
      </Suspense>
    </div>
  );
}
