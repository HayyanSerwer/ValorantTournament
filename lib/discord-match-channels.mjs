import { DiscordError } from "./discord.mjs";
import { PLAYERS, ROSTER_MAX } from "./format.mjs";

const snowflake = /^\d{17,20}$/;
const textChannel = 0;
const categoryChannel = 4;
const referenceChannelId = "1584758957413630053";
const viewChannel = 1n << 10n;
const playerPermissions = (viewChannel | (1n << 11n) | (1n << 16n)).toString();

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

export function matchTeamMembers(event, match, registrations) {
  if (!match.ready || match.bye) throw new DiscordError("Both teams must be known to add a channel.");
  const normalize = (value) => oneLine(value).toLowerCase();
  const rosterKey = (values) => JSON.stringify(values.map(normalize).sort());
  const teams = match.slots.map((slot) => {
    const name = event.teams[slot - 1];
    const roster = event.rosters[slot - 1];
    const candidates = registrations.filter((entry) => normalize(entry.name) === normalize(name));
    const [entry] = candidates;
    if (candidates.length !== 1 || entry.issues.length || roster.length < PLAYERS ||
        roster.length > ROSTER_MAX || rosterKey(entry.players) !== rosterKey(roster) ||
        entry.memberIds?.length !== roster.length)
      throw new DiscordError(`Could not verify Discord players for ${name}. Check the approved registration and bracket roster.`);
    return { name, memberIds: entry.memberIds };
  });
  const ids = teams.flatMap((team) => team.memberIds);
  if (new Set(ids).size !== ids.length)
    throw new DiscordError("The two approved registrations must list distinct Discord players.");
  return teams;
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

async function verifiedTeamRoles(request, guildId, teams) {
  if (!Array.isArray(teams) || teams.length !== 2 || teams.some((team) =>
    typeof team?.name !== "string" || !oneLine(team.name) || !Array.isArray(team.memberIds) ||
    team.memberIds.length < PLAYERS || team.memberIds.length > ROSTER_MAX))
    throw new DiscordError("Could not verify the match's Discord teams.");
  const names = teams.map((team) => `Skirmish team · ${oneLine(team.name)}`);
  const memberIds = teams.flatMap((team) => team.memberIds);
  if (new Set(names.map((name) => name.toLowerCase())).size !== 2 ||
      new Set(memberIds).size !== memberIds.length ||
      memberIds.some((id) => typeof id !== "string" || !snowflake.test(id) || id === guildId))
    throw new DiscordError("Could not verify distinct Discord teams and players.");

  const guild = `/guilds/${guildId}`;
  const roles = await request(`${guild}/roles`);
  if (!Array.isArray(roles)) throw new DiscordError("Could not list Discord roles for this server.");
  const getMembers = async (ids) => {
    const members = await Promise.all(ids.map((id) => request(`${guild}/members/${id}`)));
    if (members.some((member, index) => member?.user?.id !== ids[index] || member.user.bot || !Array.isArray(member.roles)))
      throw new DiscordError("A registered player is not available in the Discord server.");
    return members;
  };
  const verified = await getMembers(memberIds);
  const membersById = new Map(verified.map((member) => [member.user.id, member]));
  const roleIds = [];

  for (const [index, team] of teams.entries()) {
    const name = names[index];
    const candidates = roles.filter((role) => role.name?.toLowerCase() === name.toLowerCase());
    if (candidates.length > 1) throw new DiscordError(`More than one Discord role is named ${name}.`);
    let [role] = candidates;
    const isNew = !role;
    const intendedMembers = team.memberIds.map((id) => membersById.get(id));
    if (role && intendedMembers.some((member) => !member.roles.includes(role.id)))
      throw new DiscordError(`${name} does not match the current roster. Check the role before reusing it.`);
    if (isNew) role = await request(`${guild}/roles`, "POST", { name, permissions: "0", mentionable: false, hoist: false });
    if (!role || !snowflake.test(role.id) || role.id === guildId || role.managed || role.permissions !== "0")
      throw new DiscordError(`${name} is not a dedicated team role with no server permissions.`);
    if (isNew) {
      for (const id of team.memberIds) {
        if (!(await request(`${guild}/members/${id}/roles/${role.id}`, "PUT")))
          throw new DiscordError(`Could not assign ${name} to the verified players.`);
      }
      if ((await getMembers(team.memberIds)).some((member) => !member.roles.includes(role.id)))
        throw new DiscordError(`Could not verify Discord role assignments for ${name}.`);
    }
    roleIds.push(role.id);
  }

  const counts = await request(`${guild}/roles/member-counts`);
  if (roleIds.some((id, index) => counts?.[id] !== teams[index].memberIds.length))
    throw new DiscordError("Could not verify that the Discord roles contain only the registered teams. Channel access was not changed.");
  return roleIds;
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
  const [existingChannel] = existing;
  const restrict = operation.kind === "restrict";
  if (existingChannel && !restrict) return { channel: link(existingChannel) };
  if (!restrict && operation.kind !== "create") return { channel: null };
  if (!operation.details) throw new DiscordError("Both teams must be known to add a channel.");
  if (restrict && (!existingChannel || existingChannel.topic !== operation.details.topic))
    throw new DiscordError("Could not find an existing channel for this exact matchup.");
  const teams = await operation.resolveTeams?.(category.guild_id);
  const roleIds = await verifiedTeamRoles(request, category.guild_id, teams);
  const overwrites = [
    { id: category.guild_id, type: 0, allow: "0", deny: viewChannel.toString() },
    ...roleIds.map((id) => ({ id, type: 0, allow: playerPermissions, deny: "0" })),
  ];

  const updated = restrict
    ? await request(`/channels/${existingChannel.id}`, "PATCH", { permission_overwrites: overwrites })
    : await request(path, "POST", {
      ...operation.details,
      type: textChannel,
      parent_id: config.categoryId,
      permission_overwrites: overwrites,
    });
  if (!matches(updated) || updated.permission_overwrites?.length !== overwrites.length ||
      !overwrites.every((expected) => updated.permission_overwrites.some((actual) =>
        Object.keys(expected).every((key) => actual[key] === expected[key]))))
    throw new DiscordError("Could not verify the channel's permissions. Check it in Discord before sharing it.");
  return { channel: link(updated), message: restrict ? "Discord channel restricted to the two team roles." : "Discord channel added." };
}
