// Pure tournament edit operations shared by the admin UI (for previews and
// impact warnings) and the server action (which re-applies them under a lock).
import {
  emptyMatch,
  fixturesFor,
  fixturesOf,
  isBracketSize,
  resetDescendants,
  resolveBracket,
  sizeFor,
  updateMatch,
} from "./bracket.mjs";

export const identityOrder = (size) => Array.from({ length: size }, (_, i) => i);
const firstRound = (event) => fixturesOf(event).filter((f) => f.round === 0);
const freshMatches = (size, keepFrom) =>
  Object.fromEntries(
    fixturesFor(size).map((fixture) => [
      fixture.id,
      { ...emptyMatch(), scheduled: keepFrom?.[fixture.id]?.scheduled || "" },
    ]),
  );

export function isIdentityOrder(order) {
  return order.every((value, index) => value === index);
}

export function validateOrder(order, size) {
  if (
    !Array.isArray(order) ||
    order.length !== size ||
    !order.every(
      (value) => Number.isInteger(value) && value >= 0 && value < size,
    ) ||
    new Set(order).size !== size
  )
    throw new Error("Invalid seeding order.");
  return order;
}

/** Parses "3,1,2,..." from untrusted form input. */
export function parseOrder(value, size) {
  const text = String(value ?? "");
  if (!/^\d{1,2}(,\d{1,2}){0,63}$/.test(text))
    throw new Error("Invalid seeding order.");
  return validateOrder(text.split(",").map(Number), size);
}

function resetMatch(event, id) {
  event.matches[id] = {
    ...emptyMatch(),
    scheduled: event.matches[id]?.scheduled || "",
  };
  resetDescendants(event, id);
}

/** Safety net: resets any started match that no longer has both teams. */
export function settle(event) {
  for (const fixture of fixturesOf(event)) {
    const match = resolveBracket(event).find((m) => m.id === fixture.id);
    if (match.status !== "pending" && !match.ready)
      resetMatch(event, fixture.id);
  }
  return event;
}

/**
 * Swaps positions a and b of a round in a seed list. A position is one side of
 * a match, counted from the top of the round. Each covers the 2^round seeds
 * that feed it, so the whole branch moves, not just the team that won it.
 */
export function swapPositions(list, round, a, b) {
  const span = 2 ** round;
  const next = [...list];
  for (let i = 0; i < span; i += 1)
    [next[a * span + i], next[b * span + i]] = [
      next[b * span + i],
      next[a * span + i],
    ];
  return next;
}

// Describes who meets whom in every match, ignoring sides. `entrant` names the
// team in a slot ("-" for nobody), so two matches share a key exactly when the
// same teams reach them through the same earlier matches.
function pairings(size, entrant) {
  const found = {};
  for (const { id, sources } of fixturesFor(size)) {
    const sides = sources.map((source) =>
      typeof source === "number" ? entrant(source - 1) : found[source].key,
    );
    found[id] = { sides, key: `(${[...sides].sort().join("|")})` };
  }
  return found;
}

/** For each match that survives a reseed: where it was, and if sides flipped. */
function carriedMatches(event, order) {
  const size = event.teams.length;
  const name = (slot) => (event.teams[slot] ? String(slot) : "-");
  const before = pairings(size, name);
  const after = pairings(size, (slot) => name(order[slot]));
  const origins = new Map(
    Object.entries(before).map(([id, { key }]) => [key, id]),
  );
  const carried = new Map();
  for (const [id, { key, sides }] of Object.entries(after)) {
    // Matches with nobody in them all look alike, so those never move.
    const from =
      before[id].key === key
        ? id
        : /\d/.test(key)
          ? origins.get(key)
          : undefined;
    if (from)
      carried.set(id, { from, flipped: before[from].sides[0] !== sides[0] });
  }
  return carried;
}

/**
 * Moves teams (with their rosters) so that new slot i holds the team that was
 * in slot order[i]. A match whose teams still meet the same way keeps its
 * result and schedule, even if it moved elsewhere in its round; if the sides
 * swapped, the scores swap too. Every other match is reset and keeps the
 * schedule of its place in the bracket.
 */
export function reseed(event, order) {
  validateOrder(order, event.teams.length);
  const next = structuredClone(event);
  next.teams = order.map((from) => event.teams[from]);
  next.rosters = order.map((from) => [...event.rosters[from]]);
  next.matches = freshMatches(event.teams.length, event.matches);
  for (const [id, { from, flipped }] of carriedMatches(event, order)) {
    const state = event.matches[from] || emptyMatch();
    const [first, second] = state.scores;
    next.matches[id] = {
      ...state,
      scores: flipped ? [second, first] : [first, second],
    };
  }
  return settle(next);
}

/** Matches (by their current ID) whose live or final result a reseed loses. */
export function reseedCleared(event, order) {
  const kept = new Set(
    [...carriedMatches(event, order).values()].map(({ from }) => from),
  );
  return fixturesOf(event)
    .map((fixture) => fixture.id)
    .filter(
      (id) =>
        !kept.has(id) &&
        (event.matches[id]?.status ?? "pending") !== "pending",
    );
}

function cleanRoster(roster) {
  if (!Array.isArray(roster)) throw new Error("Invalid member list.");
  return roster.map((player) => String(player).trim()).filter(Boolean);
}

/**
 * Creates, renames, updates members of, or (with an empty name) removes the
 * team in a slot. Renaming keeps results: the slot is the same entrant.
 * Removing a team resets its first-round match and later rounds.
 */
