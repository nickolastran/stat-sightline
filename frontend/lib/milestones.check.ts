/*
 * Self-check for the milestone countdown: which mark is next, and when it is
 * close enough to be worth counting.
 *
 * Run with:  npx tsx lib/milestones.check.ts
 */
import assert from "node:assert/strict";
import { MILESTONES, nextMark } from "./milestones";

const hr = { marks: [300, 400, 500], within: 50 };
assert.deepEqual(nextMark(hr, 380), { mark: 400, left: 20 });
assert.deepEqual(nextMark(hr, 350), { mark: 400, left: 50 }, "right on the edge counts");
assert.equal(nextMark(hr, 349), null, "a season and more away");
assert.equal(nextMark(hr, 400), null, "reached is reached, and the next is far off");
assert.deepEqual(nextMark(hr, 299), { mark: 300, left: 1 });
assert.equal(nextMark(hr, 520), null, "nothing left to chase");
assert.equal(nextMark(hr, NaN), null, "no figure");

for (const m of MILESTONES)
  assert.deepEqual(m.marks, [...m.marks].sort((a, b) => a - b), `${m.key}: lowest first`);
console.log("milestones ok");
