import test from "node:test";
import assert from "node:assert/strict";
import {
  applyChoices,
  emptyRegistrations,
  mergeFetch,
} from "../lib/registrations.mjs";

const team = (id, name = `Team ${id}`) => ({ id, name, players: [] });
const fetched = (...teams) => ({
  channel: "#reg",
  scanned: teams.length,
  truncated: false,
  approverMode: false,
  unapproved: 0,
  teams,
});

test("the first fetch ticks every named team and saves the time", () => {
  const saved = mergeFetch(
    emptyRegistrations,
    fetched(team("a"), team("b", ""), team("c")),
    "2026-12-19T10:00:00.000Z",
  );
  assert.deepEqual(saved.selected, ["a", "c"]);
  assert.deepEqual(saved.names, {});
  assert.equal(saved.fetchedAt, "2026-12-19T10:00:00.000Z");
  assert.equal(saved.teams.length, 3);
});

test("later fetches keep ticks and name fixes, tick newcomers, drop lost posts", () => {
  let saved = mergeFetch(
    emptyRegistrations,
    fetched(team("a"), team("b"), team("c")),
    "t1",
  );
  saved = applyChoices(saved, ["a", "c"], { a: "Fixed A", c: "Fixed C" });
  const next = mergeFetch(saved, fetched(team("a"), team("b"), team("d")), "t2");
  assert.deepEqual(next.selected, ["a", "d"], "b stays unticked; c lost its tick");
  assert.deepEqual(next.names, { a: "Fixed A" });
  assert.equal(next.fetchedAt, "t2");
});

test("choices are validated against the saved list", () => {
  const saved = mergeFetch(emptyRegistrations, fetched(team("a")), "t");
  assert.throws(() => applyChoices(saved, ["zzz"], {}), /Invalid team selection/);
  assert.throws(() => applyChoices(saved, ["a", "a"], {}), /Invalid team selection/);
  assert.throws(() => applyChoices(saved, "a", {}), /Invalid team selection/);
  assert.throws(() => applyChoices(saved, [], { zzz: "x" }), /Invalid team names/);
  assert.throws(() => applyChoices(saved, [], { a: "x".repeat(41) }), /Invalid team names/);
  assert.deepEqual(applyChoices(saved, [], { a: "A" }).names, { a: "A" });
});
