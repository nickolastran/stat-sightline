import type { LineupLine, TeamStatCol } from "@/lib/mlb";

/* localhost only in dev. A deployed build with no API configured must not
   aim at localhost: on the server that is a dead socket per call, and in a
   visitor's browser it is *their* machine. Unset, every call fails at once
   and the callers' snapshot fallbacks and notices take over. */
const API_URL =
  process.env.NEXT_PUBLIC_API_URL ??
  (process.env.NODE_ENV === "development" ? "http://localhost:8000" : null);

/* Same ceiling as the Stats API client, and for the same reason: a backend
   that is cold, unreachable or simply slow must not be able to hold a
   prerender open past the build's per-page budget. `ask` is exempt below —
   it is a live query that legitimately runs long, and never prerenders. */
const FETCH_TIMEOUT_MS = 8000;

/** GET one API path as JSON, throwing on a non-2xx status. Passing
 *  `timeout = false` is the one opt-out, for `ask`. */
async function api<T>(
  path: string,
  init: RequestInit,
  timeout = true
): Promise<T> {
  if (!API_URL) throw new Error(`API not configured: ${path}`);
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    ...(timeout && { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) }),
  });
  if (!res.ok) throw new Error(`API ${res.status}: ${path}`);
  return res.json();
}

export interface Pitcher {
  player_id: number;
  full_name: string | null;
  throws: string | null;
  bats?: string | null; // L / R / S
  pitches?: number | null; // thrown, or seen for a batter
}

/** Which side of the pitch table a dashboard reads: thrown or seen. */
export type Role = "pitcher" | "batter";

export interface Pitch {
  pitch_type: string | null;
  pitch_name: string | null;
  plate_x: number | null;
  plate_z: number | null;
  release_speed: number | null;
  release_spin_rate: number | null;
  pfx_x: number | null;
  pfx_z: number | null;
  description: string | null;
  stand: string | null;
  p_throws?: string | null; // pitcher's hand
  sz_top: number | null; // this batter's zone top, ft
  sz_bot: number | null; // this batter's zone bottom, ft
  game_date: string | null; // ISO date
  balls: number | null;
  strikes: number | null;
  outs_when_up: number | null;
  inning: number | null;
  runners_on: boolean | null;
  zone: number | null; // Statcast 1-14; 1-9 = in zone
  launch_speed: number | null; // exit velocity, mph
  launch_angle: number | null; // degrees
  events: string | null;
  /* The warehouse route doesn't send game_pk, at_bat_number, pitch_number
     or tto; Savant's search carries all of them. */
  game_pk?: number | null;
  at_bat_number?: number | null;
  pitch_number?: number | null; // 1 for the first pitch of the PA
  run_value?: number | null; // change in run expectancy, batter's side
  bat_speed?: number | null; // mph, swings only, 2024 on
  swing_length?: number | null; // ft, swings only, 2024 on
  tto?: number | null; // the pitcher's time through the order, 1 = first
  xwoba?: number | null; // Statcast's expected wOBA on contact
  woba_value?: number | null;
  woba_denom?: number | null;
  launch_speed_angle?: number | null; // Statcast 1-6; 6 = barrel
  hc_x?: number | null; // Gameday hit coordinates
  hc_y?: number | null;
  hit_distance?: number | null; // ft
}

export interface PitcherPitches {
  pitcher: Pitcher;
  count: number;
  pitches: Pitch[];
}

/* ── Standings projection ───────────────────────────────────────────── */

/** Chronological-holdout quality of the projection model. */
export interface ProjectionModel {
  holdout_season: number | null;
  holdout_games: number | null;
  train_games: number | null;
  accuracy: number | null;
  /** Always-pick-the-home-team accuracy — the bar the model has to clear. */
  home_baseline: number | null;
  log_loss: number | null;
  run_diff_mae: number | null;
  trained_at: string | null;
}

export interface TeamProjection {
  team_id: number; // MLB team id — joins to StandingRow.id
  name: string;
  wins: number;
  losses: number;
  games_played: number;
  games_remaining: number;
  projected_wins: number;
  projected_losses: number;
  pace_wins: number;
  pace_162: number;
}

export interface StandingsProjection {
  season: number;
  as_of: string | null;
  model: ProjectionModel;
  teams: TeamProjection[];
}

/**
 * Projected final standings for a season.
 *
 * Called from server components. Cached for half an hour, matching the
 * standings themselves: the projection only moves as games go final, and it
 * scores every remaining game on the schedule to answer.
 *
 * Falls back to a daily snapshot like `getPlayoffOdds` below, since the
 * deployed site has no API behind it.
 */
