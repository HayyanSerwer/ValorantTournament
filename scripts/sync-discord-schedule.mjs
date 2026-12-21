import { readFile } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { neon } from "@neondatabase/serverless";

const website = "https://valoranttournament.vercel.app/api/tournament";
const options = ["1️⃣", "2️⃣"];
const windowStart = Date.parse("2026-12-25T19:00:00+05:00") / 1000;
const windowEnd = Date.parse("2026-12-26T00:00:00+05:00") / 1000;

export function agreedTime(poll, votes, now = Date.now() / 1000) {
  if (new Set(poll.teams.flat()).size !== 4 || poll.teams.some(team => team.length !== 2)) return null;
  if (poll.teams.flat().some(id => votes.get("❌")?.has(id))) return null;
  const agreed = options.map((emoji, index) => ({ time: poll.times[index], voters: votes.get(emoji) }));
  return agreed.filter(({ time, voters }) =>
    Number.isSafeInteger(time) && time > now && time >= windowStart && time + 600 <= windowEnd &&
    poll.teams.every(team => team.some(id => voters?.has(id))),
  ).map(({ time }) => time).sort((first, second) => first - second)[0] ?? null;
}

export function updateSchedules(event, decisions) {
  const next = structuredClone(event);
  const booked = [];
  for (const { poll, time } of decisions) {
    if (!/^R32-(?:[1-9]|1[0-6])$/.test(poll.matchId)) continue;
    const pair = Number(poll.matchId.slice(4));
    if (!isDeepStrictEqual(poll.slots, [pair * 2 - 1, pair * 2])) continue;
    if (!poll.slots.every((slot, index) => event.teams[slot - 1] === poll.names[index] &&
      isDeepStrictEqual(event.rosters[slot - 1], poll.rosters[index]))) continue;
    const match = next.matches[poll.matchId];
    if (!match || match.status !== "pending" || match.scheduled) continue;
    const formatter = new Intl.DateTimeFormat("en-US", {timeZone: "Asia/Karachi", hour: "numeric", minute: "2-digit", hour12: true});
    const clock = stamp => formatter.format(stamp * 1000).replace(/\s+/gu, " ");
    match.scheduled = `Fri, Dec 25 · ${clock(time)}–${clock(time + 600)} PKT`;
    booked.push(poll.matchId);
  }
  if (booked.length) next.revision += 1;
  return { next, booked };
}

async function discord(path, token) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const response = await fetch(`https://discord.com/api/v10${path}`, {
      headers: { Authorization: `Bot ${token}` }, signal: AbortSignal.timeout(10000),
    });
    if (response.status === 429) {
      const { retry_after: wait } = await response.json();
      await delay(((Number(wait) || 1) + 0.1) * 1000);
      continue;
    }
    if (!response.ok) throw new Error(`Discord request failed (HTTP ${response.status}).`);
    return response.json();
  }
  throw new Error("Discord rate-limit retries exhausted.");
}

async function main() {
  const apply = process.argv.includes("--apply");
  const token = process.env.DISCORD_BOT_TOKEN?.trim();
  if (!token) throw new Error("DISCORD_BOT_TOKEN is required.");
  const database = process.env.DISCORD_SCHEDULE_DATABASE_URL;
  if (apply && !database) throw new Error("Live sync requires DISCORD_SCHEDULE_DATABASE_URL.");
  const polls = JSON.parse(await readFile(new URL("../data/discord-schedule.json", import.meta.url), "utf8"));
  const bot = await discord("/users/@me", token);
  const decisions = [];
  for (const poll of polls) {
    const route = `/channels/${poll.channelId}/messages/${poll.messageId}`;
    const message = await discord(route, token);
    if (message.author.id !== bot.id || message.content !== poll.content) throw new Error(`Poll changed for ${poll.matchId}; verify the poll mapping.`);
    const votes = new Map();
    for (const emoji of [...options, "❌"]) {
      if (!message.reactions?.some(reaction => !reaction.emoji.id && reaction.emoji.name === emoji && reaction.count > Number(reaction.me))) continue;
      const users = await discord(`${route}/reactions/${encodeURIComponent(emoji)}?limit=100`, token);
      if (users.length === 100) throw new Error(`Too many votes to check for ${poll.matchId}.`);
      votes.set(emoji, new Set(users.filter(user => !user.bot).map(user => user.id)));
    }
    const time = agreedTime(poll, votes);
    if (time !== null) decisions.push({ poll, time });
  }
  console.log(`Checked ${polls.length} polls; ${decisions.length} matchup(s) agreed.`);
  if (!decisions.length) return;
  const response = await fetch(website, { cache: "no-store", signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error(`Could not read the public schedule (HTTP ${response.status}).`);
  const live = await response.json();
  const preview = updateSchedules(live, decisions);
  if (!preview.booked.length) return;
  if (!apply) {
    for (const id of preview.booked) console.log(`${id}: ${preview.next.matches[id].scheduled}`);
    return;
  }
  const sql = neon(database);
  const [stored] = await sql`SELECT value, version FROM tournament_store WHERE name = 'event.json'`;
  if (!stored || !["teams", "rosters", "matches", "revision"].every(key => isDeepStrictEqual(stored.value[key], live[key]))) {
    throw new Error("Database does not match the live bracket. No changes written.");
  }
  const { next, booked } = updateSchedules(stored.value, decisions);
  const result = await sql`UPDATE tournament_store SET value = ${JSON.stringify(next)}::jsonb, version = version + 1 WHERE name = 'event.json' AND version = ${stored.version} RETURNING name`;
  if (result.length !== 1) throw new Error("An organizer saved first; retry the sync.");
  console.log(`Saved ${booked.join(", ")}.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    console.error(process.argv.includes("--apply") && error.name === "NeonDbError" ? "Production database request failed." : error.message);
    process.exitCode = 1;
  });
}
