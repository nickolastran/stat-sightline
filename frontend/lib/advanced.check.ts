/*
 * Self-check for the advanced boards' own logic — the parts that aren't a
 * fetch. The CSV reader is the whole risk here: Savant leads every people
 * board with `"Last, First"`, so a parser that splits on commas shifts every
 * figure one column left and the board silently reports another player's
 * season. That fails loudly below instead.
 *
 * Run with:  npx tsx lib/advanced.check.ts
 */
import assert from "node:assert/strict";
import {
  ADV_BATTING_COLS,
  ADV_CLUB_BATTING_COLS,
  ADV_FIRST_SEASON,
  ADV_PITCHING_COLS,
  advCols,
  catalogFor,
  colGroups,
  csvOf,
  CUSTOM_DIVISIONS,
  CUSTOM_MINS,
  findAdvView,
  flipName,
  hasAllYears,
  parseCsv,
  pickAdvSeason,
  pickCustomQuery,
  leagueRates,
  rankAgainst,
  similarTo,
  type AdvRow,
} from "./advanced";

/* ── A quoted name doesn't shift the row ─────────────────────────────── */

const savant = `﻿"last_name, first_name","player_id","avg_hit_speed"\r\n"Judge, Aaron","592450","95.3"\r\n"Ohtani, Shohei","660271","94.1"\r\n`;
const rows = parseCsv(savant);
assert.equal(rows.length, 2);
assert.equal(rows[0]["last_name, first_name"], "Judge, Aaron");
assert.equal(rows[0].player_id, "592450");
assert.equal(rows[0].avg_hit_speed, "95.3");
assert.equal(rows[1].player_id, "660271");
// The BOM is Savant's, not part of the first column's name.
assert.ok(!Object.keys(rows[0])[0].startsWith("﻿"));

// Bare fields, escaped quotes, a last line with no newline, empty cells.
assert.deepEqual(parseCsv('a,b,c\n1,,3'), [{ a: "1", b: "", c: "3" }]);
assert.deepEqual(parseCsv('a\n"say ""hi"""'), [{ a: 'say "hi"' }]);
assert.deepEqual(parseCsv("a,b\n1,2\n"), [{ a: "1", b: "2" }]);
// A field short of the header reads blank rather than undefined.
assert.deepEqual(parseCsv("a,b\n1"), [{ a: "1", b: "" }]);
// A header alone is an empty board, not a row of nothing.
assert.deepEqual(parseCsv("a,b\n"), []);
assert.deepEqual(parseCsv(""), []);
// A newline inside quotes belongs to the field.
assert.deepEqual(parseCsv('a\n"one\ntwo"'), [{ a: "one\ntwo" }]);

/* ── Savant's name order is flipped back ─────────────────────────────── */

assert.equal(flipName("Judge, Aaron"), "Aaron Judge");
assert.equal(flipName("Blue Jays"), "Blue Jays");
assert.equal(flipName(""), "");

/* ── Every column is addressable, and formats to something sortable ──── */

for (const cols of [ADV_BATTING_COLS, ADV_PITCHING_COLS]) {
  const keys = cols.map((c) => c.key);
  assert.equal(new Set(keys).size, keys.length, "duplicate column key");
  for (const c of cols) {
    assert.ok(c.label && c.title, `${c.key} needs a label and a title`);
    // A missing figure is blank, never a zero that would rank as the worst
    // season in the league.
    assert.equal(c.fmt(undefined), null);
    assert.equal(c.fmt(""), null);
    // What it does print has to parse back, or the table can't sort on it.
    assert.notEqual(c.fmt(0.5), null);
    assert.ok(
      Number.isFinite(Number(String(c.fmt(0.5)).replace("+", ""))),
      `${c.key} prints something unsortable`,
    );
  }
}

// The percentage columns print the percentage, not the fraction.
const bb = ADV_BATTING_COLS.find((c) => c.label === "BB%")!;
assert.equal(bb.fmt(".084"), "8.4");
// The rate columns drop the leading zero, the way a batting line reads.
const woba = ADV_BATTING_COLS.find((c) => c.label === "wOBA")!;
assert.equal(woba.fmt(0.4628), ".463");
// A run total keeps its sign — "-4.2" is the point of the column.
const wraa = ADV_BATTING_COLS.find((c) => c.label === "wRAA")!;
assert.equal(wraa.fmt(82.53), "+82.5");
assert.equal(wraa.fmt(-4.16), "-4.2");

/* ── A club board drops what a club can't have ───────────────────────── */

assert.ok(ADV_CLUB_BATTING_COLS.some((c) => c.raw === "war"));
// A summed wRC+ of 3,400 is not a club's season.
assert.ok(!ADV_CLUB_BATTING_COLS.some((c) => c.raw === "wRcPlus"));
assert.ok(advCols("league-pitching").every((c) => c.raw !== "pli"));

/* ── The header bands span their own columns and nothing else ────────── */

