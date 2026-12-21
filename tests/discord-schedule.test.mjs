import assert from "node:assert/strict";
import test from "node:test";
import { agreedTime, updateSchedules } from "../scripts/sync-discord-schedule.mjs";

const first = Date.parse("2026-12-25T19:00:00+05:00") / 1000;
const poll = { matchId: "R32-1", slots: [1, 2], teams: [["a", "b"], ["c", "d"]], times: [first, first + 600], names: ["A", "B"], rosters: [["A#tag"], ["B#tag"]] };
const votes = entries => new Map(entries.map(([emoji, ids]) => [emoji, new Set(ids)]));

test("requires a voter from each duo and ignores spectators", () => {
  assert.equal(agreedTime(poll, votes([["1️⃣", ["a", "b", "outsider"]]]), first - 1), null);
  assert.equal(agreedTime(poll, votes([["2️⃣", ["b", "c"]]]), first - 1), first + 600);
});

test("chooses the earliest common slot, respects vetoes and excludes elapsed slots", () => {
  const shared = [["1️⃣", ["a", "d"]], ["2️⃣", ["a", "c"]]];
  assert.equal(agreedTime(poll, votes(shared), first - 1), first);
  assert.equal(agreedTime(poll, votes(shared), first), first + 600);
  assert.equal(agreedTime(poll, votes([...shared, ["❌", ["b"]]]), first - 1), null);
});

test("updates only the scheduled field and revision for an unchanged pending pairing", () => {
  const event = { teams: poll.names, rosters: poll.rosters, revision: 3, matches: { "R32-1": { status: "pending", scores: [0, 0], scheduled: "" } } };
  const decisions = [{ poll, time: first }];
  const { next, booked } = updateSchedules(event, decisions);
  assert.deepEqual(booked, ["R32-1"]);
  assert.equal(next.revision, 4);
  assert.equal(next.matches["R32-1"].scheduled, "Fri, Dec 25 · 7:00 PM–7:10 PM PKT");
  assert.equal(event.matches["R32-1"].scheduled, "");
  assert.deepEqual(updateSchedules(next, decisions).booked, []);
  assert.deepEqual(updateSchedules({ ...event, teams: ["B", "A"] }, decisions).booked, []);
});
