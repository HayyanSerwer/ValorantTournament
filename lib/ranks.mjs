// Competitive ranks for every rostered Riot ID, read from the unofficial
// HenrikDev VALORANT API (tracker.gg has no public API). Icons come from the
// valorant-api.com asset CDN. Free of Next.js imports so it can be unit tested
// with a fake fetch.

const TIERS_UUID = "03621f52-342b-cf4e-4f86-9350a49c6d04";
const RANK_API = "https://api.henrikdev.xyz/valorant";
const REGIONS = new Set(["na", "eu", "ap", "kr", "br", "latam"]);
export const rankIcon = (tier) =>
  `https://media.valorant-api.com/competitivetiers/${TIERS_UUID}/${tier}/smallicon.png`;

export const emptyRanks = { revision: 0, updatedAt: "", players: {} };

/** "Name With Spaces#TAG" → { name, tag }, or null if it isn't a Riot ID. */
export function parseRiotId(value) {
  const match = /^(.{1,16})#([^#\s]{2,5})$/u.exec(String(value ?? "").trim());
  return match ? { name: match[1].trim(), tag: match[2] } : null;
}
export const rankKey = (riotId) => String(riotId).trim().toLowerCase();

// Competitive tiers 3-26 are Iron 1 to Immortal 3, three steps each; 27 is
// Radiant. Tiers 1 and 2 are unused.
const DIVISIONS = ["Iron", "Bronze", "Silver", "Gold", "Platinum", "Diamond", "Ascendant", "Immortal"];
export function tierName(tier) {
  if (tier >= 27) return "Radiant";
  if (tier < 3) return "Unranked";
  return `${DIVISIONS[Math.floor((tier - 3) / 3)]} ${((tier - 3) % 3) + 1}`;
}

/**
 * Average rank of a team's ranked players, rounded to the nearest tier.
 * Starters count first; the sub only counts when no starter has a rank.
 * Returns null when nobody on the roster has a rank.
 */
export function teamRank(roster, ranks, starters) {
  const tiers = (list) =>
    list
      .map((player) => ranks[rankKey(player)]?.tier)
      .filter((tier) => Number.isInteger(tier) && tier >= 3);
  let found = tiers(roster.slice(0, starters));
  if (!found.length) found = tiers(roster);
  if (!found.length) return null;
  const tier = Math.round(found.reduce((sum, t) => sum + t, 0) / found.length);
  return { tier, name: tierName(tier), count: found.length };
}

/** Every distinct Riot ID on a roster, in seed order. */
export function rosterIds(event) {
  const seen = new Map();
  event.rosters.forEach((roster, index) => {
    if (!event.teams[index]) return;
    for (const player of roster)
      if (!seen.has(rankKey(player))) seen.set(rankKey(player), player);
  });
  return [...seen.values()];
}

export class RankLimit extends Error {
  constructor(seconds) {
    super("Rate limited");
    this.retryAfter = seconds;
  }
}
export class RankConfigError extends Error {}

export function rankConfig(env = process.env) {
  // HENRIKDEV_API_KEY is accepted too, since both names are easy to reach for.
  const apiKey = env.HENRIK_API_KEY || env.HENRIKDEV_API_KEY || "";
  if (!apiKey)
    throw new RankConfigError(
      "Set HENRIK_API_KEY on the server to fetch ranks (free key at api.henrikdev.xyz/dashboard).",
    );
  return {
    apiKey,
    region: env.VALORANT_REGION?.trim().toLowerCase() || "ap",
  };
}

async function rankRequest(path, config, fetchImpl) {
  let response;
  try {
    response = await fetchImpl(`${RANK_API}${path}`, {
      headers: { Authorization: config.apiKey, Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    return null;
  }
  if (response.status === 429) {
    const retry = Number(response.headers.get("retry-after"));
    const reset = Number(response.headers.get("x-ratelimit-reset"));
    throw new RankLimit([retry, reset].find((wait) => Number.isFinite(wait) && wait > 0) ?? 30);
  }
  if (response.status === 401 || response.status === 403)
    throw new RankConfigError(
      "The HenrikDev API rejected HENRIK_API_KEY. Check the key on the server.",
    );
  return response;
}

/** Looks up one Riot ID, retrying in its account region on a miss. */
export async function fetchRank(riotId, config, fetchImpl = fetch) {
  const id = parseRiotId(riotId);
  if (!id) return { error: "Not a Riot ID" };
  const player = `${encodeURIComponent(id.name)}/${encodeURIComponent(id.tag)}`;
  const mmr = (region) => rankRequest(`/v3/mmr/${encodeURIComponent(region)}/pc/${player}`, config, fetchImpl);
  let response = await mmr(config.region);
  if (response?.status === 404) {
    const account = await rankRequest(`/v2/account/${player}`, config, fetchImpl);
    if (!account) return { error: "Could not reach the rank API" };
    if (account.status === 404) return { error: "No ranked data found" };
    if (!account.ok) return { error: `Account lookup failed (${account.status})` };
    const body = await account.json().catch(() => null);
    const region = body?.data?.region;
    if (!REGIONS.has(region)) return { error: "Could not determine account region" };
    if (region !== config.region) response = await mmr(region);
  }
  if (!response) return { error: "Could not reach the rank API" };
  if (response.status === 404) return { error: "No ranked data found" };
  if (!response.ok) return { error: `Lookup failed (${response.status})` };
  const body = await response.json().catch(() => null);
  const current = body?.data?.current;
  const tier = current?.tier?.id;
  if (!Number.isInteger(tier)) return { error: "Unexpected response" };
  return {
    tier,
    name: tier === 0 ? "Unranked" : String(current.tier.name || "Unranked"),
    rr: Number.isInteger(current.rr) ? current.rr : null,
  };
}

/**
 * Looks up the next `batch` players after `cursor` and returns the updates.
 * Stops early (with retryAfter) when rate limited, so the caller can wait and
 * continue from `next`.
 */
export async function rankBatch(
  ids,
  cursor,
  config,
  { batch = 3, fetchImpl = fetch, now = () => new Date().toISOString() } = {},
) {
  const updates = {};
  let next = cursor;
  let retryAfter = 0;
  while (next < ids.length && next < cursor + batch) {
    try {
      const result = await fetchRank(ids[next], config, fetchImpl);
      updates[rankKey(ids[next])] = { riotId: ids[next], ...result, fetchedAt: now() };
      next += 1;
    } catch (error) {
      if (error instanceof RankLimit) {
        retryAfter = error.retryAfter;
        break;
      }
      throw error;
    }
  }
  return { updates, next, total: ids.length, done: next >= ids.length, retryAfter };
}

/** Saved ranks plus a batch of updates. Players no longer rostered drop out. */
export function mergeRanks(saved, updates, ids, updatedAt) {
  const keep = new Set(ids.map(rankKey));
  const players = Object.fromEntries(
    Object.entries(saved.players).filter(([key]) => keep.has(key)),
  );
  for (const [key, rank] of Object.entries(updates)) {
    if (!keep.has(key)) continue;
    if (rank.error && Number.isInteger(players[key]?.tier)) continue;
    players[key] = rank;
  }
  return { revision: (saved.revision ?? 0) + 1, updatedAt, players };
}