export async function getProjections(
  season: number
): Promise<StandingsProjection> {
  try {
    return await api(`/api/standings/projections?season=${season}`, {
      next: { revalidate: 1800 },
    });
  } catch (err) {
    const { default: all } = await import("@/data/projections.json");
    const snap = (all as Record<string, StandingsProjection>)[season];
    if (snap) return snap;
    throw err;
  }
}

/* ── Playoff odds ───────────────────────────────────────────────────── */

/**
 * One club's line on the odds table. The four odds are shares, 0-1, of the
 * simulated seasons: `clinchWildCard` is a berth that wasn't the division, so
 * it and `winDivision` add up to `makePlayoffs` — which is how the table
 * reads across.
 */
export interface TeamOdds {
  team_id: number;
  name: string;
  league_id: number;
  division_id: number;
  division: string;
  wins: number;
  losses: number;
  win_pct: number;
  games_back: number;
  games_remaining: number;
  projected_wins: number;
  projected_losses: number;
  ros_win_pct: number;
  strength_of_schedule: number;
  win_division: number;
  clinch_bye: number;
  clinch_wild_card: number;
  make_playoffs: number;
  win_world_series: number;
  /** The title odds before a postseason game was played — null until the
   *  field is set, and missing from snapshots written before it existed. */
  pre_postseason_world_series?: number | null;
}

export interface PlayoffOdds {
  season: number;
  as_of: string | null;
  /** Drawn seasons behind every share above. */
  simulations: number;
  /** The ring is played out of MLB's real bracket, not a drawn season. */
  postseason?: boolean;
  model: ProjectionModel;
  teams: TeamOdds[];
}

/**
 * Playoff odds for a season.
 *
 * Thousands of simulated seasons behind one call, so this is cached for half
 * an hour like the projection it sits beside — the answer only moves as games
 * go final. Called from server components.
 *
 * The deployed site has no API behind it, so an unreachable one falls back to
 * the snapshot `scripts/snapshot_playoff_odds.py` writes and a daily GitHub
 * Action refreshes — a day stale at worst, rather than no odds at all.
 */
export async function getPlayoffOdds(season: number): Promise<PlayoffOdds> {
  try {
    return await api(`/api/standings/odds?season=${season}`, {
      next: { revalidate: 1800 },
    });
  } catch (err) {
    // Imported here, not at the top: a client component pulls this module in
    // for the pitcher search, and shouldn't carry the snapshot along with it.
    const { default: all } = await import("@/data/playoff-odds.json");
    const snap = (all as Record<string, PlayoffOdds>)[season];
    if (snap) return snap;
    throw err;
  }
}

/** `revalidate` seconds turns the lookup into a cached read — for the fixed
 *  seed lists that don't need to be fresh, unlike the live typeahead. */
export async function searchPitchers(
  q = "",
  limit = 25,
  revalidate?: number,
  role: Role = "pitcher"
): Promise<Pitcher[]> {
  const params = new URLSearchParams({ q, limit: String(limit) });
  return api(
    `/api/${role}s?${params}`,
    revalidate ? { next: { revalidate } } : { cache: "no-store" }
  );
}

export async function getPlayerPitches(
  role: Role,
  playerId: number,
  opts: { pitchType?: string; stand?: "L" | "R"; limit?: number; vs?: number } = {}
): Promise<PitcherPitches> {
  const params = new URLSearchParams();
  if (opts.vs) params.set("vs", String(opts.vs)); // only pitches against this opponent
  if (opts.pitchType) params.set("pitch_type", opts.pitchType);
  if (opts.stand) params.set("stand", opts.stand);
  if (opts.limit) params.set("limit", String(opts.limit));
  return api(`/api/${role}s/${playerId}/pitches?${params}`, {
    cache: "no-store",
  });
}

/** One pitcher's pitch counts by type against each batter side, off the
 *  warehouse — `{ L: { FF: 412, … }, R: { … } }`. */
export async function getPitcherSideMix(
  pitcherId: number,
  season: number,
): Promise<Record<"L" | "R", Record<string, number>>> {
  return api(`/api/pitchers/${pitcherId}/mix?season=${season}`, {
    next: { revalidate: 3600 },
  });
}

/* ── Natural-language query ("ask") ─────────────────────────────────── */

export interface AskAnswer {
  value: number;
  /** Pre-formatted headline — "42" or ".311". Never re-round it here. */
  display: string;
  label: string;
  subject: string;
  subject_id: number | null;
  subject_kind: "player" | "team";
  role: "batter" | "pitcher";
  timeframe: string;
  filters: string[];
  rank: string | null;
}

