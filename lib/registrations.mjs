// The saved Discord sign-up list: what the last fetch found, plus the admin's
// ticks and name fixes. Kept separate from the bracket, which only changes
// when a draw is saved. Pure functions so they can be unit tested.
import { MAX_SIZE } from "./bracket.mjs";

export const emptyRegistrations = {
  fetchedAt: "",
  channel: "",
  scanned: 0,
  truncated: false,
  approverMode: false,
  unapproved: 0,
  teams: [],
  selected: [],
  names: {},
};

/**
 * Combines a fresh fetch with the saved list. Ticks and name fixes carry over
 * for posts that are still approved; posts seen for the first time are ticked
 * (when they have a name); posts that lost their ✅ drop out.
 */
export function mergeFetch(saved, fetched, fetchedAt) {
  const known = new Set(saved.teams.map((team) => team.id));
  const sameChannel = fetched.channelId && saved.channelId === fetched.channelId;
  const oldest = fetched.oldestScannedId;
  const retained = fetched.truncated && /^\d+$/.test(oldest ?? "")
    ? saved.teams.filter((team) =>
        (sameChannel || (!saved.channelId && fetched.channelId && team.url?.split("/").at(-2) === fetched.channelId)) &&
        /^\d+$/.test(team.id) && BigInt(team.id) < BigInt(oldest),
      )
    : [];
  const teams = [...retained, ...fetched.teams];
  const present = new Set(teams.map((team) => team.id));
  const selected = saved.selected.filter((id) => present.has(id));
  for (const team of fetched.teams)
    if (!known.has(team.id) && team.name && selected.length < MAX_SIZE)
      selected.push(team.id);
  const names = Object.fromEntries(
    Object.entries(saved.names).filter(([id]) => present.has(id)),
  );
  return { ...fetched, teams, retainedCount: retained.length, fetchedAt, selected, names };
}

/** Validates ticks and name fixes from the admin page before saving them. */
export function applyChoices(saved, selected, names) {
  const ids = new Set(saved.teams.map((team) => team.id));
  if (
    !Array.isArray(selected) ||
    selected.length > MAX_SIZE ||
    !selected.every((id) => typeof id === "string" && ids.has(id)) ||
    new Set(selected).size !== selected.length
  )
    throw new Error("Invalid team selection.");
  if (
    !names ||
    typeof names !== "object" ||
    Array.isArray(names) ||
    !Object.entries(names).every(
      ([id, name]) => ids.has(id) && typeof name === "string" && name.length <= 40,
    )
  )
    throw new Error("Invalid team names.");
  return { ...saved, selected, names };
}
