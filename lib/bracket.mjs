export const fixtures = [
  { id: "QF1", stage: "Quarterfinals", sources: [1, 2], format: "BO1" },
  { id: "QF2", stage: "Quarterfinals", sources: [3, 4], format: "BO1" },
  { id: "QF3", stage: "Quarterfinals", sources: [5, 6], format: "BO1" },
  { id: "QF4", stage: "Quarterfinals", sources: [7, 8], format: "BO1" },
  { id: "SF1", stage: "Semifinals", sources: ["QF1", "QF2"], format: "BO1" },
  { id: "SF2", stage: "Semifinals", sources: ["QF3", "QF4"], format: "BO1" },
  { id: "GF", stage: "Grand final", sources: ["SF1", "SF2"], format: "BO3" },
];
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
  return fixtures.map((fixture) => {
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
  for (const fixture of fixtures.filter((item) => item.sources.includes(id))) {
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
