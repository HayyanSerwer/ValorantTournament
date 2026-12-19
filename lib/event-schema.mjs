import { PLAYERS, ROSTER_MAX } from "./format.mjs";
import {
  fixturesFor,
  isBracketSize,
  MAX_SIZE,
  MIN_SIZE,
  emptyMatch,
  resolveBracket,
  updateMatch,
} from "./bracket.mjs";
export const defaultEvent = {
  title: "Paki Gang Tournament V3",
  dates: "25 Dec, final on 27 Dec",
  server: "To be announced",
  prize: "PKR 5,000 winner, PKR 3,000 runner-up",
  announcementTitle: "Getting ready for the first clash.",
  announcement:
    "Dates and registration details are being finalized. Check the Paki Gang Discord for announcements from the organizers.",
  teams: Array(8).fill(""),
  rosters: Array.from({ length: 8 }, () => []),
  matches: Object.fromEntries(
    fixturesFor(8).map((match) => [match.id, emptyMatch()]),
  ),
  byes: false,
  revision: 0,
};

const limits = {
  title: 60,
  dates: 100,
  server: 60,
  prize: 80,
  announcementTitle: 100,
  announcement: 1200,
};

export function validateEvent(input) {
  if (!input || typeof input !== "object")
    throw new Error("Invalid event details.");
  const event = {};
  for (const [field, max] of Object.entries(limits)) {
    const value = input[field];
    if (
      typeof value !== "string" ||
      !value.trim() ||
      value.trim().length > max
    ) {
      throw new Error(`${field} must contain between 1 and ${max} characters.`);
    }
    event[field] = value.trim();
  }
  if (!Array.isArray(input.teams) || !isBracketSize(input.teams.length))
    throw new Error(
      `The bracket needs ${MIN_SIZE} to ${MAX_SIZE} seeds, in a power of two.`,
    );
  const size = input.teams.length;
  event.teams = input.teams.map((team) => {
    if (typeof team !== "string" || team.trim().length > 40)
      throw new Error("Team names must be at most 40 characters.");
    return team.trim();
  });
  const names = event.teams.filter(Boolean).map((name) => name.toLowerCase());
  if (new Set(names).size !== names.length)
    throw new Error("Team names must be unique.");
  event.revision =
    Number.isSafeInteger(input.revision) && input.revision >= 0
      ? input.revision
      : 0;
  event.byes = input.byes === true;
  event.rosters = input.rosters ?? Array.from({ length: size }, () => []);
  if (!Array.isArray(event.rosters) || event.rosters.length !== size)
    throw new Error("Every seed needs a roster list.");
  const allPlayers = [];
  event.rosters = event.rosters.map((roster, index) => {
    if (!Array.isArray(roster) || roster.length > ROSTER_MAX)
      throw new Error(`Use up to ${PLAYERS} players and one substitute per team.`);
    if (roster.length && !event.teams[index])
      throw new Error("Name the team before adding members.");
    return roster.map((player) => {
      if (
        typeof player !== "string" ||
        !player.trim() ||
        player.trim().length > 80
      )
        throw new Error("Player names must contain 1–80 characters.");
      allPlayers.push(player.trim().toLowerCase());
      return player.trim();
    });
  });
  if (new Set(allPlayers).size !== allPlayers.length)
    throw new Error("A player cannot appear more than once in the tournament.");
  event.matches = Object.fromEntries(
    fixturesFor(size).map((match) => [match.id, emptyMatch()]),
  );
  for (const fixture of fixturesFor(size)) {
    const patch = input.matches?.[fixture.id] ?? emptyMatch();
    event.matches = updateMatch(event, fixture.id, patch).matches;
  }
  return event;
}