export function saveTeam(event, index, name, roster) {
  if (!Number.isInteger(index) || index < 0 || index >= event.teams.length)
    throw new Error("Unknown team slot.");
  const next = structuredClone(event);
  next.teams[index] = String(name ?? "").trim();
  next.rosters[index] = cleanRoster(roster);
  if (!next.teams[index] && next.rosters[index].length)
    throw new Error("Name the team before adding members.");
  // Adding or removing an entrant changes who plays (or gets a bye).
  if (Boolean(next.teams[index]) !== Boolean(event.teams[index])) {
    const fixture = firstRound(event).find((f) =>
      f.sources.includes(index + 1),
    );
    resetMatch(next, fixture.id);
  }
  return settle(next);
}

/** Turns "empty seeds are byes" on or off. */
export function setByes(event, on) {
  const next = structuredClone(event);
  next.byes = on === true;
  return settle(next);
}

/**
 * Replaces every seed (e.g. from a Discord draw) and clears every result. The
 * number of seeds sets the bracket size. Schedules survive only when the size
 * is unchanged, because match IDs mean different rounds at another size.
 */
export function replaceTeams(event, entries) {
  if (!Array.isArray(entries) || !isBracketSize(entries.length))
    throw new Error("Invalid draw: the seed count must fit a bracket.");
  const next = structuredClone(event);
  const size = entries.length;
  next.teams = entries.map((entry) => String(entry?.name ?? "").trim());
  next.rosters = entries.map((entry) => cleanRoster(entry?.roster ?? []));
  next.matches = freshMatches(
    size,
    size === event.teams.length ? event.matches : null,
  );
  next.byes = next.teams.filter(Boolean).length < size;
  return next;
}

/**
 * Grows or shrinks the bracket. Teams keep their seed numbers; shrinking needs
 * the removed seeds to be empty. Every result is cleared, since the rounds
 * themselves change.
 */
export function resizeBracket(event, size) {
  if (!isBracketSize(size)) throw new Error("Invalid bracket size.");
  if (size === event.teams.length) return structuredClone(event);
  const dropped = event.teams.slice(size).filter(Boolean);
  if (dropped.length)
    throw new Error(
      `Move or remove ${dropped.join(", ")} first: seeds above ${size} are dropped.`,
    );
  const next = structuredClone(event);
  const grow = (list, fill) =>
    Array.from({ length: size }, (_, i) => list[i] ?? fill());
  next.teams = grow(event.teams, () => "");
  next.rosters = grow(event.rosters, () => []);
  next.matches = freshMatches(size, null);
  return next;
}

// Bit-reversal order spreads entrants so every first-round match gets a team
// before any gets a second one, alternating bracket halves. For 8 seeds this
// is matches 1, 3, 2, 4.
function spreadOrder(matches) {
  const bits = Math.log2(matches);
  return Array.from({ length: matches }, (_, i) =>
    bits ? parseInt(i.toString(2).padStart(bits, "0").split("").reverse().join(""), 2) : 0,
  );
}

/** Randomly places entries into the smallest bracket that holds them. */
export function randomDraw(entries, random = Math.random) {
  const size = sizeFor(entries.length);
  const pool = [...entries];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const matchOrder = spreadOrder(size / 2);
  const fillOrder = [
    ...matchOrder.map((match) => match * 2),
    ...matchOrder.map((match) => match * 2 + 1),
  ];
  const seeds = Array.from({ length: size }, () => ({ name: "", roster: [] }));
  pool.forEach((entry, index) => {
    seeds[fillOrder[index]] = entry;
  });
  return seeds;
}

/**
 * First-round matches with an empty seed on both sides. With byes on, such a
 * match has nobody in it, so its next-round opponent walks through for free.
 */
export function emptyPairs(event) {
  if (!event.byes) return [];
  return firstRound(event)
    .filter((fixture) => fixture.sources.every((seed) => !event.teams[seed - 1]))
    .map((fixture) => fixture.id);
}

/**
 * A seeding order (as used by reseed) that gives every empty first-round match
 * a team, taken from the second slot of a full match. Donors are picked in
 * reverse draw order, the same matches a random draw would leave as byes, so
 * byes stay spread across the bracket. Returns the identity order when nothing
 * can or needs to move.
 */
export function balanceByes(teams) {
  const order = identityOrder(teams.length);
  const pairs = spreadOrder(teams.length / 2);
  const has = (slot) => Boolean(teams[order[slot]]);
  const donors = [...pairs]
    .reverse()
    .filter((pair) => has(pair * 2) && has(pair * 2 + 1));
  for (const pair of pairs) {
    if (has(pair * 2) || has(pair * 2 + 1)) continue;
    const donor = donors.shift();
    if (donor === undefined) break;
    [order[pair * 2], order[donor * 2 + 1]] = [order[donor * 2 + 1], order[pair * 2]];
  }
  return order;
}

export { updateMatch };

/** Matches that had a live or final result before and lost it after. */
export function clearedResults(before, after, except) {
  // A different bracket size rebuilds every round, so every result goes.
  const resized = after.teams.length !== before.teams.length;
  return fixturesOf(before)
    .filter(
      (fixture) =>
        fixture.id !== except &&
        before.matches[fixture.id]?.status !== "pending" &&
        (resized || after.matches[fixture.id]?.status === "pending"),
    )
    .map((fixture) => fixture.id);
}
