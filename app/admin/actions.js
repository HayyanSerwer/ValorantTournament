"use server";
import { randomUUID } from "node:crypto";
import { getSession } from "../../auth";
import { isAdminSession } from "../../lib/admin-policy";
import { mutateEvent, readEvent } from "../../lib/event-store";
import { readJson, updateJson } from "../../lib/json-store.mjs";
import {
  applyChoices,
  emptyRegistrations,
  mergeFetch,
} from "../../lib/registrations.mjs";
import {
  RankConfigError,
  emptyRanks,
  mergeRanks,
  rankBatch,
  rankConfig,
  rosterIds,
} from "../../lib/ranks.mjs";
import { resolveBracket, updateMatch } from "../../lib/bracket.mjs";
import {
  parseOrder,
  replaceTeams,
  reseed,
  resizeBracket,
  saveTeam,
  setByes,
} from "../../lib/admin-ops.mjs";
import {
  DiscordError,
  discordConfig,
  fetchRegistrations,
} from "../../lib/discord.mjs";
import {
  manageMatchChannel,
  matchChannelConfig,
  matchChannelDetails,
  matchTeamMembers,
  resolveMatchChannelCategory,
} from "../../lib/discord-match-channels.mjs";

const detailKeys = [
  "title",
  "dates",
  "server",
  "prize",
  "announcementTitle",
  "announcement",
];

function apply(current, formData) {
  const kind = formData.get("kind");
  if (kind === "match")
    return updateMatch(current, String(formData.get("matchId")), {
      status: formData.get("status"),
      scores: [Number(formData.get("score0")), Number(formData.get("score1"))],
      scheduled: formData.get("scheduled"),
    });
  if (kind === "seed")
    return reseed(
      current,
      parseOrder(formData.get("order"), current.teams.length),
    );
  if (kind === "size")
    return resizeBracket(current, Number(formData.get("size")));
  if (kind === "team") {
    if (typeof formData.get("name") !== "string")
      throw new Error("Missing team name.");
    return saveTeam(
      current,
      Number(formData.get("slot")),
      formData.get("name"),
      String(formData.get("roster") ?? "").split("\n"),
    );
  }
  if (kind === "import") {
    let entries;
    try {
      entries = JSON.parse(String(formData.get("seeds")));
    } catch {
      throw new Error("Invalid draw.");
    }
    if (
      !Array.isArray(entries) ||
      !entries.every(
        (entry) =>
          entry &&
          typeof entry.name === "string" &&
          Array.isArray(entry.roster) &&
          entry.roster.every((player) => typeof player === "string"),
      )
    )
      throw new Error("Invalid draw.");
    return replaceTeams(current, entries);
  }
  if (kind === "byes") return setByes(current, formData.get("byes") === "on");
  if (kind === "details")
    return {
      ...current,
      ...Object.fromEntries(detailKeys.map((key) => [key, formData.get(key)])),
    };
  throw new Error("Unknown update.");
}

// Public pages are dynamic and poll /api/tournament, so no path revalidation is
// needed; skipping it avoids re-rendering the admin route on every save.
export async function saveEvent(previous, formData) {
  if (!isAdminSession(await getSession()))
    return {
      error: true,
      message: "Admin access required. Please sign in again.",
    };
  try {
    const event = await mutateEvent(
      Number(formData.get("revision")),
      (current) => apply(current, formData),
    );
    return { error: false, message: "Changes published.", event };
  } catch (error) {
    return {
      error: true,
      conflict: error.conflict === true,
      message: error.code
        ? "Unable to save. Check the server data directory and try again."
        : error.message,
    };
  }
}

const registrationsFile = "registrations.json";
const channelLocksFile = "discord-match-channel-locks.json";

