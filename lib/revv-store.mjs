// revvness's VALORANT store, read from Explorant (app.explorant.space). Explorant
// has no public API, but its web app talks to a JSON backend: sign in with the
// organizer's account (revvness is linked to it, with their OK), then read the
// linked account's daily shop. Only skin names, prices and icons are kept:
// wallet balances, purchases and account details are never stored or shown.
// Free of Next.js imports so it can be unit tested with a fake fetch.

const API = "https://api.313131313.xyz/api/v1/";
const DAY = 86400000;

export const emptyRevvStore = { fetchedAt: "", failedAt: "", store: null };

export class StoreConfigError extends Error {}

export function explorantConfig(env = process.env) {
  const email = String(env.EXPLORANT_EMAIL || "").trim();
  const password = String(env.EXPLORANT_PASSWORD || "");
  const accountId = String(env.EXPLORANT_ACCOUNT_ID || "2868684").trim();
  if (!email || !password)
    throw new StoreConfigError(
      "Set EXPLORANT_EMAIL and EXPLORANT_PASSWORD on the server to load the market.",
    );
  if (!/^\d{1,12}$/.test(accountId))
    throw new StoreConfigError("EXPLORANT_ACCOUNT_ID must be a number.");
  return { email, password, accountId };
}

/** The daily shop rolls over at 00:00 UTC (05:00 in Pakistan). */
export function lastReset(now = Date.now()) {
  return Math.floor(now / DAY) * DAY;
}
export const nextReset = (now = Date.now()) => lastReset(now) + DAY;

// Explorant can take a few minutes after the reset to pick up the new shop
// from Riot, so a copy fetched in that window is fetched once more after it.
export const SETTLE = 10 * 60000;

export function isStale(saved, now = Date.now()) {
  const fetched = Date.parse(saved?.fetchedAt || "");
  if (!saved?.store || !Number.isFinite(fetched)) return true;
  const reset = lastReset(now);
  if (fetched < reset) return true;
  return fetched < reset + SETTLE && now >= reset + SETTLE;
}

const text = (value) => (typeof value === "string" ? value.trim() : "");
const number = (value) => {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
};
// Icons are only ever shown from the valorant-api.com asset CDN.
const icon = (value) =>
  typeof value === "string" &&
  /^https:\/\/media\.valorant-api\.com\/[\w./-]+$/.test(value)
    ? value
    : null;

/** Keeps only the daily shop, in a fixed shape. */
export function cleanStore(data) {
  const skins = Array.isArray(data?.storeSkins) ? data.storeSkins : [];
  return {
    player: text(data?.name),
    daily: skins.map((skin) => ({
      name: text(skin.name),
      icon: icon(skin.icon),
      price: number(skin.price),
      tier: text(skin.tier),
      tierIcon: icon(skin.tierIcon),
    })),
  };
}

async function call(path, init, fetchImpl) {
  const response = await fetchImpl(API + path, {
    ...init,
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      ...init.headers,
    },
    signal: AbortSignal.timeout(10000),
    cache: "no-store",
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || body?.success === false)
    throw new Error(
      response.status === 401 || response.status === 422
        ? "Explorant rejected the login. Check EXPLORANT_EMAIL and EXPLORANT_PASSWORD."
        : `Explorant answered ${response.status}.`,
    );
  return body?.data;
}

/** Signs in and reads the linked account's current store. */
export async function fetchRevvStore(config, fetchImpl = fetch) {
  const user = await call(
    "login",
    {
      method: "POST",
      body: JSON.stringify({ email: config.email, password: config.password }),
    },
    fetchImpl,
  );
  if (!user?.token) throw new Error("Explorant sign-in returned no session.");
  const data = await call(
    `accounts/${config.accountId}/store`,
    { headers: { Authorization: `Bearer ${user.token}` } },
    fetchImpl,
  );
  const store = cleanStore(data);
  if (!store.daily.length)
    throw new Error("Explorant returned an empty store.");
  return store;
}
