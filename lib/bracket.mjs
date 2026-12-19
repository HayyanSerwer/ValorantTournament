// Single elimination for any power-of-two number of seeds (4 to 64). Fewer
// teams than seeds is fine: empty seeds become byes. Rounds are named from the
// final backwards, so an 8-seed bracket keeps the IDs QF1-4, SF1-2 and GF.
export const MIN_SIZE = 4;
export const MAX_SIZE = 64;

export const isBracketSize = (size) =>
  Number.isInteger(size) &&
  size >= MIN_SIZE &&
  size <= MAX_SIZE &&
  (size & (size - 1)) === 0;

/** Smallest bracket that seats `count` teams. */
export function sizeFor(count) {
  if (count > MAX_SIZE)
    throw new Error(`The bracket holds at most ${MAX_SIZE} teams.`);
  let size = MIN_SIZE;
  while (size < count) size *= 2;
  return size;
}

function roundInfo(fromEnd) {
  if (fromEnd === 0) return { stage: "Grand final", prefix: "GF" };
  if (fromEnd === 1) return { stage: "Semifinals", prefix: "SF" };
  if (fromEnd === 2) return { stage: "Quarterfinals", prefix: "QF" };
  const teams = 2 ** (fromEnd + 1);
  return { stage: `Round of ${teams}`, prefix: `R${teams}-` };
}

const built = new Map();
/** All matches of a `size`-seed bracket, earliest round first. */
export function fixturesFor(size) {
  if (!isBracketSize(size)) throw new Error("Invalid bracket size.");
  if (built.has(size)) return built.get(size);
  const rounds = Math.log2(size);
  const list = [];
  let previous = null;
  for (let round = 0; round < rounds; round += 1) {
    const { stage, prefix } = roundInfo(rounds - 1 - round);
    const count = size / 2 ** (round + 1);
    const current = Array.from({ length: count }, (_, index) => ({
      id: prefix === "GF" ? "GF" : `${prefix}${index + 1}`,
      stage,
      round,
      sources: previous
        ? [previous[index * 2].id, previous[index * 2 + 1].id]
        : [index * 2 + 1, index * 2 + 2],
      format: prefix === "GF" ? "BO3" : "BO1",
    }));
    list.push(...current);
    previous = current;
  }
  built.set(size, list);
  return list;
}

/** Stage names in play order, e.g. ["Quarterfinals", "Semifinals", "Grand final"]. */
export const stagesFor = (size) => [
  ...new Set(fixturesFor(size).map((fixture) => fixture.stage)),
];
export const fixturesOf = (event) => fixturesFor(event.teams.length);
export const emptyMatch = () => ({
  status: "pending",
  scores: [0, 0],
  scheduled: "",
});
// Slots are a seed/team number, a "QF1 winner" placeholder, or (when
// event.byes is on, i.e. registration closed) null for "nobody" (an empty seed or
// a match with no entrants). One null side makes a bye: the other team
// advances without a result. The final is never a bye.
export function resolveBracket(event) {
  const resolved = {};
  const byes = event.byes === true;
  return fixturesOf(event).map((fixture) => {
    const state = event.matches?.[fixture.id] || emptyMatch();
    const slots = fixture.sources.map((source) => {
      if (typeof source === "number")
        return byes && !event.teams[source - 1] ? null : source;
      const from = resolved[source];
      if (from.winner) return from.winner;
      return from.empty ? null : `${source} winner`;
    });
    const empty = slots.every((slot) => slot === null);
    const lone = slots.filter((slot) => typeof slot === "number");
    const bye =
      fixture.id !== "GF" && lone.length === 1 && slots.includes(null);
    const ready = slots.every(
      (slot) => typeof slot === "number" && Boolean(event.teams[slot - 1]),
    );
    const winner = bye
      ? lone[0]
      : state.status === "completed" && ready
        ? slots[state.scores[0] > state.scores[1] ? 0 : 1]
        : null;
    const match = { ...fixture, ...state, slots, ready, winner, bye, empty };
    resolved[fixture.id] = match;
    return match;
  });
}
export function resetDescendants(event, id) {
  for (const fixture of fixturesOf(event).filter((item) =>
    item.sources.includes(id),
  )) {
    event.matches[fixture.id] = {
      ...emptyMatch(),
      scheduled: event.matches[fixture.id]?.scheduled || "",
    };
    resetDescendants(event, fixture.id);
  }
}
export function updateMatch(event, id, patch) {
  const next = structuredClone(event);
  const before = resolveBracket(event).find((match) => match.id === id);
  if (!before) throw new Error("Unknown match.");
  if (!["pending", "live", "completed"].includes(patch.status))
    throw new Error("Invalid match status.");
  const target = before.format === "BO3" ? 2 : 1;
  if (
    !Array.isArray(patch.scores) ||
    patch.scores.length !== 2 ||
    !patch.scores.every(
      (score) => Number.isInteger(score) && score >= 0 && score <= target,
    )
  )
    throw new Error(`Enter map wins between 0 and ${target}.`);
  if (typeof patch.scheduled !== "string" || patch.scheduled.length > 80)
    throw new Error("Schedule must be at most 80 characters.");
  if (patch.status !== "pending" && before.bye)
    throw new Error("This is a bye; the team advances automatically.");
  if (patch.status !== "pending" && !before.ready)
    throw new Error(
      "Both teams must be confirmed and earlier matches completed first.",
    );
  if (
    patch.status === "completed" &&
    (Math.max(...patch.scores) !== target ||
      patch.scores[0] === patch.scores[1])
  )
    throw new Error(
      `A completed ${before.format} needs one winner with ${target} map win(s).`,
    );
  if (patch.status !== "completed" && Math.max(...patch.scores) >= target)
    throw new Error(
      "Mark the match completed when a team reaches the winning score.",
    );
  if (patch.status === "pending" && patch.scores.some(Boolean))
    throw new Error("Pending matches must have zero scores.");
  next.matches[id] = {
    status: patch.status,
    scores: patch.scores,
    scheduled: patch.scheduled.trim(),
  };
  const after = resolveBracket(next).find((match) => match.id === id);
  if (before.winner !== after.winner) resetDescendants(next, id);
  return next;
}
