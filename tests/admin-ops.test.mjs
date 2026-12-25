import test from "node:test";
import assert from "node:assert/strict";
import { defaultEvent, validateEvent } from "../lib/event-schema.mjs";
import {
  fixturesFor,
  resolveBracket,
  sizeFor,
  updateMatch,
} from "../lib/bracket.mjs";
import {
  balanceByes,
  clearedResults,
  emptyPairs,
  identityOrder,
  parseOrder,
  randomDraw,
  replaceTeams,
  reseed,
  reseedCleared,
  resizeBracket,
  saveTeam,
  setByes,
  swapPositions,
} from "../lib/admin-ops.mjs";

function populated() {
  return {
    ...structuredClone(defaultEvent),
    teams: Array.from({ length: 8 }, (_, i) => `Team ${i + 1}`),
    rosters: Array.from({ length: 8 }, (_, i) => [`P${i}a#T`, `P${i}b#T`]),
  };
}
const finish = (event, id, scores = [1, 0]) =>
  updateMatch(event, id, { status: "completed", scores, scheduled: "" });
function played() {
  let event = populated();
  for (const id of ["QF1", "QF2", "QF3", "QF4", "SF1", "SF2"])
    event = finish(event, id);
  event = updateMatch(event, "QF1", {
    ...event.matches.QF1,
    scheduled: "19:00 CET",
  });
  return finish(event, "GF", [2, 1]);
}
const swapOrder = (a, b) => {
  const order = identityOrder(8);
  [order[a], order[b]] = [order[b], order[a]];
  return order;
};

test("swapping seeds moves rosters with their teams", () => {
  const event = populated();
  const next = validateEvent(reseed(event, swapOrder(0, 5)));
  assert.equal(next.teams[0], "Team 6");
  assert.equal(next.teams[5], "Team 1");
  assert.deepEqual(next.rosters[0], ["P5a#T", "P5b#T"]);
  assert.deepEqual(next.rosters[5], ["P0a#T", "P0b#T"]);
  assert.deepEqual(event.teams[0], "Team 1", "input is not mutated");
});

test("swapping sides inside one quarterfinal keeps every result", () => {
  const event = played();
  const next = validateEvent(reseed(event, swapOrder(0, 1)));
  assert.deepEqual(next.matches.QF1.scores, [0, 1]);
  assert.equal(next.matches.QF1.status, "completed");
  assert.deepEqual(clearedResults(event, next), []);
  const bracket = resolveBracket(next);
  assert.equal(
    next.teams[bracket.find((m) => m.id === "QF1").winner - 1],
    "Team 1",
  );
  assert.equal(next.teams[bracket.at(-1).winner - 1], "Team 1");
});

test("cross-quarterfinal reseed clears only affected results and keeps schedules", () => {
  const event = played();
  const next = validateEvent(reseed(event, swapOrder(1, 2))); // QF1 <-> QF2
  assert.deepEqual(clearedResults(event, next).sort(), [
    "GF",
    "QF1",
    "QF2",
    "SF1",
  ]);
  assert.equal(next.matches.QF3.status, "completed");
  assert.equal(next.matches.QF4.status, "completed");
  assert.equal(next.matches.SF2.status, "completed");
  assert.equal(next.matches.QF1.scheduled, "19:00 CET");
  assert.deepEqual(next.matches.QF1.scores, [0, 0]);
  assert.deepEqual(resolveBracket(next).at(-1).slots, ["SF1 winner", 5]);
});

const teamsIn = (event, id) =>
  resolveBracket(event)
    .find((match) => match.id === id)
    .slots.map((slot) => event.teams[slot - 1] ?? slot);

test("swapping semifinal teams moves their quarterfinals and keeps those results", () => {
  let event = populated();
  event = finish(event, "QF1", [0, 1]); // Team 2 advances
  for (const id of ["QF2", "QF3", "QF4"]) event = finish(event, id);
  event = updateMatch(event, "QF1", {
    ...event.matches.QF1,
    scheduled: "19:00 CET",
  });
  assert.deepEqual(teamsIn(event, "SF1"), ["Team 2", "Team 3"]);
  assert.deepEqual(teamsIn(event, "SF2"), ["Team 5", "Team 7"]);
  // SF1's first side <-> SF2's second side.
  const order = swapPositions(identityOrder(8), 1, 0, 3);
  assert.deepEqual(order, [6, 7, 2, 3, 4, 5, 0, 1]);
  const next = validateEvent(reseed(event, order));
  assert.deepEqual(teamsIn(next, "SF1"), ["Team 7", "Team 3"]);
  assert.deepEqual(teamsIn(next, "SF2"), ["Team 5", "Team 2"]);
  assert.deepEqual(next.rosters[7], event.rosters[1]);
  assert.deepEqual(next.matches.QF4, {
    status: "completed",
    scores: [0, 1],
    scheduled: "19:00 CET",
  });
  assert.equal(next.matches.QF1.scheduled, "");
  assert.deepEqual(reseedCleared(event, order), []);
});

