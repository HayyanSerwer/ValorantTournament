import test from "node:test";
import assert from "node:assert/strict";
import {
  RankConfigError,
  emptyRanks,
  fetchRank,
  mergeRanks,
  parseRiotId,
  rankBatch,
  rankConfig,
  rosterIds,
} from "../lib/ranks.mjs";

const config = { apiKey: "test-key", region: "ap" };
function fakeApi(table) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, auth: options.headers.Authorization });
    const key = decodeURIComponent(url.split("/pc/")[1]);
    const entry = table[key] ?? { status: 404 };
    return {
      status: entry.status ?? 200,
      ok: (entry.status ?? 200) < 400,
      headers: new Headers(entry.headers ?? {}),
      json: async () => entry.body,
    };
  };
  return { fetchImpl, calls };
}
const ranked = (id, name, rr) => ({
  body: { status: 200, data: { current: { tier: { id, name }, rr } } },
});

test("Riot IDs with spaces and unicode parse; junk does not", () => {
  assert.deepEqual(parseRiotId("nini luvr#hilol"), { name: "nini luvr", tag: "hilol" });
  assert.deepEqual(parseRiotId("Kyuツ#DAMM"), { name: "Kyuツ", tag: "DAMM" });
  assert.equal(parseRiotId("no tag here"), null);
  assert.equal(parseRiotId("a#b#c"), null);
});

test("lookups return tier, name and RR, mark unranked and missing players", async () => {
  const { fetchImpl, calls } = fakeApi({
    "nini luvr/hilol": ranked(24, "Immortal 1", 57),
    "fresh/0001": ranked(0, "Unrated", 0),
  });
  assert.deepEqual(await fetchRank("nini luvr#hilol", config, fetchImpl), {
    tier: 24,
    name: "Immortal 1",
    rr: 57,
  });
  assert.equal(calls[0].auth, "test-key");
  assert.match(calls[0].url, /\/valorant\/v3\/mmr\/ap\/pc\/nini%20luvr\/hilol$/);
  assert.equal((await fetchRank("fresh#0001", config, fetchImpl)).name, "Unranked");
  assert.deepEqual(await fetchRank("ghost#404", config, fetchImpl), {
    error: "No ranked data found",
  });
  assert.deepEqual(await fetchRank("not an id", config, fetchImpl), {
    error: "Not a Riot ID",
  });
});

test("a bad key stops everything; a rate limit pauses the batch", async () => {
  const bad = fakeApi({ "a/111": { status: 403 } });
  await assert.rejects(fetchRank("a#111", config, bad.fetchImpl), RankConfigError);
  const { fetchImpl } = fakeApi({
    "a/111": ranked(10, "Silver 2", 40),
    "b/222": { status: 429, headers: { "x-ratelimit-reset": "12" } },
  });
  const step = await rankBatch(["a#111", "b#222", "c#333"], 0, config, {
    fetchImpl,
    now: () => "t",
  });
  assert.equal(step.next, 1);
  assert.equal(step.retryAfter, 12);
  assert.equal(step.done, false);
  assert.deepEqual(step.updates["a#111"], {
    riotId: "a#111",
    tier: 10,
    name: "Silver 2",
    rr: 40,
    fetchedAt: "t",
  });
});

test("batches walk the roster and merged ranks drop removed players", async () => {
  const event = {
    teams: ["One", "", "Three"],
    rosters: [["A#111", "B#222"], [], ["a#111", "C#333"]],
  };
  const ids = rosterIds(event);
  assert.deepEqual(ids, ["A#111", "B#222", "C#333"]);
  const { fetchImpl } = fakeApi({});
  const step = await rankBatch(ids, 0, config, { batch: 2, fetchImpl, now: () => "t" });
  assert.equal(step.next, 2);
  const saved = mergeRanks(
    { ...emptyRanks, players: { "gone#999": { tier: 3 } } },
    step.updates,
    ids,
    "t",
  );
  assert.deepEqual(Object.keys(saved.players).sort(), ["a#111", "b#222"]);
  assert.throws(() => rankConfig({}), /HENRIK_API_KEY/);
  assert.deepEqual(rankConfig({ HENRIK_API_KEY: "k" }), { apiKey: "k", region: "ap" });
  assert.deepEqual(rankConfig({ HENRIKDEV_API_KEY: "d" }), { apiKey: "d", region: "ap" });
});

test("one network failure does not lose the batch or overwrite a known rank", async () => {
  const ids = ["first#111", "second#222", "third#333"];
  const { fetchImpl } = fakeApi({
    "first/111": ranked(10, "Silver 2", 40),
    "third/333": ranked(12, "Gold 1", 50),
  });
  const batch = await rankBatch(ids, 0, config, {
    fetchImpl: (url, options) => {
      assert.ok(options.signal instanceof AbortSignal);
      if (url.endsWith("/second/222")) throw new TypeError("Network failure");
      return fetchImpl(url, options);
    },
  });
  const previous = { tier: 9, name: "Silver 1" };
  const merged = mergeRanks({ players: { "second#222": previous } }, batch.updates, ids, "t");
  assert.equal(batch.done, true);
  assert.match(batch.updates["second#222"].error, /Could not reach/);
  assert.deepEqual(merged.players["second#222"], previous);
  assert.equal(merged.players["first#111"].tier, 10);
  assert.equal(merged.players["third#333"].tier, 12);
});