const bands = colGroups(ADV_BATTING_COLS);
assert.equal(
  bands.reduce((n, b) => n + b.span, 0),
  ADV_BATTING_COLS.length,
);
assert.equal(new Set(bands.map((b) => b.label)).size, bands.length);

/* ── Query parameters can't reach a season with no tracking in it ────── */

assert.equal(pickAdvSeason("2019", 2026), 2019);
assert.equal(pickAdvSeason("2014", 2026), 2026, "before Statcast");
assert.equal(pickAdvSeason("2030", 2026), 2026, "the future");
assert.equal(pickAdvSeason(undefined, 2026), 2026);
assert.equal(pickAdvSeason("all", 2026), 2026);
assert.equal(pickAdvSeason(String(ADV_FIRST_SEASON), 2026), ADV_FIRST_SEASON);

assert.ok(findAdvView("player-batting"));
assert.equal(findAdvView("player-fielding"), undefined);
assert.ok(hasAllYears("player-batting"));
assert.ok(!hasAllYears("league-batting"));

console.log("advanced.check.ts OK");

/* ── The custom board can't be steered anywhere it doesn't serve ─────── */

const clubs = new Set(["147", "141"]);

// Nothing set at all is a readable default line, not an empty board.
const plain = pickCustomQuery({}, clubs);
assert.equal(plain.group, "hitting");
assert.ok(plain.cols.length >= 8);
assert.equal(plain.league, "all");
assert.equal(plain.division, "all");
assert.equal(plain.team, "all");
assert.equal(plain.min, "q");

// A hand-edited column list keeps only columns this group actually has.
const picked = pickCustomQuery(
  { group: "pitching", cols: "season.era|saber.fip|season.homeRuns|bat.avg_bat_speed|nonsense" },
  clubs,
);
assert.deepEqual(picked.cols, ["season.era", "saber.fip", "season.homeRuns"]);
// No `?cols=` at all is a first visit and opens on the default line; a
// `?cols=` that is present and empty is a reader who cleared every box, and
// that board stays blank rather than quietly refilling itself.
assert.ok(pickCustomQuery({}, clubs).cols.length >= 8);
assert.deepEqual(pickCustomQuery({ cols: "" }, clubs).cols, []);
assert.deepEqual(pickCustomQuery({ cols: "nonsense" }, clubs).cols, []);
assert.equal(pickCustomQuery({ cols: "" }, clubs).sort, undefined);
// A batting column can't be smuggled onto a pitching board.
assert.ok(!picked.cols.includes("bat.avg_bat_speed"));

// Filters that name nothing real fall back to unfiltered.
assert.equal(pickCustomQuery({ team: "999" }, clubs).team, "all");
assert.equal(pickCustomQuery({ team: "147" }, clubs).team, "147");
assert.equal(pickCustomQuery({}, clubs, "147").team, "147", "no ?team= opens on the favourite");
assert.equal(pickCustomQuery({ team: "all" }, clubs, "147").team, "all", "an explicit all wins");
assert.equal(pickCustomQuery({ team: "999" }, clubs, "147").team, "all", "a bad ?team= isn't the favourite");
assert.equal(pickCustomQuery({}, clubs, "999").team, "all", "a stale favourite is ignored");
assert.equal(pickCustomQuery({ div: "AL EAST" }, clubs).division, "AL EAST");
assert.equal(pickCustomQuery({ div: "AL MIDDLE" }, clubs).division, "all");
assert.equal(pickCustomQuery({ league: "105" }, clubs).league, "all");
assert.equal(pickCustomQuery({ min: "1000" }, clubs).min, "q");
assert.equal(pickCustomQuery({ pos: "SS" }, clubs).position, "SS");
assert.equal(pickCustomQuery({ pos: "QB" }, clubs).position, "all");
assert.equal(
  pickCustomQuery({ cols: "season.hits|season.avg", sort: "season.hits" }, clubs).sort,
  "season.hits",
);
// A sort naming a column the board isn't showing falls back to the headline
// figure, not to whichever column happens to sit leftmost.
assert.equal(pickCustomQuery({ sort: "nope" }, clubs).sort, "saber.war");
assert.equal(pickCustomQuery({ sort: "season.hits" }, clubs).sort, "saber.war");
assert.equal(
  pickCustomQuery({ cols: "season.avg|season.hits" }, clubs).sort,
  "season.avg",
);
assert.equal(
  pickCustomQuery({ group: "fielding" }, clubs).sort,
  "oaa.outs_above_average",
);

// Every division the picker offers is a name the club list actually uses.
for (const d of CUSTOM_DIVISIONS)
  assert.ok(d.value === "all" || /^(AL|NL) (EAST|CENTRAL|WEST)$/.test(d.value));