test("a later-round swap clears only the matches whose teams change", () => {
  const event = played();
  const across = swapPositions(identityOrder(8), 1, 0, 2);
  assert.deepEqual(reseedCleared(event, across), ["SF1", "SF2", "GF"]);
  const next = validateEvent(reseed(event, across));
  for (const id of ["QF1", "QF2", "QF3", "QF4"])
    assert.equal(next.matches[id].status, "completed");
  for (const id of ["SF1", "SF2", "GF"])
    assert.equal(next.matches[id].status, "pending");
  // Swapping the finalists only trades sides, so every result survives.
  const sides = swapPositions(identityOrder(8), 2, 0, 1);
  assert.deepEqual(reseedCleared(event, sides), []);
  const flipped = validateEvent(reseed(event, sides));
  assert.deepEqual(flipped.matches.GF.scores, [1, 2]);
  assert.equal(
    flipped.teams[resolveBracket(flipped).at(-1).winner - 1],
    "Team 1",
  );
});

test("reseedCleared names a lost result even when another moves into its place", () => {
  let event = finish(finish(populated(), "QF1"), "QF2");
  // QF1's teams move whole to QF2, while QF2's are split up.
  const order = [2, 4, 0, 1, 3, 5, 6, 7];
  event = validateEvent(event);
  const next = validateEvent(reseed(event, order));
  assert.equal(next.matches.QF2.status, "completed");
  assert.deepEqual(reseedCleared(event, order), ["QF2"]);
});

test("a team that got through on a bye can be swapped in the next round", () => {
  const event = populated();
  event.byes = true;
  event.teams[1] = "";
  event.rosters[1] = [];
  const played = finish(event, "QF3");
  assert.deepEqual(teamsIn(played, "SF1"), ["Team 1", "QF2 winner"]);
  const order = swapPositions(identityOrder(8), 1, 0, 2);
  const next = validateEvent(reseed(played, order));
  assert.deepEqual(teamsIn(next, "SF1"), ["Team 5", "QF2 winner"]);
  assert.deepEqual(teamsIn(next, "SF2"), ["Team 1", "QF4 winner"]);
  assert.deepEqual(reseedCleared(played, order), []);
});

test("moving a team into an empty seed relocates it with members", () => {
  const event = populated();
  event.teams[7] = "";
  event.rosters[7] = [];
  const next = validateEvent(reseed(event, swapOrder(0, 7)));
  assert.equal(next.teams[0], "");
  assert.deepEqual(next.rosters[0], []);
  assert.equal(next.teams[7], "Team 1");
  assert.deepEqual(next.rosters[7], ["P0a#T", "P0b#T"]);
});

test("seeding input is strictly validated", () => {
  assert.deepEqual(parseOrder("1,0,2,3,4,5,6,7", 8), swapOrder(0, 1));
  for (const bad of [
    "",
    "0,1,2",
    "0,0,2,3,4,5,6,7",
    "0,1,2,3,4,5,6,8",
    "0,1,2,3,4,5,6,7,",
    "a,1,2,3,4,5,6,7",
    null,
  ])
    assert.throws(() => parseOrder(bad, 8), /Invalid seeding/);
  assert.throws(() => reseed(populated(), [0, 1, 2]), /Invalid seeding/);
});

test("renaming or editing members keeps results; removing a team clears its path", () => {
  const event = played();
  const renamed = validateEvent(
    saveTeam(event, 0, "Team One", ["New#1", "P0b#T", "Sub#9"]),
  );
  assert.deepEqual(clearedResults(event, renamed), []);
  assert.equal(renamed.teams[0], "Team One");
  assert.deepEqual(renamed.rosters[0], ["New#1", "P0b#T", "Sub#9"]);
  const removed = validateEvent(saveTeam(event, 2, "", []));
  assert.deepEqual(clearedResults(event, removed).sort(), ["GF", "QF2", "SF1"]);
  assert.equal(removed.matches.SF2.status, "completed");
  assert.throws(() => saveTeam(event, 2, " ", ["Ghost#1"]), /Name the team/);
  assert.throws(() => saveTeam(event, 8, "X", []), /Unknown team slot/);
  assert.throws(
    () => validateEvent(saveTeam(event, 1, "team 1", [])),
    /unique/,
  );
  assert.throws(
    () => validateEvent(saveTeam(event, 1, "Team 2", ["P0a#T"])),
    /more than once/,
  );
});

