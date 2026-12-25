import { ROSTER_MAX } from "./format.mjs";
// Reads team registrations from a Discord channel over the REST API with a
// bot token. Only messages with a ✅ reaction are treated as approved.
// Kept free of Next.js imports so it can be unit tested with a fake fetch.

const API = "https://discord.com/api/v10";
export const TICK = "✅";
const snowflake = /^\d{17,20}$/;

export class DiscordError extends Error {}

export function discordConfig(env = process.env) {
  const token = env.DISCORD_BOT_TOKEN?.trim();
  const channelId = env.DISCORD_CHANNEL_ID?.trim();
  if (!token || !channelId)
    throw new DiscordError(
      "Discord isn't set up. Add DISCORD_BOT_TOKEN and DISCORD_CHANNEL_ID to .env.local on the server and restart the app.",
    );
  if (!snowflake.test(channelId))
    throw new DiscordError("DISCORD_CHANNEL_ID must be a numeric channel ID.");
  const approvers = (env.DISCORD_APPROVER_IDS ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  if (!approvers.every((id) => snowflake.test(id)))
    throw new DiscordError(
      "DISCORD_APPROVER_IDS must be comma-separated numeric user IDs.",
    );
  return { token, channelId, approvers };
}

const statusMessages = {
  401: "Discord rejected the bot token. Check DISCORD_BOT_TOKEN.",
  403: "The bot can't read that channel. Give it View Channel and Read Message History there.",
  404: "Discord channel not found. Check DISCORD_CHANNEL_ID and that the bot is in the server.",
};

async function request(path, token, fetchImpl) {
  for (let attempt = 0; attempt < 4; attempt++) {
    let response;
    try {
      response = await fetchImpl(API + path, {
        headers: {
          Authorization: `Bot ${token}`,
          "User-Agent": "DiscordBot (https://discord.com, 1.0) TournamentSync",
        },
        signal: AbortSignal.timeout(10000),
        cache: "no-store",
      });
    } catch {
      throw new DiscordError("Could not reach Discord. Try again shortly.");
    }
    if (response.status === 429) {
      const body = await response.json().catch(() => ({}));
      const wait = Math.min(5, Number(body.retry_after) || 1);
      await new Promise((resolve) => setTimeout(resolve, wait * 1000));
      continue;
    }
    if (!response.ok)
      throw new DiscordError(
        statusMessages[response.status] ??
          `Discord returned an error (${response.status}).`,
      );
    return response.json();
  }
  throw new DiscordError(
    "Discord is rate limiting requests. Try again in a minute.",
  );
}

const labelSeparator = String.raw`\s*[:：=\-–—]\s*`;
const teamLabel = new RegExp(
  String.raw`^team\s*(?:name)?${labelSeparator}(.*)$`,
  "i",
);
const matesLabel = new RegExp(
  String.raw`^(?:team\s*mates?|members|players)${labelSeparator}(.*)$`,
  "i",
);
const ignLabel = new RegExp(
  String.raw`^(?:igns?|riot\s*ids?|in[\s-]?game\s*names?)${labelSeparator}(.*)$`,
  "i",
);
// Riot ID: game name (may contain spaces) + "#" + 3–5 letter/digit tagline.
const riotId =
  /(?<=^|[\s,;|/])([^\s,;|/#][^,;|/#\n]{0,30}?)\s*#\s*([\p{L}\p{N}]{3,5})(?![\p{L}\p{N}])/gu;

const stripMarkdown = (line) =>
  line
    .replace(/(^|[\s,:：])([*_]{1,2}|~~|`|\|\|)(\S(?:.*?\S)?)\2(?=[\s,:：;]|$)/g, "$1$3")
    .replace(/^>\s?/, "")
    .replace(/^\s*(?:[-•]|\d+[.)])\s+/, "")
    .trim();

/** Extracts Riot IDs ("name#TAG") from free text. */
export function riotIds(text) {
  const found = [];
  const seen = new Set();
  for (const [, name, tag] of text.matchAll(riotId)) {
    const id = `${name.trim()}#${tag}`;
    if (!seen.has(id.toLowerCase())) {
      seen.add(id.toLowerCase());
      found.push(id);
    }
  }
  return found;
}

/** Parses one registration message into a team. Never throws. */
export function parseRegistration(message) {
  const names = new Map(
    (message.mentions ?? []).map((user) => [
      user.id,
      user.global_name || user.username,
    ]),
  );
  const content = String(message.content ?? "")
    .replace(/<@!?(\d+)>/g, (_, id) => `@${names.get(id) ?? "user"}`)
    .replace(/<a?:\w+:\d+>|<[#@&]+\d+>|https?:\/\/\S+/g, " ");
  const lines = content.split(/\r?\n/).map(stripMarkdown).filter(Boolean);
  let name = "";
  let teammates = "";
  const ignLines = [];
  const loose = [];
  let inIgn = false;
  for (const line of lines) {
    let match;
    if ((match = line.match(ignLabel))) {
      inIgn = true;
      ignLines.push(match[1]);
    } else if ((match = line.match(matesLabel))) {
      inIgn = false;
      teammates = match[1].trim();
    } else if ((match = line.match(teamLabel))) {
      inIgn = false;
      name = match[1].trim();
    } else if (inIgn) ignLines.push(line);
    else loose.push(line);
  }
  const players = riotIds((ignLines.length ? ignLines : loose).join("\n"));
  const issues = [];
  if (!name) issues.push("No team name found");
  if (name.length > 40) issues.push("Team name is over 40 characters");
  if (!players.length) issues.push("No Riot IDs found");
  if (players.length > ROSTER_MAX)
    issues.push(`More than ${ROSTER_MAX} players`);
  return {
    id: message.id,
    name: name.slice(0, 40),
    players: players.slice(0, ROSTER_MAX),
    teammates,
    author: message.author?.global_name || message.author?.username || "",
    postedAt: message.timestamp ?? "",
    issues,
  };
}

function tickReaction(message) {
  return (message.reactions ?? []).find(
    (reaction) => reaction.emoji?.name === TICK && !reaction.emoji?.id,
  );
}

/**
 * Fetches up to `limit` recent messages and returns approved registrations
 * (oldest first) plus counts of what was skipped and why.
 */
export async function fetchRegistrations(
  config,
  { fetchImpl = fetch, limit = 500, includeMemberIds = false } = {},
) {
  const { token, channelId, approvers } = config;
  const channel = await request(`/channels/${channelId}`, token, fetchImpl);
  const messages = [];
  let before = "";
  while (messages.length <= limit) {
    const pageSize = Math.min(100, limit + 1 - messages.length);
    const page = await request(
      `/channels/${channelId}/messages?limit=${pageSize}${before && `&before=${before}`}`,
      token,
      fetchImpl,
    );
    messages.push(...page);
    if (page.length < pageSize || messages.length > limit) break;
    before = page.at(-1).id;
  }
  const truncated = messages.length > limit;
  if (truncated) messages.length = limit;
  const human = messages.filter(
    (m) => !m.author?.bot && (m.type === 0 || m.type === 19),
  );
  if (human.length && human.every((m) => !m.content))
    throw new DiscordError(
      "Discord returned messages without text. Turn on Message Content Intent for the bot in the Discord Developer Portal.",
    );
  let unapproved = 0;
  const teams = [];
  for (const message of human.reverse()) {
    const tick = tickReaction(message);
    let approved = Boolean(tick?.count);
    if (approved && approvers.length) {
      const users = await request(
        `/channels/${channelId}/messages/${message.id}/reactions/${encodeURIComponent(TICK)}?limit=100`,
        token,
        fetchImpl,
      );
      approved = users.some((user) => approvers.includes(user.id));
    }
    if (!approved) {
      unapproved++;
      continue;
    }
    const team = parseRegistration(message);
    // Messages without any registration fields are chatter, not entries.
    if (!team.name && !team.players.length) continue;
    if (includeMemberIds) {
      const teammateLines = message.content.split(/\r?\n/)
        .map(stripMarkdown).map((line) => line.match(matesLabel)).filter(Boolean);
      const mentions = new Set((message.mentions ?? []).filter((user) => !user.bot).map((user) => user.id));
      team.memberIds = teammateLines.length === 1
        ? Array.from(new Set(Array.from(teammateLines[0][1].matchAll(/<@!?(\d{17,20})>/g),
          ([, id]) => id).filter((id) => mentions.has(id))))
        : [];
    }
    team.url = channel.guild_id
      ? `https://discord.com/channels/${channel.guild_id}/${channelId}/${message.id}`
      : "";
    teams.push(team);
  }
  const seen = new Map();
  for (const team of teams) {
    const key = team.name.toLowerCase();
    if (!key) continue;
    const first = seen.get(key);
    if (!first) seen.set(key, team);
    else
      for (const item of [first, team])
        if (!item.issues.includes("Duplicate team name"))
          item.issues.push("Duplicate team name");
  }
  return {
    ...(includeMemberIds ? { guildId: channel.guild_id } : {}),
    channel: channel.name ? `#${channel.name}` : "channel",
    channelId,
    scanned: messages.length,
    truncated,
    oldestScannedId: messages.at(-1)?.id,
    approverMode: approvers.length > 0,
    unapproved,
    teams,
  };
}
