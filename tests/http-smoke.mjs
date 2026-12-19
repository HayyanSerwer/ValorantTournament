import assert from "node:assert/strict";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { createRequire } from "node:module";
import { setTimeout as delay } from "node:timers/promises";
import os from "node:os";
import path from "node:path";
import { provisionAdmin } from "../lib/admin-accounts.mjs";
import { updateJson } from "../lib/json-store.mjs";
import { emptyRanks, mergeRanks } from "../lib/ranks.mjs";
const require = createRequire(import.meta.url);
const {
  encodeReply,
} = require("next/dist/compiled/react-server-dom-webpack/client.edge");
const directory = await mkdtemp(path.join(os.tmpdir(), "pg-http-test-"));
process.env.TOURNAMENT_DATA_DIR = directory;
process.env.DATABASE_URL = "";
process.env.KV_REST_API_URL = "";
process.env.KV_REST_API_TOKEN = "";
process.env.UPSTASH_REDIS_REST_URL = "";
process.env.UPSTASH_REDIS_REST_TOKEN = "";
const password = randomBytes(24).toString("hex");
await provisionAdmin("smoke-admin", password);
const reservation = createServer();
await new Promise((resolve) => reservation.listen(0, "127.0.0.1", resolve));
const port = reservation.address().port;
await new Promise((resolve) => reservation.close(resolve));
const origin = `http://localhost:${port}`;
const server = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", "start", "-p", String(port)],
  {
    env: {
      ...process.env,
      AUTH_SECRET: randomBytes(32).toString("base64"),
      AUTH_URL: origin,
      // Never contact real Discord from tests, even if .env.local has a token.
      DISCORD_BOT_TOKEN: "smoke-test",
      DISCORD_CHANNEL_ID: "not-a-channel",
      // Never call the real rank API from tests.
      HENRIK_API_KEY: "",
      HENRIKDEV_API_KEY: "",
      EXPLORANT_EMAIL: "",
      EXPLORANT_PASSWORD: "",
      // Use the temporary file store, never a real Redis database.
      KV_REST_API_URL: "",
      DATABASE_URL: "",
      KV_REST_API_TOKEN: "",
      UPSTASH_REDIS_REST_URL: "",
      UPSTASH_REDIS_REST_TOKEN: "",
      NODE_ENV: "production",
    },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  },
);
const cookies = new Map();
async function request(url, options = {}, signedIn = true) {
  const headers = new Headers(options.headers);
  if (signedIn && cookies.size)
    headers.set(
      "Cookie",
      [...cookies].map(([key, value]) => `${key}=${value}`).join("; "),
    );
  const response = await fetch(origin + url, {
    ...options,
    headers,
    redirect: "manual",
  });
  if (signedIn)
    for (const cookie of response.headers.getSetCookie()) {
      const pair = cookie.split(";")[0],
        separator = pair.indexOf("=");
      cookies.set(pair.slice(0, separator), pair.slice(separator + 1));
    }
  return response;
}
const manifest = JSON.parse(
  await readFile(".next/server/server-reference-manifest.json", "utf8"),
);
const actionId = Object.entries(manifest.node).find(
  ([, action]) => action.exportedName === "saveEvent",
)[0];
async function callAction(name, args, signedIn = true) {
  const id = Object.entries(manifest.node).find(
    ([, action]) => action.exportedName === name,
  )[0];
  return (
    await request(
      "/admin",
      {
        method: "POST",
        headers: { "Next-Action": id, Origin: origin },
        body: await encodeReply(args),
      },
      signedIn,
    )
  ).text();
}
const fetchDiscord = (signedIn = true) =>
  callAction("fetchDiscordTeams", [], signedIn);
