import test from "node:test";
import assert from "node:assert/strict";
import { defaultEvent, validateEvent } from "../lib/event-schema.mjs";
import { updateMatch, resolveBracket } from "../lib/bracket.mjs";
function populated() {
  return {
    ...structuredClone(defaultEvent),
    teams: Array.from({ length: 8 }, (_, index) => `Team ${index + 1}`),
  };
}
function finish(event, id, scores = [1, 0]) {
  return updateMatch(event, id, { status: "completed", scores, scheduled: "" });
}

test("winners advance through all rounds and a champion is resolved", () => {
  let event = populated();
  for (const id of ["QF1", "QF2", "QF3", "QF4", "SF1", "SF2"])
    event = finish(event, id);
  event = finish(event, "GF", [2, 1]);
  assert.equal(resolveBracket(event).at(-1).winner, 1);
  assert.deepEqual(resolveBracket(event).at(-1).slots, [1, 5]);
  assert.deepEqual(validateEvent(event), event);
});
test("correcting a quarterfinal clears only affected later results", () => {
  let event = populated();
  for (const id of ["QF1", "QF2", "QF3", "QF4", "SF1", "SF2"])
    event = finish(event, id);
  event = finish(event, "GF", [2, 0]);
  event = finish(event, "QF1", [0, 1]);
  assert.equal(event.matches.SF1.status, "pending");
  assert.equal(event.matches.GF.status, "pending");
  assert.equal(event.matches.SF2.status, "completed");
  assert.equal(resolveBracket(event).at(-1).winner, null);
  assert.deepEqual(
    resolveBracket(event).find((match) => match.id === "SF1").slots,
    [2, 3],
  );
});
test("rejects ties, out-of-range scores, missing opponents, and early later rounds", () => {
  const event = populated();
  assert.throws(() => finish(event, "QF1", [1, 1]), /winner/);
  assert.throws(() => finish(event, "QF1", [2, 0]), /map wins/);
  assert.throws(() => finish(event, "SF1"), /Both teams/);
  assert.throws(
    () => finish(structuredClone(defaultEvent), "QF1"),
    /Both teams/,
  );
  assert.throws(
    () =>
      updateMatch(event, "QF1", {
        status: "live",
        scores: [1, 0],
        scheduled: "",
      }),
    /completed/,
  );
  assert.throws(() => finish(event, "unknown"), /Unknown/);
});
test("editing schedule without changing winner preserves downstream result", () => {
  let event = finish(finish(populated(), "QF1"), "QF2");
  event = finish(event, "SF1");
  event = updateMatch(event, "QF1", {
    ...event.matches.QF1,
    scheduled: "19:00 CET",
  });
  assert.equal(event.matches.SF1.status, "completed");
});
test("legacy event data migrates; duplicate players and invalid rosters are rejected", () => {
  const event = populated();
  delete event.rosters;
  delete event.matches;
  delete event.revision;
  const migrated = validateEvent(event);
  assert.equal(migrated.revision, 0);
  assert.equal(migrated.rosters.length, 8);
  assert.equal(Object.keys(migrated.matches).length, 7);
  migrated.rosters[0] = ["Player#123"];
  migrated.rosters[1] = ["player#123"];
  assert.throws(() => validateEvent(migrated), /more than once/);
  migrated.rosters[1] = [];
  migrated.rosters[0] = Array.from(
    { length: 7 },
    (_, index) => `Player${index}`,
  );
  assert.throws(() => validateEvent(migrated), /substitute/);
});
