/*
 * Self-check for the starred players' lines: which split is a traded man's
 * season, which game was his last, and what `?ids=` will take.
 *
 * Run with:  npx tsx lib/myPlayers.check.ts
 */
import assert from "node:assert/strict";
import { MAX_PLAYERS, pickIds, toMyPlayer } from "./myPlayers";

const stats = (type: string, group: string, splits: any[]) => ({
  type: { displayName: type },
  group: { displayName: group },
  splits,
});

const traded = toMyPlayer({
  id: 7,
  fullName: "A Hitter",
  primaryPosition: { type: "Outfielder", abbreviation: "RF" },
  currentTeam: { id: 147, name: "New York Yankees" },
  stats: [
    stats("season", "hitting", [
      { team: { id: 1 }, stat: { homeRuns: 10 } },
      { team: { id: 2 }, stat: { homeRuns: 5 } },
      { stat: { avg: ".280", homeRuns: 15, rbi: 40, ops: ".850" } },
    ]),
    stats("gameLog", "hitting", [
      { date: "2026-09-02", isHome: true, opponent: { name: "Old" }, game: { gamePk: 1 }, stat: { summary: "0-4" } },
      { date: "2026-09-27", isHome: false, opponent: { name: "New" }, game: { gamePk: 2 }, stat: { summary: "2-4 | HR" } },
      { date: "2026-08-01", isHome: true, opponent: { name: "Older" }, game: { gamePk: 3 }, stat: { summary: "1-1" } },
    ]),
  ],
});
assert.equal(traded.line, ".280 AVG · 15 HR · 40 RBI · .850 OPS", "the total, not one club's half");
assert.deepEqual(traded.last, { pk: 2, date: "2026-09-27", opponent: "@ New", summary: "2-4 | HR" });

const arm = toMyPlayer({
  id: 8,
  primaryPosition: { type: "Pitcher" },
  stats: [
    stats("season", "hitting", [{ stat: { homeRuns: 0 } }]),
    stats("season", "pitching", [{ stat: { wins: 3, losses: 1, era: "2.10", strikeOuts: 50, inningsPitched: "40.2" } }]),
  ],
});
assert.equal(arm.line, "3-1 · 2.10 ERA · 50 K · 40.2 IP", "a pitcher's pitching, not his bat");
assert.equal(arm.last, null);
assert.equal(toMyPlayer({ id: 9 }).line, "", "never played");

assert.deepEqual(pickIds("5,3,3,x,-1,2.5,0,"), [3, 5]);
assert.deepEqual(pickIds(null), []);
assert.equal(pickIds(Array.from({ length: 99 }, (_, i) => i + 1).join()).length, MAX_PLAYERS);
console.log("myPlayers ok");
