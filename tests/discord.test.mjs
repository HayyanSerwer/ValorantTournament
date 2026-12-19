import test from "node:test";
import assert from "node:assert/strict";
import {
  discordConfig,
  fetchRegistrations,
  parseRegistration,
  riotIds,
} from "../lib/discord.mjs";

let next = 100000000000000000n;
const id = () => String(next++);
function message(content, { tick = 1, mentions = [], bot = false } = {}) {
  return {
    id: id(),
    type: 0,
    content,
    mentions,
    timestamp: "2026-12-13T21:53:00.000Z",
    author: { id: id(), username: "poster", bot },
    reactions: tick ? [{ emoji: { id: null, name: "✅" }, count: tick }] : [],
  };
}

// Formats copied from the registration channel.
const samples = [
  message(
    "Team Name: feminists\nTeammates: @dwdih <@111111111111111111>\nIGN: nini luvr#hilol , pdihf auntiez#hmu",
    {
      tick: 2,
      mentions: [{ id: "111111111111111111", username: "isa" }],
    },
  ),
  message(
    "Team Name: Placeholder\nTeammates: <@222222222222222222> <@333333333333333333>\nGHOUL#amigo  Luigi#peak",
  ),
  message(
    "Teamname : diddlers\nTeammates : @speedtermer @pistachio\nIGN : speedy#frag, pistaLAwista#chill",
  ),
  message(
    "TeamName: brutallymogu2death\nTeammates: @flipzy @GOAT\nIGN: Lybsster#BOINK NoLxve#101",
  ),
  message(
    "TeamName: Ballerinas\nTeammates: @Zap @tamatar khan\nIGN: ZAP#5032 GHO7T#7777",
  ),
];

test("parses every registration format from the channel", () => {
  const parsed = samples.map(parseRegistration);
  assert.deepEqual(
    parsed.map((team) => [team.name, team.players]),
    [
      ["feminists", ["nini luvr#hilol", "pdihf auntiez#hmu"]],
      ["Placeholder", ["GHOUL#amigo", "Luigi#peak"]],
      ["diddlers", ["speedy#frag", "pistaLAwista#chill"]],
      ["brutallymogu2death", ["Lybsster#BOINK", "NoLxve#101"]],
      ["Ballerinas", ["ZAP#5032", "GHO7T#7777"]],
    ],
  );
  assert.equal(parsed[0].teammates, "@dwdih @isa");
  assert.ok(parsed.every((team) => team.issues.length === 0));
});

test("handles markdown, multi-line IGN lists and reports problems", () => {
  const team = parseRegistration(
    message(
      "**Team Name:** Night Owls\nIGN:\n- Owl One#EU1\n- owl two # 777\nhttps://x.y/a#bc",
    ),
  );
  assert.equal(team.name, "Night Owls");
  assert.deepEqual(team.players, ["Owl One#EU1", "owl two#777"]);
  assert.deepEqual(parseRegistration(message("hello")).issues, [
    "No team name found",
    "No Riot IDs found",
  ]);
  assert.deepEqual(riotIds("a#12 b#123 c#12345, x#123456"), [
    "b#123",
    "c#12345",
  ]);
});

function fakeDiscord(messages, reactors = {}) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, auth: options.headers.Authorization });
    const path = new URL(url).pathname;
    let body;
    if (/reactions/.test(path)) body = reactors[path.split("/")[6]] ?? [];
    else if (/messages$/.test(path)) {
      const { searchParams } = new URL(url);
      const before = searchParams.get("before");
      body = [...messages].reverse()
        .filter((entry) => !before || BigInt(entry.id) < BigInt(before))
        .slice(0, Number(searchParams.get("limit")));
    }
    else
      body = {
        id: "999999999999999999",
        guild_id: "888888888888888888",
        name: "registrations",
      };
    return new Response(JSON.stringify(body), { status: 200 });
  };
  return { fetchImpl, calls };
}
const config = {
  token: "test-token",
  channelId: "999999999999999999",
  approvers: [],
};

test("formatting is removed without altering literal name punctuation", () => {
  const team = parseRegistration(message("**Team Name:** Pak_Gang~\n**IGN:** Foo_Bar#1234, `_Edge_#4321`"));
  assert.equal(team.name, "Pak_Gang~");
  assert.deepEqual(team.players, ["Foo_Bar#1234", "_Edge_#4321"]);
});

test("the scan limit only reports truncation when an older message exists", async () => {
  const posts = Array.from({ length: 3 }, (_, index) => message(`Team: T${index}\nIGN: Test#1234`));
  const exact = await fetchRegistrations(config, { ...fakeDiscord(posts.slice(1)), limit: 2 });
  const truncated = await fetchRegistrations(config, { ...fakeDiscord(posts), limit: 2 });
  assert.equal(exact.truncated, false);
  assert.equal(truncated.truncated, true);
  assert.equal(truncated.scanned, 2);
  assert.equal(truncated.oldestScannedId, posts[1].id);
  assert.deepEqual(truncated.teams.map((team) => team.id), posts.slice(1).map((post) => post.id));
});

test("imports only ✅ registrations, oldest first, and flags duplicates", async () => {
  const chatter = message("gl everyone");
  const unticked = message("Team Name: Late\nIGN: Late#123", { tick: 0 });
  const dupe = message("Team Name: FEMINISTS\nIGN: other#999");
  const bot = message("Team Name: Bot\nIGN: b#123", { bot: true });
  const { fetchImpl, calls } = fakeDiscord([
    ...samples,
    chatter,
    unticked,
    dupe,
    bot,
  ]);
  const result = await fetchRegistrations(config, { fetchImpl });
  assert.equal(result.channel, "#registrations");
  assert.deepEqual(
    result.teams.map((team) => team.name),
    [
      "feminists",
      "Placeholder",
      "diddlers",
      "brutallymogu2death",
      "Ballerinas",
      "FEMINISTS",
    ],
  );
  assert.equal(result.unapproved, 1, "unticked entry skipped; chatter ignored");
  assert.ok(result.teams[0].issues.includes("Duplicate team name"));
  assert.match(
    result.teams[0].url,
    /^https:\/\/discord\.com\/channels\/888888888888888888\/999999999999999999\/\d+$/,
  );
  assert.ok(calls.every((call) => call.auth === "Bot test-token"));
});

test("approver mode requires a ✅ from a listed organizer", async () => {
  const [a, b] = samples;
  const { fetchImpl } = fakeDiscord([a, b], {
    [a.id]: [{ id: "555555555555555555" }],
    [b.id]: [{ id: "123456789012345678" }],
  });
  const result = await fetchRegistrations(
    { ...config, approvers: ["123456789012345678"] },
    { fetchImpl },
  );
  assert.deepEqual(
    result.teams.map((team) => team.name),
    ["Placeholder"],
  );
  assert.equal(result.unapproved, 1);
});

test("explains missing intent, bad tokens and missing configuration", async () => {
  const empty = { ...message(""), content: "" };
  await assert.rejects(
    fetchRegistrations(config, { fetchImpl: fakeDiscord([empty]).fetchImpl }),
    /Message Content Intent/,
  );
  await assert.rejects(
    fetchRegistrations(config, {
      fetchImpl: async () => new Response("{}", { status: 401 }),
    }),
    /rejected the bot token/,
  );
  assert.throws(() => discordConfig({}), /isn't set up/);
  assert.throws(
    () => discordConfig({ DISCORD_BOT_TOKEN: "x", DISCORD_CHANNEL_ID: "abc" }),
    /numeric channel ID/,
  );
});
