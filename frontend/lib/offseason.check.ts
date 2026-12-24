/*
 * Self-check for a club's winter: who counts as having come or gone, and which
 * line of the log says how.
 *
 * Run with:  npx tsx lib/offseason.check.ts
 */
import assert from "node:assert/strict";
import { movers, total } from "./offseason";
import type { Transaction } from "./mlb";

const man = (id: number, name: string) => ({ id, name, pos: "P" });
const log = (personId: number, type: string, date: string): Transaction => ({
  id: 0, date, type, description: `${type} ${date}`, personId, person: "",
});

const then = [man(1, "Stays"), man(2, "Goes"), man(3, "Resigned")];
const now = [man(1, "Stays"), man(3, "Resigned"), man(4, "Rookie"), man(5, "Star")];
const moves = [
  log(5, "Status Change", "2026-12-20"),
  log(5, "Trade", "2026-12-10"),
  log(5, "Claimed Off Waivers", "2026-11-05"),
  log(3, "Signed as Free Agent", "2026-12-01"),
  log(2, "Declared Free Agency", "2026-11-02"),
];
const war = (id: number) => ({ 2: 1.5, 5: 4 })[id] ?? null;
const pay = (id: number) => ({ 2: 10, 5: 30 })[id] ?? null;

const added = movers(then, now, moves, war, pay);
assert.deepEqual(added.map((m) => m.name), ["Star", "Rookie"], "best first, no line last; a man re-signed never left");
assert.equal(added[0].how, "Trade", "his latest real move, not coming off the injured list");
assert.equal(added[1].how, "", "nothing in the log is a blank, not a guess");
const lost = movers(now, then, moves, war, pay);
assert.deepEqual(lost.map((m) => [m.name, m.how]), [["Goes", "Declared Free Agency"]]);
assert.equal(total(added, "war"), 4, "no line adds nothing");
assert.equal(total(added, "salary") - total(lost, "salary"), 20);
console.log("offseason ok");