test("clearedResults reports downstream matches lost by a winner correction", () => {
  const event = played();
  const next = finish(event, "QF3", [0, 1]);
  assert.deepEqual(clearedResults(event, next, "QF3").sort(), ["GF", "SF2"]);
});

test("random draw spreads teams so every quarterfinal has an entrant", () => {
  const entries = Array.from({ length: 5 }, (_, i) => ({
    name: `D${i}`,
    roster: [`d${i}#TAG`],
  }));
  for (let run = 0; run < 50; run++) {
    const seeds = randomDraw(entries);
    const names = seeds.map((seed) => seed.name);
    assert.deepEqual(names.filter(Boolean).sort(), [
      "D0",
      "D1",
      "D2",
      "D3",
      "D4",
    ]);
    for (let qf = 0; qf < 4; qf++)
      assert.ok(names[qf * 2] || names[qf * 2 + 1], "no empty quarterfinal");
    seeds.forEach((seed) => {
      if (seed.name) assert.deepEqual(seed.roster, [`d${seed.name[1]}#TAG`]);
    });
  }
  assert.throws(
    () => randomDraw(Array(65).fill({ name: "x", roster: [] })),
    /at most 64/,
  );
});

test("brackets of any size keep 8-seed IDs and name earlier rounds", () => {
  assert.deepEqual(
    fixturesFor(8).map((f) => f.id),
    ["QF1", "QF2", "QF3", "QF4", "SF1", "SF2", "GF"],
  );
  const sixteen = fixturesFor(16);
  assert.equal(sixteen.length, 15);
  assert.deepEqual(sixteen[0], {
    id: "R16-1",
    stage: "Round of 16",
    round: 0,
    sources: [1, 2],
    format: "BO1",
  });
  assert.deepEqual(sixteen.find((f) => f.id === "QF1").sources, ["R16-1", "R16-2"]);
  assert.equal(fixturesFor(4)[0].id, "SF1");
  assert.deepEqual([1, 4, 5, 9, 16, 17, 64].map(sizeFor), [4, 4, 8, 16, 16, 32, 64]);
  assert.throws(() => fixturesFor(12), /Invalid bracket size/);
});

test("a twelve-team draw makes a 16-seed bracket that plays to a champion", () => {
  const entries = Array.from({ length: 12 }, (_, i) => ({
    name: `T${i}`,
    roster: [`t${i}a#TAG`, `t${i}b#TAG`],
  }));
  let event = validateEvent(
    replaceTeams(populated(), randomDraw(entries, () => 0.3)),
  );
  assert.equal(event.teams.length, 16);
  assert.equal(event.teams.filter(Boolean).length, 12);
  assert.equal(event.byes, true);
  let matches = resolveBracket(event);
  const firstRound = matches.filter((m) => m.round === 0);
  assert.ok(firstRound.every((m) => !m.empty), "every first-round match has a team");
  assert.equal(firstRound.filter((m) => m.bye).length, 4);
  for (const match of matches) {
    const current = resolveBracket(event).find((m) => m.id === match.id);
    if (current.bye) continue;
    event = finish(event, match.id, match.id === "GF" ? [2, 0] : [1, 0]);
  }
  assert.ok(resolveBracket(event).at(-1).winner);
});

test("resizing keeps seeds, clears results, and refuses to drop teams", () => {
  const event = played();
  const grown = validateEvent(resizeBracket(event, 16));
  assert.equal(grown.teams.length, 16);
  assert.deepEqual(grown.teams.slice(0, 8), event.teams);
  assert.deepEqual(grown.rosters[3], event.rosters[3]);
  assert.ok(Object.values(grown.matches).every((m) => m.status === "pending"));
  assert.equal(clearedResults(event, grown).length, 7);
  const shrunk = validateEvent(resizeBracket(saveTeam(grown, 0, "Solo", []), 8));
  assert.equal(shrunk.teams.length, 8);
  assert.throws(() => resizeBracket(event, 4), /Team 5.*seeds above 4/);
  assert.throws(() => resizeBracket(event, 12), /Invalid bracket size/);
  assert.throws(() => validateEvent({ ...event, teams: Array(12).fill("") }), /power of two/);
});

