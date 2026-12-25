import test from "node:test";
import assert from "node:assert/strict";
import { resolveBracket, updateMatch } from "../lib/bracket.mjs";
import { discordResultMessage } from "../lib/discord-result.mjs";
import { defaultEvent } from "../lib/event-schema.mjs";

const eventWithTeams = () => ({
  ...structuredClone(defaultEvent),
  teams: Array.from({ length: 8 }, (_, index) => `Team ${index + 1}`),
});
const matchOf = (event, id) => resolveBracket(event).find((match) => match.id === id);
const finish = (event, id, scores) =>
  updateMatch(event, id, { status: "completed", scores, scheduled: "" });

test("match result puts the winner and winning score first", () => {
  const event = finish(eventWithTeams(), "QF1", [0, 1]);
  assert.equal(
    discordResultMessage(event, matchOf(event, "QF1")),
    "🏆 **Match Result — Quarterfinals (QF1)**\n\n" +
      "**Team 2** defeat **Team 1** **1–0** and advance to the next round!\n\n" +
      "GGs to both teams!",
  );
});

test("grand final crowns the champion and escapes custom names", () => {
  let event = eventWithTeams();
  event.title = "Skirmish *V3*";
  event.teams[4] = "@everyone _Aces_";
  for (const id of ["QF1", "QF2", "QF3", "QF4", "SF1", "SF2"])
    event = finish(event, id, [1, 0]);
  event = finish(event, "GF", [1, 2]);
  assert.equal(
    discordResultMessage(event, matchOf(event, "GF")),
    "🏆 **Skirmish \\*V3\\* — Champions**\n\n" +
      "**@\u200beveryone \\_Aces\\_** win the tournament after defeating **Team 1** **2–1** in the grand final!\n\n" +
      "GGs to both teams, and thanks to everyone who played!",
  );
});

test("upcoming matches, live matches, and byes have no announcement", () => {
  const event = eventWithTeams();
  assert.equal(discordResultMessage(event, matchOf(event, "QF1")), null);
  const live = updateMatch(event, "QF1", { status: "live", scores: [0, 0], scheduled: "" });
  assert.equal(discordResultMessage(live, matchOf(live, "QF1")), null);
  event.byes = true;
  event.teams[1] = "";
  const bye = matchOf(event, "QF1");
  assert.equal(bye.bye, true);
  assert.equal(discordResultMessage(event, bye), null);
});
