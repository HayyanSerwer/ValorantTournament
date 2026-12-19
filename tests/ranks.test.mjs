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
    const path = decodeURIComponent(new URL(url).pathname);
    const key = path.split("/pc/")[1];
    const entry = table[path] ?? (key && table[key]) ?? { status: 404 };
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

test("a region miss resolves the account shard and retries the rank there", async () => {
  const { fetchImpl, calls } = fakeApi({
    "/valorant/v2/account/a/111": { body: { data: { region: "eu" } } },
    "/valorant/v3/mmr/eu/pc/a/111": ranked(12, "Gold 1", 50),
  });
  assert.deepEqual(await fetchRank("a#111", config, fetchImpl), { tier: 12, name: "Gold 1", rr: 50 });
  assert.deepEqual(calls.map(({ url }) => new URL(url).pathname), [
    "/valorant/v3/mmr/ap/pc/a/111",
    "/valorant/v2/account/a/111",
    "/valorant/v3/mmr/eu/pc/a/111",
  ]);
});

test("a rate limit during region resolution pauses rather than skipping a player", async () => {
  const { fetchImpl } = fakeApi({
    "/valorant/v2/account/a/111": {
      status: 429,
      headers: { "retry-after": "51", "x-ratelimit-reset": "12" },
    },
  });
  const result = await rankBatch(["a#111"], 0, config, { fetchImpl });
  assert.equal(result.retryAfter, 51);
  assert.equal(result.next, 0);
  assert.deepEqual(result.updates, {});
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
  assert.equal(saved.revision, 1);
  assert.equal(mergeRanks(saved, {}, ids, "t2").revision, 2);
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

test("teamRank averages starters and names the tier", async () => {
  const { teamRank, tierName } = await import("../lib/ranks.mjs");
  assert.equal(tierName(3), "Iron 1");
  assert.equal(tierName(14), "Gold 3");
  assert.equal(tierName(26), "Immortal 3");
  assert.equal(tierName(27), "Radiant");
  const ranks = {
    "a#1": { tier: 12 },
    "b#1": { tier: 15 },
    "c#1": { tier: 27 },
    "u#1": { tier: 0 },
  };
  // Gold 1 (12) and Platinum 1 (15) round to Gold 3 (14); the sub is ignored.
  assert.deepEqual(teamRank(["A#1", "B#1", "C#1"], ranks, 2), { tier: 14, name: "Gold 3", count: 2 });
  // Unranked and unknown players don't drag the average down.
  assert.deepEqual(teamRank(["A#1", "U#1"], ranks, 2), { tier: 12, name: "Gold 1", count: 1 });
  // With no ranked starter, the sub stands in.
  assert.deepEqual(teamRank(["U#1", "X#1", "C#1"], ranks, 2), { tier: 27, name: "Radiant", count: 1 });
  assert.equal(teamRank(["U#1"], ranks, 2), null);
});
