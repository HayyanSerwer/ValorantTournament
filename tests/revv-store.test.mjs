import test from "node:test";
import assert from "node:assert/strict";
import {
  StoreConfigError,
  cleanStore,
  explorantConfig,
  fetchRevvStore,
  isStale,
  lastReset,
} from "../lib/revv-store.mjs";

const skin = (name, extra = {}) => ({
  id: 1,
  name,
  icon: "https://media.valorant-api.com/weaponskinlevels/abc/displayicon.png",
  price: 1775,
  tier: "Premium",
  tierIcon: "https://media.valorant-api.com/contenttiers/abc/displayicon.png",
  ...extra,
});

test("config needs a login and a numeric account", () => {
  assert.throws(() => explorantConfig({}), StoreConfigError);
  assert.deepEqual(explorantConfig({ EXPLORANT_EMAIL: "a@b.c", EXPLORANT_PASSWORD: "p" }), {
    email: "a@b.c",
    password: "p",
    accountId: "2868684",
  });
  assert.throws(
    () => explorantConfig({ EXPLORANT_EMAIL: "a", EXPLORANT_PASSWORD: "p", EXPLORANT_ACCOUNT_ID: "1/../x" }),
    StoreConfigError,
  );
});

test("a saved store goes stale at the next 00:00 UTC", () => {
  const now = Date.parse("2026-12-20T10:00:00Z");
  assert.equal(lastReset(now), Date.parse("2026-12-20T00:00:00Z"));
  assert.equal(isStale({ fetchedAt: "2026-12-20T00:15:00Z", store: {} }, now), false);
  assert.equal(isStale({ fetchedAt: "2026-12-19T23:59:00Z", store: {} }, now), true);
  assert.equal(isStale({ fetchedAt: "", store: null }, now), true);
  // A copy fetched in the first minutes after reset is fetched once more.
  const early = { fetchedAt: "2026-12-20T00:01:00Z", store: {} };
  assert.equal(isStale(early, Date.parse("2026-12-20T00:05:00Z")), false);
  assert.equal(isStale(early, Date.parse("2026-12-20T00:10:00Z")), true);
  assert.equal(isStale({ fetchedAt: "2026-12-20T00:10:30Z", store: {} }, now), false);
});

test("cleanStore keeps only the daily shop and safe icons", () => {
  const store = cleanStore({
    name: "revvness",
    vp: 9999,
    rp: 5,
    storeSkins: [skin("Sovereign Stinger"), skin("Evil", { icon: "javascript:alert(1)", price: "x" })],
    nightMarketSkins: [skin("Night")],
  });
  assert.deepEqual(Object.keys(store), ["player", "daily"]);
  assert.equal(store.daily.length, 2);
  assert.equal(store.daily[1].icon, null);
  assert.equal(store.daily[1].price, null);
  assert.equal(JSON.stringify(store).includes("9999"), false);
});

test("fetchRevvStore signs in, then reads the store with the token", async () => {
  const calls = [];
  const fakeFetch = async (url, init) => {
    calls.push({ url, init });
    const body = url.endsWith("/login")
      ? { success: true, data: { token: "t0k" } }
      : { success: true, data: { name: "revvness", storeSkins: [skin("Black.Market Classic")] } };
    return new Response(JSON.stringify(body), { status: 200 });
  };
  const store = await fetchRevvStore({ email: "e", password: "p", accountId: "42" }, fakeFetch);
  assert.equal(store.player, "revvness");
  assert.equal(store.daily[0].name, "Black.Market Classic");
  assert.match(calls[1].url, /accounts\/42\/store$/);
  assert.equal(calls[1].init.headers.Authorization, "Bearer t0k");
});

test("fetchRevvStore reports a rejected login", async () => {
  const fakeFetch = async () =>
    new Response(JSON.stringify({ success: false, message: "nope" }), { status: 422 });
  await assert.rejects(
    fetchRevvStore({ email: "e", password: "p", accountId: "1" }, fakeFetch),
    /rejected the login/,
  );
});