// Every default names a column of its own group, or the board opens blank.
for (const g of ["hitting", "pitching", "fielding"] as const) {
  const keys = new Set(catalogFor(g).map((c) => c.key));
  for (const k of pickCustomQuery({ group: g }, clubs).cols)
    assert.ok(keys.has(k), `${g} default ${k} is not a column`);
  // Standard and tracked columns can't collide on a key.
  const all = catalogFor(g).map((c) => c.key);
  assert.equal(new Set(all).size, all.length, `${g} has a duplicate key`);
  assert.ok(all.length > 14, `${g} catalogue is too thin`);
}

// The floors are numbers the board can compare against, bar the two words.
for (const m of CUSTOM_MINS)
  assert.ok(m.value === "q" || Number.isInteger(Number(m.value)));

/* ── A downloaded board survives a trip back through the reader ─────── */
{
  const columns = [
    { key: "a", label: "AVG", title: "Batting average", group: "STANDARD" },
    { key: "b", label: "WAR", title: "Wins above replacement", group: "SABER" },
  ];
  const rows: AdvRow[] = [
    {
      id: 1,
      name: 'Jr., "Junior" Guerrero',
      team: "SF",
      teamId: 137,
      position: "CF",
      values: { a: ".311", b: 6.4 },
    },
    /* A figure this season doesn't track, which is a blank cell and not a
       dash — a spreadsheet would read an em dash as text. */
    { id: 2, name: "Foo Bar", team: "LAD", teamId: 119, position: "1B", values: { a: null } },
  ];
  const text = csvOf(columns, rows, true);
  assert.deepEqual(text.split("\n")[0].split(","), [
    "RK",
    "NAME",
    "TEAM",
    "POS",
    "AVG",
    "WAR",
  ]);
  /* The reader is the one already in this file, so a name carrying both a
     comma and a quote proves the two halves agree. */
  const back = parseCsv(text);
  assert.equal(back.length, 2);
  assert.deepEqual(back[0], {
    RK: "1",
    NAME: 'Jr., "Junior" Guerrero',
    TEAM: "SF",
    POS: "CF",
    AVG: ".311",
    WAR: "6.4",
  });
  assert.equal(back[1].AVG, "");
  assert.equal(back[1].WAR, "");
  /* A club board has no position, so it has no column for one either. */
  assert.equal(csvOf(columns, rows, false).split("\n")[0], "RK,NAME,TEAM,AVG,WAR");
}

console.log("advanced.check.ts custom OK");

/* ── rankAgainst: an unqualified figure placed in the qualified field ── */

{
  const field = [10, 20, 30, 40];
  assert.equal(rankAgainst(50, field), 100, "beats the whole field");
  assert.equal(rankAgainst(5, field), 0);
  assert.equal(rankAgainst(25, field), 50);
  assert.equal(rankAgainst(20, field), 38, "a tie counts half");
  // A low-is-good figure (K%, xERA) turns around.
  assert.equal(rankAgainst(5, field, true), 100);
  assert.equal(rankAgainst(50, field, true), 0);
  assert.equal(rankAgainst(1, []), null, "no field, no rank");
}

console.log("advanced.check.ts rank OK");

/* ── leagueRates: weighted by plate appearances, blanks skipped ──────── */
{
  const r = leagueRates([
    { pa: "600", xwoba: ".400", k_percent: "20.0" },
    { pa: "200", xwoba: ".200", k_percent: "40.0" },
    { pa: "50", xwoba: "", k_percent: "" }, // no tracked figure: left out
  ]);
  assert.ok(Math.abs(r.xwoba! - 0.35) < 1e-9, "the regular outweighs the bench bat");
  assert.ok(Math.abs(r.k! - 0.25) < 1e-9, "K% comes back a fraction");
  assert.deepEqual(leagueRates([]), { xwoba: null, k: null });
}

/* ── Similar players ─────────────────────────────────────────────────── */

const KEYS = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"];
const ranked = (id: number, name: string, vals: (number | "")[]) => ({
  player_id: String(id),
  player_name: name,
  ...Object.fromEntries(KEYS.map((k, i) => [k, String(vals[i] ?? "")])),
});
const field = [
  ranked(1, "Judge, Aaron", Array(10).fill(90)),
  ranked(2, "Far, Off", Array(10).fill(10)),
  ranked(3, "Close, Very", Array(10).fill(87)),
  ranked(4, "Thin, Too", [90, 90, 90]),
  ranked(5, "Near, Rather", [...Array(9).fill(90), 60]),
];
const pcts = (vals: number[]) => new Map(vals.map((v, i) => [KEYS[i], v]));
const like = similarTo(1, pcts(Array(10).fill(90)), field);
assert.deepEqual(like.map((p) => p.id), [3, 5, 2], "nearest first, never himself, never on three figures");
assert.equal(like[0].name, "Very Close");
assert.equal(like[0].gap, 3);
assert.deepEqual(similarTo(4, pcts([90, 90, 90]), field), [], "too few figures to compare");
console.log("similarTo ok");