test("a five-team draw uses byes that advance automatically", () => {
  const entries = Array.from({ length: 5 }, (_, i) => ({
    name: `D${i}`,
    roster: [],
  }));
  let event = validateEvent(
    replaceTeams(
      played(),
      randomDraw(entries, () => 0.5),
    ),
  );
  assert.equal(event.byes, true);
  assert.ok(Object.values(event.matches).every((m) => m.status === "pending"));
  assert.equal(
    event.matches.QF1.scheduled,
    "19:00 CET",
    "schedules survive a redraw",
  );
  const bracket = resolveBracket(event);
  const byes = bracket.filter((m) => m.bye).map((m) => m.id);
  assert.deepEqual(byes, ["QF2", "QF3", "QF4"]);
  assert.equal(
    bracket.find((m) => m.id === "SF2").ready,
    true,
    "two bye winners meet",
  );
  assert.throws(
    () =>
      updateMatch(event, "QF2", {
        status: "completed",
        scores: [1, 0],
        scheduled: "",
      }),
    /bye/,
  );
  event = finish(event, "SF2");
  // Filling an empty seed turns the bye into a real match and clears its path.
  const filled = validateEvent(saveTeam(event, 7, "Late Team", []));
  assert.equal(resolveBracket(filled).find((m) => m.id === "QF4").bye, false);
  assert.equal(filled.matches.SF2.status, "pending");
  // Turning byes off resets matches that depended on them.
  const off = validateEvent(setByes(event, false));
  assert.equal(off.matches.SF2.status, "pending");
  assert.equal(resolveBracket(off).find((m) => m.id === "QF2").winner, null);
});

test("swapping two empty seeds keeps bye-fed results", () => {
  const entries = Array.from({ length: 5 }, (_, i) => ({
    name: `D${i}`,
    roster: [],
  }));
  let event = validateEvent(
    replaceTeams(
      populated(),
      randomDraw(entries, () => 0.5),
    ),
  );
  event = finish(event, "SF2");
  const empties = event.teams.flatMap((name, i) => (name ? [] : [i]));
  const next = validateEvent(reseed(event, swapOrder(empties[0], empties[1])));
  assert.equal(next.matches.SF2.status, "completed");
  assert.equal(clearedResults(event, next).length, 0);
});

test("one team alone is never crowned by byes", () => {
  const event = validateEvent(
    replaceTeams(populated(), randomDraw([{ name: "Solo", roster: [] }])),
  );
  assert.equal(resolveBracket(event).at(-1).winner, null);
});

test("balanceByes fills empty first-round matches from full ones", () => {
  // The live case: 29 teams in 32 seeds, seeds 14, 23 and 24 empty.
  const entries = Array.from({ length: 32 }, (_, i) => ({
    name: [14, 23, 24].includes(i + 1) ? "" : `T${i + 1}`,
    roster: [],
  }));
  const event = validateEvent(replaceTeams(defaultEvent, entries));
  assert.deepEqual(emptyPairs(event), ["R32-12"]);
  const next = validateEvent(reseed(event, balanceByes(event.teams)));
  assert.deepEqual(emptyPairs(next), []);
  assert.equal(next.teams.filter(Boolean).length, 29);
  // Only two seeds move: one team into the empty match.
  const moved = next.teams.filter((name, i) => name !== event.teams[i]);
  assert.equal(moved.length, 2);
  // Every first-round match now has at least one team.
  for (const match of resolveBracket(next).filter((m) => m.round === 0))
    assert.equal(match.empty, false);
});

test("balanceByes leaves a correct bracket alone and stops when it cannot fix", () => {
  const draw = validateEvent(
    replaceTeams(
      defaultEvent,
      randomDraw(Array.from({ length: 11 }, (_, i) => ({ name: `D${i}`, roster: [] }))),
    ),
  );
  assert.deepEqual(emptyPairs(draw), []);
  assert.deepEqual(balanceByes(draw.teams), identityOrder(16));
  // Two teams in eight seeds: at most two matches can be filled.
  const sparse = ["A", "B", "", "", "", "", "", ""];
  const order = balanceByes(sparse);
  assert.deepEqual(new Set(order).size, 8);
  assert.deepEqual(order.slice(0, 2).map((i) => sparse[i]).filter(Boolean).length, 1);
});
