import assert from "node:assert/strict";
import test from "node:test";
import { resolveBracket, updateMatch } from "../lib/bracket.mjs";
import { manageMatchChannel, matchChannelConfig, matchChannelDetails, matchTeamMembers, resolveMatchChannelCategory } from "../lib/discord-match-channels.mjs";
import { defaultEvent } from "../lib/event-schema.mjs";

const config = { token: "fake", categoryId: "111111111111111111" };
const referenceId = "1584758957413630053";
const guildId = "222222222222222222";
const channelId = "333333333333333333";
const manualId = "444444444444444444";
const memberIds = ["555555555555555555", "666666666666666666", "777777777777777777", "888888888888888888"];
const teams = [{ name: "Aces", memberIds: memberIds.slice(0, 2) }, { name: "Foxes", memberIds: memberIds.slice(2) }];
const roleIds = ["999999999999999991", "999999999999999992"];
const createOperation = { kind: "create", resolveTeams: async () => teams };
const category = {
  type: 4,
  guild_id: guildId,
  permission_overwrites: [{ id: guildId, type: 0, allow: "0", deny: "1024" }],
};
const details = { name: "sf1-aces-vs-foxes", topic: "[valorant-tournament-match:SF1] Semifinals · Aces vs Foxes · BO1" };
const managed = { id: channelId, guild_id: guildId, parent_id: config.categoryId, type: 0, ...details };
const manual = { ...managed, id: manualId, topic: "Existing match chat" };

function fakeDiscord(initial, { extraMember = false } = {}) {
  const calls = [];
  let channels = [...initial];
  const roles = [];
  const memberships = new Map(memberIds.map((id) => [id, []]));
  async function fetchImpl(url, options) {
    const path = new URL(url).pathname.replace("/api/v10", "");
    const method = options.method;
    const body = options.body ? JSON.parse(options.body) : undefined;
    calls.push({ path, method, body });
    if (path === `/channels/${config.categoryId}`) return Response.json(category);
    if (path === `/guilds/${guildId}/roles` && method === "GET") return Response.json(roles);
    if (path === `/guilds/${guildId}/roles` && method === "POST") {
      const role = { ...body, id: roleIds[roles.length], managed: false };
      roles.push(role);
      return Response.json(role);
    }
    if (path === `/guilds/${guildId}/roles/member-counts`) return Response.json(Object.fromEntries(
      roleIds.map((id, index) => [id, [...memberships.values()].filter((assigned) => assigned.includes(id)).length + Number(extraMember && index === 0)]),
    ));
    if (path.startsWith(`/guilds/${guildId}/members/`)) {
      const [, , , , id, , roleId] = path.split("/");
      if (method === "PUT") {
        memberships.get(id).push(roleId);
        return new Response(null, { status: 204 });
      }
      return Response.json({ user: { id }, roles: memberships.get(id) });
    }
    if (path === `/guilds/${guildId}/channels` && method === "GET") return Response.json(channels);
    if (path === `/guilds/${guildId}/channels` && method === "POST") {
      const channel = { ...body, id: channelId, guild_id: guildId };
      channels.push(channel);
      return Response.json(channel, { status: 201 });
    }
    const channel = channels.find((item) => path === `/channels/${item.id}`);
    if (!channel) return new Response(null, { status: 404 });
    if (method === "GET") return Response.json(channel);
    if (method === "PATCH") {
      Object.assign(channel, body);
      return Response.json(channel);
    }
    assert.equal(method, "DELETE");
    channels = channels.filter((item) => item.id !== channel.id);
    return new Response(null, { status: 204 });
  }
  return { calls, fetchImpl };
}

test("later-round channel details use the actual advancing teams", () => {
  let event = { ...defaultEvent, teams: ["Bye", "Aces", "Foxes", "Owls", "", "", "", ""] };
  const semifinal = () => resolveBracket(event).find((match) => match.id === "SF1");
  assert.equal(matchChannelDetails(event, semifinal()), null);
  event = updateMatch(event, "QF1", { status: "completed", scores: [0, 1], scheduled: "" });
  event = updateMatch(event, "QF2", { status: "completed", scores: [1, 0], scheduled: "" });
  assert.deepEqual(matchChannelDetails(event, semifinal()), details);
});

test("creates a channel for only the two verified team roles and reuses it on repeat requests", async () => {
  const { calls, fetchImpl } = fakeDiscord([manual]);
  const create = () => manageMatchChannel(config, "SF1", { ...createOperation, details }, fetchImpl);
  const first = await create();
  assert.equal(first.channel.url, `https://discord.com/channels/${guildId}/${channelId}`);
  assert.deepEqual((await create()).channel, first.channel);
  assert.deepEqual(calls.filter(({ method, path }) => method === "POST" && path.endsWith("/channels")), [{
    path: `/guilds/${guildId}/channels`, method: "POST",
    body: { ...details, type: 0, parent_id: config.categoryId, permission_overwrites: [
      { id: guildId, type: 0, allow: "0", deny: "1024" },
      ...roleIds.map((id) => ({ id, type: 0, allow: "68608", deny: "0" })),
    ] },
  }]);
  assert.deepEqual(calls.filter(({ method }) => method === "PUT").map(({ path }) => path),
    teams.flatMap((team, index) => team.memberIds.map((id) => `/guilds/${guildId}/members/${id}/roles/${roleIds[index]}`)));
});

