import { DiscordError } from "./discord.mjs";

const snowflake = /^\d{17,20}$/;
const textChannel = 0;
const categoryChannel = 4;
const referenceChannelId = "1584758957413630053";

export function matchChannelConfig(env = process.env) {
  const token = env.DISCORD_BOT_TOKEN?.trim();
  const categoryId = env.DISCORD_MATCH_CATEGORY_ID?.trim();
  if (!token) return null;
  if (categoryId && !snowflake.test(categoryId))
    throw new DiscordError("DISCORD_MATCH_CATEGORY_ID must be a numeric category ID.");
  return { token, categoryId };
}

const oneLine = (text) => text.replace(/\s+/gu, " ").trim();
const slug = (text) =>
  text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "") || "team";
const marker = (id) => `[valorant-tournament-match:${id}] `;

export function matchChannelDetails(event, match) {
  if (!match.ready || match.bye) return null;
  const [first, second] = match.slots.map((slot) => oneLine(event.teams[slot - 1]));
  return {
    name: `${match.id.toLowerCase()}-${slug(first)}-vs-${slug(second)}`.slice(0, 100).replace(/-$/, ""),
    topic: `${marker(match.id)}${match.stage} · ${first} vs ${second} · ${match.format}`,
  };
}

function discordRequest(token, fetchImpl) {
  return async function request(path, method = "GET", body) {
    let response;
    try {
      response = await fetchImpl(`https://discord.com/api/v10${path}`, {
        method,
        headers: {
          Authorization: `Bot ${token}`,
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        body: body && JSON.stringify(body),
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
    } catch {
      throw new DiscordError("Could not reach Discord. Refresh the channel status before retrying.");
    }
    if (response.status === 404) return null;
    if (response.status === 403)
      throw new DiscordError("The bot needs View Channel and Manage Channels in the match category.");
    if (response.status === 401)
      throw new DiscordError("Discord rejected the bot token. Check DISCORD_BOT_TOKEN.");
    if (response.status === 429)
      throw new DiscordError("Discord is rate limiting requests. Try again shortly.");
    if (!response.ok)
      throw new DiscordError(`Discord returned an error (${response.status}).`);
    return response.status === 204 ? {} : response.json();
  };
}

export async function resolveMatchChannelCategory(config, fetchImpl = fetch) {
  if (config.categoryId) return config;
  const request = discordRequest(config.token, fetchImpl);
  const reference = await request(`/channels/${referenceChannelId}`);
  if (!reference || !snowflake.test(reference.guild_id))
    throw new DiscordError("The bot could not find the existing match channel. Check its access or set DISCORD_MATCH_CATEGORY_ID.");

  const categoryId = reference.type === categoryChannel ? reference.id : reference.parent_id;
  if (!snowflake.test(categoryId))
    throw new DiscordError("The existing match channel is not inside a category. Move it into one or set DISCORD_MATCH_CATEGORY_ID.");
  return { ...config, categoryId, guildId: reference.guild_id };
}

export async function manageMatchChannel(config, matchId, operation, fetchImpl = fetch) {
  const request = discordRequest(config.token, fetchImpl);
  const category = await request(`/channels/${config.categoryId}`);
  if (category?.type !== categoryChannel || !snowflake.test(category.guild_id) ||
      (config.guildId && config.guildId !== category.guild_id))
    throw new DiscordError("Match category not found. Check DISCORD_MATCH_CATEGORY_ID and bot access.");

  const matches = (channel) =>
    channel?.type === textChannel && channel.parent_id === config.categoryId &&
    channel.topic?.startsWith(marker(matchId)) && snowflake.test(channel.id);
  const link = (channel) => ({
    id: channel.id,
    name: channel.name,
    url: `https://discord.com/channels/${category.guild_id}/${channel.id}`,
    previousMatchup: Boolean(operation.details && channel.topic !== operation.details.topic),
  });

  if (operation.kind === "delete") {
    if (typeof operation.channelId !== "string" || !snowflake.test(operation.channelId))
      throw new DiscordError("Invalid Discord channel.");
    const path = `/channels/${operation.channelId}`;
    const channel = await request(path);
    if (!channel) return { channel: null, message: "Channel is already gone." };
    if (!matches(channel) || channel.guild_id !== category.guild_id || channel.id !== operation.channelId)
      throw new DiscordError("That channel no longer belongs to this match. Refresh and check it in Discord.");
    await request(path, "DELETE");
    return { channel: null, message: "Discord channel deleted." };
  }

  const path = `/guilds/${category.guild_id}/channels`;
  const channels = await request(path);
  if (!Array.isArray(channels)) throw new DiscordError("Could not list match channels in Discord.");
  const existing = channels.filter(matches);
  if (existing.length > 1)
    throw new DiscordError("Multiple Discord channels are marked for this match. Check the category in Discord.");
  if (existing.length) return { channel: link(existing[0]) };
  if (operation.kind !== "create") return { channel: null };
  if (!operation.details) throw new DiscordError("Both teams must be known to add a channel.");
  if (!Array.isArray(category.permission_overwrites))
    throw new DiscordError("Could not verify the category's permissions. No channel was created.");

  const created = await request(path, "POST", {
    ...operation.details,
    type: textChannel,
    parent_id: config.categoryId,
    permission_overwrites: category.permission_overwrites,
  });
  if (!matches(created))
    throw new DiscordError("Could not verify the new Discord channel. Refresh before retrying.");
  return { channel: link(created), message: "Discord channel added." };
}