export interface AskLeader {
  rank: number;
  player_id: number;
  name: string;
  value: number;
  display: string;
}

export interface AskGame {
  date: string;
  day_of_week: string;
  game_pk: number;
  team: string | null;
  opponent: string | null;
  is_home: boolean | null;
  venue_team: string | null;
  result: string | null; // "W 6-4", from the subject's side
  inning: number | null;
  event: string | null;
  detail: string | null;
  count: number;
  other_id: number | null;
  other_name: string | null;
  other_hand: string | null;
  launch_speed: number | null;
  launch_angle: number | null;
  distance: number | null;
}

export interface AskSummary {
  total: number;
  denom: number;
  /** Null where the source can't split that way under the question's filters. */
  home: number | null;
  road: number | null;
  vs_lhp: number | null;
  vs_rhp: number | null;
  games: number;
  first_date: string | null;
  last_date: string | null;
}

/** Somebody else the question could have meant, and it re-asked of them. */
export interface AskAlternative {
  name: string;
  query: string;
}

export interface AskResponse {
  query: string;
  query_type: "player_stat" | "comparative" | "team_stat";
  answer: AskAnswer | null;
  comparison: (AskLeader | AskAnswer)[];
  game_log: AskGame[];
  truncated: boolean;
  summary_stats: AskSummary | null;
  /** Why the answer is what it is — unparsed stat, unknown name, empty slice. */
  notes: string[];
  /** Absent from an API older than this page — the two deploy apart. */
  alternatives?: AskAlternative[];
  data_through: string | null;
}

/**
 * Answer one plain-English question from the pitch warehouse.
 *
 * Cached for an hour: the warehouse only moves when the ETL runs, and the
 * same handful of questions get asked repeatedly.
 */
export async function ask(q: string): Promise<AskResponse> {
  return api(
    `/api/ask?q=${encodeURIComponent(q)}`,
    { next: { revalidate: 3600 } },
    false
  );
}

/* ── Batter vs. pitcher, pitch by pitch ─────────────────────────────── */

interface Matchup {
  batter: number;
  pitches: number;
  pa: number;
  whiff_pct: number | null;
  avg_ev: number | null;
  hard_hit_pct: number | null;
  xwoba: number | null;
  mix: { pitch_type: string; pct: number | null }[];
}

/** The lineup card's columns for the warehouse's matchup line. */
export const MATCHUP_COLS: TeamStatCol[] = [
  { key: "pa", label: "PA", title: "Plate appearances against him (pitch-tracked)" },
  { key: "pitches", label: "PIT", title: "Pitches seen from him" },
  { key: "whiff", label: "WHIFF%", title: "Whiffs per swing" },
  { key: "ev", label: "EV", title: "Average exit velocity on balls in play, mph" },
  { key: "hh", label: "HH%", title: "Hard-hit rate — batted balls at 95+ mph" },
  { key: "xwoba", label: "xwOBA", title: "Expected wOBA from contact quality, walks and strikeouts" },
  { key: "mix", label: "MIX", title: "What he threw this hitter most" },
];

const pctText = (v: number | null) => (v === null ? null : `${v.toFixed(1)}%`);

/**
 * Each listed hitter's pitch-level line against one pitcher, as lineup rows
 * keyed by player id. A hitter who never faced him has no row.
 *
 * Production has no backend, so there it falls back to the daily snapshot of
 * today's and tomorrow's starters against the opposing rosters
 * (scripts/snapshot_matchups.py). A starter it doesn't hold still throws, and
 * the caller hides the view.
 */
export async function getMatchups(
  pitcher: number,
  batters: number[],
): Promise<Record<number, LineupLine>> {
  const rows = await api<Matchup[]>(
    `/api/matchups?pitcher=${pitcher}&batters=${batters.join(",")}`,
    { next: { revalidate: 3600 } },
  ).catch(async (err) => {
    const { default: all } = await import("@/data/matchups.json");
    const snap = (all as Record<string, Matchup[]>)[pitcher];
    if (!snap) throw err;
    return snap.filter((m) => batters.includes(m.batter));
  });
  return Object.fromEntries(
    rows.map((m) => [
      m.batter,
      {
        pa: m.pa,
        pitches: m.pitches,
        whiff: pctText(m.whiff_pct),
        ev: m.avg_ev?.toFixed(1) ?? null,
        hh: pctText(m.hard_hit_pct),
        xwoba: m.xwoba === null ? null : m.xwoba.toFixed(3).replace(/^0/, ""),
        mix: m.mix.map((p) => `${p.pitch_type} ${Math.round(p.pct ?? 0)}%`).join(" · ") || null,
      },
    ]),
  );
}