async function save(fields, signedIn = true) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields))
    form.set(key, String(value));
  return request(
    "/admin",
    {
      method: "POST",
      headers: { "Next-Action": actionId, Origin: origin },
      body: await encodeReply([null, form]),
    },
    signedIn,
  );
}
async function event() {
  return (await request("/api/tournament", {}, false)).json();
}
try {
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(new Error("Test server did not start.")),
      30000,
    );
    server.stdout.on("data", (chunk) => {
      if (chunk.toString().includes("Ready")) {
        clearTimeout(timeout);
        resolve();
      }
    });
    server.once("exit", (code) => {
      clearTimeout(timeout);
      reject(new Error(`Test server exited: ${code}`));
    });
  });
  assert.equal((await request("/", {}, false)).status, 200);
  const anonymous = await request("/admin", {}, false);
  assert.ok([303, 307].includes(anonymous.status));
  assert.ok(anonymous.headers.get("location").includes("/signin"));
  assert.equal(
    (await request("/api/tournament", { method: "POST" }, false)).status,
    405,
  );
  assert.match(
    await (await save({ kind: "details", revision: 0 }, false)).text(),
    /Admin access required/,
  );
  assert.match(
    await (
      await save({ kind: "seed", revision: 0, order: "1,0,2,3,4,5,6,7" }, false)
    ).text(),
    /Admin access required/,
  );
  assert.equal((await event()).revision, 0);
  assert.equal(
    (await request("/api/tournament?since=0", {}, false)).status,
    204,
    "unchanged polls skip the payload",
  );
  const csrf = await (await request("/api/auth/csrf")).json();
  const signedIn = await request("/api/auth/callback/credentials", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "X-Auth-Return-Redirect": "1",
      Origin: origin,
    },
    body: new URLSearchParams({
      csrfToken: csrf.csrfToken,
      username: "smoke-admin",
      password,
      callbackUrl: origin + "/admin",
    }),
  });
  assert.equal(signedIn.status, 200);
  assert.equal(
    (await (await request("/api/auth/session")).json()).user.isAdmin,
    true,
  );
  assert.equal((await request("/admin")).status, 200);
  for (let index = 0; index < 8; index++) {
    const team = {
      kind: "team",
      revision: index,
      slot: index,
      name: `Smoke team ${index + 1}`,
      roster: `Player${index}#TEST
Sub${index}#TEST`,
    };
    assert.match(await (await save(team)).text(), /Changes published/);
    if (index === 0)
      assert.match(
        await (await save(team)).text(),
        /Another admin saved first/,
      );
  }
  assert.match(
    await (await save({ kind: "team", revision: 8, slot: 0 })).text(),
    /Missing team name/,
  );
  let current = await event();
  assert.equal(current.revision, 8);
  assert.deepEqual(current.rosters[0], ["Player0#TEST", "Sub0#TEST"]);
  await delay(1100);
  const updatedPoll = await request("/api/tournament?since=0", {}, false);
  assert.equal(updatedPoll.status, 200);
  assert.equal((await updatedPoll.json()).revision, current.revision);
  assert.equal((await request("/api/tournament?since=8", {}, false)).status, 204);
  assert.equal((await request("/api/tournament?since=8&ranksSince=0", {}, false)).status, 204);
  const playerRank = { tier: 12, name: "Gold 1", rr: 50 };
  await updateJson("ranks.json", emptyRanks, (saved) =>
    mergeRanks(saved, { "player0#test": playerRank }, ["Player0#TEST"], "t"),
  );
  await delay(1100);
  const rankPoll = await request("/api/tournament?since=8&ranksSince=0", {}, false);
  assert.equal(rankPoll.status, 200);
  const rankedEvent = await rankPoll.json();
  assert.equal(rankedEvent.revision, 8);
  assert.deepEqual(rankedEvent.ranks, { revision: 1, players: { "player0#test": playerRank } });
  assert.equal((await request("/api/tournament?since=8&ranksSince=1", {}, false)).status, 204);
  assert.equal((await event()).ranks, undefined);
  for (const bad of ["0,0,1,2,3,4,5,6", "0,1,2,3,4,5,6", "x"])
    assert.match(
      await (await save({ kind: "seed", revision: 8, order: bad })).text(),
      /Invalid seeding/,
    );
  assert.equal((await event()).revision, 8, "rejected seeding is not stored");
  for (const [index, id] of [
    "QF1",
    "QF2",
    "QF3",
    "QF4",
    "SF1",
    "SF2",
    "GF",
  ].entries()) {
    const result = await save({
      kind: "match",
      revision: index + 8,
      matchId: id,
      status: "completed",
      score0: id === "GF" ? 2 : 1,
      score1: 0,
      scheduled: "19:00 CET",
    });
    assert.match(await result.text(), /Changes published/);
  }
  assert.equal((await event()).matches.GF.status, "completed");
  assert.match(
    await (await request("/", {}, false)).text(),
    /Tournament winner/,
  );
  // Swapping sides within QF4 keeps the whole bracket.
  assert.match(
    await (
      await save({ kind: "seed", revision: 15, order: "0,1,2,3,4,5,7,6" })
    ).text(),
    /Changes published/,
  );
  current = await event();
  assert.equal(current.teams[6], "Smoke team 8");
  assert.deepEqual(current.rosters[6], ["Player7#TEST", "Sub7#TEST"]);
  assert.equal(current.matches.GF.status, "completed");
  // Moving seed 2 into QF2 clears QF1, QF2, SF1 and the final only.
  await save({ kind: "seed", revision: 16, order: "0,2,1,3,4,5,6,7" });
  current = await event();
  assert.equal(current.teams[1], "Smoke team 3");
  assert.deepEqual(current.rosters[1], ["Player2#TEST", "Sub2#TEST"]);
  for (const id of ["QF1", "QF2", "SF1", "GF"])
    assert.equal(current.matches[id].status, "pending", id);
  for (const id of ["QF3", "QF4", "SF2"])
    assert.equal(current.matches[id].status, "completed", id);
  assert.equal(current.matches.QF1.scheduled, "19:00 CET");
  assert.match(
    await (
      await save({
        kind: "match",
        revision: 17,
        matchId: "SF1",
        status: "completed",
        score0: 1,
        score1: 0,
        scheduled: "",
      })
    ).text(),
    /Both teams must be confirmed/,
    "later rounds cannot be filled without results",
  );
  const result = (matchId, revision, score0 = 1, score1 = 0) =>
    save({
      kind: "match",
      revision,
      matchId,
      status: "completed",
      score0,
      score1,
      scheduled: "",
    });
  await result("QF1", 17);
  await result("QF2", 18);
  await result("SF1", 19);
  assert.equal((await event()).matches.SF1.status, "completed");
  await result("QF1", 20, 0, 1); // winner correction
  const adminHtml = await (await request("/admin")).text();
  assert.match(adminHtml, /Smoke team 3/);
  assert.match(adminHtml, /Quarterfinals/);
  const corrected = await event();
  assert.equal(corrected.revision, 21);
  assert.equal(corrected.matches.SF1.status, "pending");
  assert.equal(corrected.matches.GF.status, "pending");
  assert.equal(corrected.matches.SF2.status, "completed");
  // Discord import: action is admin-only and reports configuration problems.
  assert.match(await fetchDiscord(false), /Admin access required/);
  assert.match(await fetchDiscord(), /numeric channel ID/);
  // The saved sign-up list is admin-only, starts empty, and rejects unknown IDs.
  assert.match(await callAction("loadDiscordTeams", [], false), /Admin access required/);
  assert.match(
    await callAction("saveDiscordChoices", [[], {}], false),
    /Admin access required/,
  );
  assert.match(await callAction("loadDiscordTeams", []), /"fetchedAt":""/);
  // Rank fetching is admin-only and explains a missing API key.
  assert.match(await callAction("refreshRanks", [0], false), /Admin access required/);
  assert.match(await callAction("refreshRanks", [0]), /HENRIK_API_KEY/);
  // Each section is its own page, and the menu marks the current one.
  for (const [path, label] of [["/matches", "Matches"], ["/bracket", "Bracket"], ["/teams", "Teams"]]) {
    const page = await request(path, {}, false);
    assert.equal(page.status, 200, path);
    assert.match(await page.text(), new RegExp(`aria-current="page"[^>]*>${label}`));
  }
  // The hidden market page loads without Explorant set up and stays unindexed.
  const revv = await request("/revv");
  assert.equal(revv.status, 200);
  const revvHtml = await revv.text();
  assert.match(revvHtml, /Set EXPLORANT_EMAIL and EXPLORANT_PASSWORD/);
  assert.match(revvHtml, /noindex/);
  assert.match(
    await callAction("saveDiscordChoices", [["not-a-post"], {}]),
    /Invalid team selection/,
  );
  const drawn = Array.from({ length: 8 }, (_, i) =>
    [0, 4, 2, 6, 1].includes(i)
      ? { name: `Discord ${i}`, roster: [`D${i}#EUW`] }
      : { name: "", roster: [] },
  );
  for (const bad of ["not json", "[]", JSON.stringify([{ name: 1 }])])
    assert.match(
      await (await save({ kind: "import", revision: 21, seeds: bad })).text(),
      /Invalid draw|exactly eight/,
    );
  assert.match(
    await (
      await save({ kind: "import", revision: 21, seeds: JSON.stringify(drawn) })
    ).text(),
    /Changes published/,
  );
  let imported = await event();
  assert.equal(imported.byes, true);
  assert.deepEqual(imported.rosters[4], ["D4#EUW"]);
  assert.ok(
    Object.values(imported.matches).every((m) => m.status === "pending"),
  );
  assert.match(
    await (
      await save({
        kind: "match",
        revision: 22,
        matchId: "QF2",
        status: "completed",
        score0: 1,
        score1: 0,
        scheduled: "",
      })
    ).text(),
    /bye/,
  );
  await save({
    kind: "match",
    revision: 22,
    matchId: "SF2",
    status: "completed",
    score0: 1,
    score1: 0,
    scheduled: "",
  });
  assert.equal(
    (await event()).matches.SF2.status,
    "completed",
    "bye winners can play",
  );
  await save({ kind: "byes", revision: 23, byes: "off" });
  imported = await event();
  assert.equal(imported.byes, false);
  assert.equal(
    imported.matches.SF2.status,
    "pending",
    "byes off clears bye-fed results",
  );
  assert.match(await (await request("/", {}, false)).text(), /Discord 0/);
  // Brackets grow past eight: a 16-seed draw, then shrinking back.
  const sixteen = Array.from({ length: 16 }, (_, i) =>
    i < 11
      ? { name: `Big ${i}`, roster: [`B${i}#EUW`] }
      : { name: "", roster: [] },
  );
  assert.match(
    await (
      await save({ kind: "import", revision: 24, seeds: JSON.stringify(sixteen) })
    ).text(),
    /Changes published/,
  );
  const big = await event();
  assert.equal(big.teams.length, 16);
  assert.ok("R16-1" in big.matches);
  assert.match(await (await request("/", {}, false)).text(), /Round of 16/);
  assert.match(
    await (await save({ kind: "size", revision: 25, size: 8 })).text(),
    /seeds above 8 are dropped/,
  );
  assert.match(
    await (await save({ kind: "size", revision: 25, size: 32 })).text(),
    /Changes published/,
  );
  assert.equal((await event()).teams.length, 32);
  await provisionAdmin("smoke-admin", randomBytes(24).toString("hex"));
  assert.equal(
    (await (await request("/api/auth/session")).json()).user.isAdmin,
    false,
  );
  assert.match(
    await (await save({ kind: "details", revision: 26 })).text(),
    /Admin access required/,
  );
  console.log(
    "HTTP checks passed: public access, protected writes, credential login, admin page, live data, unchanged-poll 204, per-team saves, stale-save rejection, seeding validation, roster-preserving reseeds with targeted result clearing, winner advancement, corrections, Discord import auth/config, saved sign-up list, rank fetching, draws with byes, brackets beyond eight teams, resizing, and session revocation.",
  );
} finally {
  const stopped = new Promise((resolve) => server.once("exit", resolve));
  if (server.exitCode === null) {
    server.kill();
    await stopped;
  }
  await rm(directory, { recursive: true, force: true });
}
