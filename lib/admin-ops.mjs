// Pure tournament edit operations shared by the admin UI (for previews and
// impact warnings) and the server action (which re-applies them under a lock).
import {
  fixtures,
  emptyMatch,
  resetDescendants,
  resolveBracket,
  updateMatch,
} from "./bracket.mjs";

export const identityOrder = () => Array.from({ length: 8 }, (_, i) => i);
const quarterfinals = fixtures.filter((f) => f.stage === "Quarterfinals");

export function isIdentityOrder(order) {
  return order.every((value, index) => value === index);
}

export function validateOrder(order) {
  if (
    !Array.isArray(order) ||
    order.length !== 8 ||
    !order.every(
      (value) => Number.isInteger(value) && value >= 0 && value < 8,
    ) ||
    new Set(order).size !== 8
  )
    throw new Error("Invalid seeding order.");
  return order;
}

/** Parses "3,1,2,..." from untrusted form input. */
export function parseOrder(value) {
  const text = String(value ?? "");
  if (!/^\d(,\d){7}$/.test(text)) throw new Error("Invalid seeding order.");
  return validateOrder(text.split(",").map(Number));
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
  for (const fixture of fixtures) {
    const match = resolveBracket(event).find((m) => m.id === fixture.id);
    if (match.status !== "pending" && !match.ready)
      resetMatch(event, fixture.id);
  }
  return event;
}

/**
 * Moves teams (with their rosters) so that new slot i holds the team that was
 * in slot order[i]. A quarterfinal keeps its result only when it still has
 * exactly the same two teams (an empty seed counts as "nobody"); if they
 * merely swapped sides the scores swap too. Any other quarterfinal, and
 * everything downstream, is reset. Schedules stay with the match.
 */
export function reseed(event, order) {
  validateOrder(order);
  const next = structuredClone(event);
  next.teams = order.map((from) => event.teams[from]);
  next.rosters = order.map((from) => [...event.rosters[from]]);
  for (const fixture of quarterfinals) {
    const [a, b] = fixture.sources.map((slot) => slot - 1);
    const [beforeA, beforeB] = [event.teams[a], event.teams[b]];
    const [afterA, afterB] = [next.teams[a], next.teams[b]];
    if (afterA === beforeA && afterB === beforeB) continue;
    if (afterA === beforeB && afterB === beforeA) {
      const state = next.matches[fixture.id];
      next.matches[fixture.id] = {
        ...state,
        scores: [state.scores[1], state.scores[0]],
      };
      continue;
    }
    resetMatch(next, fixture.id);
  }
  return settle(next);
}

function cleanRoster(roster) {
  if (!Array.isArray(roster)) throw new Error("Invalid member list.");
  return roster.map((player) => String(player).trim()).filter(Boolean);
}

/**
 * Creates, renames, updates members of, or (with an empty name) removes the
 * team in a slot. Renaming keeps results: the slot is the same entrant.
 * Removing a team resets its quarterfinal and later rounds.
 */
export function saveTeam(event, index, name, roster) {
  if (!Number.isInteger(index) || index < 0 || index > 7)
    throw new Error("Unknown team slot.");
  const next = structuredClone(event);
  next.teams[index] = String(name ?? "").trim();
  next.rosters[index] = cleanRoster(roster);
  if (!next.teams[index] && next.rosters[index].length)
    throw new Error("Name the team before adding members.");
  // Adding or removing an entrant changes who plays (or gets a bye).
  if (Boolean(next.teams[index]) !== Boolean(event.teams[index])) {
    const fixture = quarterfinals.find((f) => f.sources.includes(index + 1));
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

/** Replaces all eight seeds (e.g. from a Discord draw); clears every result. */
export function replaceTeams(event, entries) {
  if (!Array.isArray(entries) || entries.length !== 8)
    throw new Error("A draw needs exactly eight seeds.");
  const next = structuredClone(event);
  next.teams = entries.map((entry) => String(entry?.name ?? "").trim());
  next.rosters = entries.map((entry) => cleanRoster(entry?.roster ?? []));
  for (const fixture of fixtures)
    next.matches[fixture.id] = {
      ...emptyMatch(),
      scheduled: event.matches[fixture.id]?.scheduled || "",
    };
  next.byes = next.teams.filter(Boolean).length < 8;
  return next;
}

// Fill order spreads entrants so every quarterfinal gets a team before any
// gets a second one, alternating bracket halves (QF1, QF3, QF2, QF4).
const fillOrder = [0, 4, 2, 6, 1, 5, 3, 7];

/** Randomly pairs up to eight entries into seeds; extra seeds stay empty. */
export function randomDraw(entries, random = Math.random) {
  if (entries.length > 8) throw new Error("The bracket holds eight teams.");
  const pool = [...entries];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  const seeds = Array.from({ length: 8 }, () => ({ name: "", roster: [] }));
  pool.forEach((entry, index) => {
    seeds[fillOrder[index]] = entry;
  });
  return seeds;
}

export { updateMatch };

/** Matches that had a live or final result before and lost it after. */
export function clearedResults(before, after, except) {
  return fixtures
    .filter(
      (fixture) =>
        fixture.id !== except &&
        before.matches[fixture.id]?.status !== "pending" &&
        after.matches[fixture.id]?.status === "pending",
    )
    .map((fixture) => fixture.id);
}
