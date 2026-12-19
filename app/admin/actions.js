"use server";
import { getSession } from "../../auth";
import { isAdminSession } from "../../lib/admin-policy";
import { mutateEvent } from "../../lib/event-store";
import { updateMatch } from "../../lib/bracket.mjs";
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

/** Reads approved (✅) registrations from the configured Discord channel. */
export async function fetchDiscordTeams() {
  if (!isAdminSession(await getSession()))
    return { error: "Admin access required. Please sign in again." };
  try {
    return await fetchRegistrations(discordConfig());
  } catch (error) {
    return {
      error:
        error instanceof DiscordError
          ? error.message
          : "Could not read the Discord channel.",
    };
  }
}