test("uses the category of the existing match channel when only the token is configured", async () => {
  const { calls, fetchImpl: discord } = fakeDiscord([manual]);
  const fetchImpl = (url, options) => {
    if (new URL(url).pathname === `/api/v10/channels/${referenceId}`) {
      assert.equal(options.method, "GET");
      return Response.json({ ...manual, id: referenceId });
    }
    return discord(url, options);
  };
  const settings = matchChannelConfig({ DISCORD_BOT_TOKEN: "fake" });
  const resolved = await resolveMatchChannelCategory(settings, fetchImpl);
  const result = await manageMatchChannel(resolved, "SF1", { ...createOperation, details }, fetchImpl);
  assert.equal(result.channel.id, channelId);
  assert.equal(calls.find(({ method, path }) => method === "POST" && path.endsWith("/channels")).body.parent_id, config.categoryId);
});

test("accepts a category reference or explicit override and rejects an uncategorized reference", async () => {
  const settings = matchChannelConfig({ DISCORD_BOT_TOKEN: "fake" });
  assert.deepEqual(await resolveMatchChannelCategory(settings, async () =>
    Response.json({ ...category, id: referenceId })), { token: "fake", categoryId: referenceId, guildId });
  assert.equal(await resolveMatchChannelCategory(config, () => assert.fail("Override must not fetch the reference")), config);
  await assert.rejects(resolveMatchChannelCategory(settings, async () =>
    Response.json({ ...manual, parent_id: null })), /not inside a category/);
  await assert.rejects(resolveMatchChannelCategory(settings, async () =>
    new Response(null, { status: 404 })), /could not find the existing match channel/);
});

test("refuses manual, moved, and other-match channels and deletes only the selected managed channel", async () => {
  for (const unsafe of [manual, { ...managed, parent_id: manualId }, { ...managed, topic: details.topic.replace("SF1", "SF2") }]) {
    const { calls, fetchImpl } = fakeDiscord([unsafe]);
    await assert.rejects(manageMatchChannel(config, "SF1", { kind: "delete", channelId: unsafe.id }, fetchImpl), /no longer belongs/);
    assert.ok(calls.every(({ method }) => method !== "DELETE"));
  }
  const { fetchImpl } = fakeDiscord([manual, managed]);
  const remove = () => manageMatchChannel(config, "SF1", { kind: "delete", channelId }, fetchImpl);
  assert.equal((await remove()).message, "Discord channel deleted.");
  assert.equal((await remove()).message, "Channel is already gone.");
  assert.equal((await fetchImpl(`https://discord.com/api/v10/channels/${manualId}`, { method: "GET" })).status, 200);
});

test("does not create without verified players", async () => {
  assert.equal(matchChannelConfig({}), null);
  assert.throws(() => matchChannelConfig({ DISCORD_BOT_TOKEN: "fake", DISCORD_MATCH_CATEGORY_ID: "bad" }), /numeric category ID/);
  const { calls, fetchImpl } = fakeDiscord([]);
  await assert.rejects(manageMatchChannel(config, "SF1", { kind: "create", details }, fetchImpl), /verify the match's Discord teams/);
  assert.ok(calls.every(({ method }) => method !== "POST"));
});

test("resolves Discord members only when both approved rosters match unambiguously", () => {
  const event = { teams: ["Aces", "Foxes"], rosters: [["Alpha#123", "Beta#123"], ["Gamma#123", "Delta#123"]] };
  const match = { ready: true, slots: [1, 2] };
  const registrations = [
    { name: "aces", players: ["beta#123", "alpha#123"], memberIds: memberIds.slice(0, 2), issues: [] },
    { name: "Foxes", players: event.rosters[1], memberIds: memberIds.slice(2), issues: [] },
  ];
  assert.deepEqual(matchTeamMembers(event, match, registrations), teams);
  assert.throws(() => matchTeamMembers(event, match, [...registrations, registrations[1]]), /verify Discord players for Foxes/);
  assert.throws(() => matchTeamMembers({ ...event, rosters: [event.rosters[0], ["Gamma#123", "Other#123"]] }, match, registrations), /verify Discord players for Foxes/);
});

test("migrates only the exact existing matchup, and refuses roles with extra members", async () => {
  const operation = { ...createOperation, details, kind: "restrict" };
  const discord = fakeDiscord([{ ...managed }]);
  assert.equal((await manageMatchChannel(config, "SF1", operation, discord.fetchImpl)).channel.id, channelId);
  assert.equal((await manageMatchChannel(config, "SF1", operation, discord.fetchImpl)).channel.id, channelId);
  assert.equal(discord.calls.filter(({ method, path }) => method === "POST" && path.endsWith("/roles")).length, 2);
  assert.equal(discord.calls.find(({ method }) => method === "PATCH").body.permission_overwrites.length, 3);

  const unsafe = fakeDiscord([{ ...managed }], { extraMember: true });
  await assert.rejects(manageMatchChannel(config, "SF1", operation, unsafe.fetchImpl), /only the registered teams/);
  assert.ok(unsafe.calls.every(({ method }) => method !== "PATCH"));
  await assert.rejects(manageMatchChannel(config, "SF1", { ...operation, details: { ...details, topic: "changed" } }, discord.fetchImpl), /exact matchup/);
});