export async function discordMatchChannel(matchId, kind, revision, channelId) {
  if (!isAdminSession(await getSession()))
    return { error: "Admin access required. Please sign in again." };
  if (!["load", "create", "delete"].includes(kind))
    return { error: "Invalid Discord channel action." };
  try {
    const settings = matchChannelConfig();
    if (!settings) return { unconfigured: true };
    const event = await readEvent();
    const match = resolveBracket(event).find((item) => item.id === matchId);
    if (!match) return { error: "Match not found. Reload the bracket and try again." };
    const details = matchChannelDetails(event, match);
    const operation = {
      kind, channelId, details,
      async resolveTeams(guildId) {
        const registrations = await fetchRegistrations(discordConfig(), { includeMemberIds: true });
        if (registrations.guildId !== guildId || registrations.truncated)
          throw new DiscordError("Could not verify the full Discord registration list for this server.");
        return matchTeamMembers(event, match, registrations.teams);
      },
    };
    if (kind === "create" && event.revision !== revision)
      return { error: "The bracket changed. Reload the latest version before adding a channel." };
    if (kind === "create" && !details)
      return { error: "Both teams must be known to add a channel." };
    const config = await resolveMatchChannelCategory(settings);
    if (kind === "load") return await manageMatchChannel(config, matchId, operation);

    const key = "discord-match-channel-mutation";
    const owner = randomUUID();
    await updateJson(channelLocksFile, {}, (locks) => {
      if (locks[key]?.until > Date.now())
        throw new DiscordError("Another admin is updating Discord match channels. Try again shortly.");
      return { ...locks, [key]: { owner, until: Date.now() + 120_000 } };
    });
    try {
      return await manageMatchChannel(config, matchId, operation);
    } finally {
      await updateJson(channelLocksFile, {}, (locks) => {
        if (locks[key]?.owner !== owner) return locks;
        const remaining = { ...locks };
        delete remaining[key];
        return remaining;
      }).catch(() => {});
    }
  } catch (error) {
    return {
      error: error instanceof DiscordError ? error.message : "Could not manage the Discord channel. Refresh before retrying.",
    };
  }
}

/** The saved sign-up list from the last fetch, with the admins' choices. */
export async function loadDiscordTeams() {
  if (!isAdminSession(await getSession()))
    return { error: "Admin access required. Please sign in again." };
  return readJson(registrationsFile, emptyRegistrations);
}

/**
 * Reads approved (✅) registrations from the configured Discord channel and
 * saves them, keeping earlier ticks and name fixes.
 */
export async function fetchDiscordTeams() {
  if (!isAdminSession(await getSession()))
    return { error: "Admin access required. Please sign in again." };
  let fetched;
  try {
    fetched = await fetchRegistrations(discordConfig());
  } catch (error) {
    return {
      error:
        error instanceof DiscordError
          ? error.message
          : "Could not read the Discord channel.",
    };
  }
  try {
    return await updateJson(registrationsFile, emptyRegistrations, (saved) =>
      mergeFetch(saved, fetched, new Date().toISOString()),
    );
  } catch {
    return { error: "Read Discord, but could not save the list. Try again." };
  }
}

/** Saves which teams are ticked and any corrected names. */
export async function saveDiscordChoices(selected, names) {
  if (!isAdminSession(await getSession()))
    return { error: "Admin access required. Please sign in again." };
  try {
    await updateJson(registrationsFile, emptyRegistrations, (saved) =>
      applyChoices(saved, selected, names),
    );
    return { ok: true };
  } catch (error) {
    return { error: error.message || "Could not save your choices." };
  }
}

/**
 * Fetches competitive ranks for the next few rostered players and saves them.
 * The admin page calls this repeatedly, passing back `next`, until `done`.
 */
export async function refreshRanks(cursor) {
  if (!isAdminSession(await getSession()))
    return { error: "Admin access required. Please sign in again." };
  try {
    const config = rankConfig();
    const ids = rosterIds(await readEvent());
    const start = Number.isInteger(cursor) && cursor >= 0 ? cursor : 0;
    const result = await rankBatch(ids, start, config);
    await updateJson("ranks.json", emptyRanks, (saved) =>
      mergeRanks(saved, result.updates, ids, new Date().toISOString()),
    );
    return {
      next: result.next,
      total: result.total,
      done: result.done,
      retryAfter: result.retryAfter,
      failed: Object.values(result.updates).filter((rank) => rank.error).length,
    };
  } catch (error) {
    return {
      error:
        error instanceof RankConfigError
          ? error.message
          : "Could not fetch ranks right now. Try again.",
    };
  }
}
