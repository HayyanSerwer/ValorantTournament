function discordText(value) {
  return value
    .replace(/\s+/g, " ")
    .trim()
    .replace(/([\\`*_~|<>\[\]])/g, "\\$1")
    .replace(/@/g, "@\u200b");
}

export function discordResultMessage(event, match) {
  if (!match.ready || match.bye || match.status !== "completed" || !match.winner)
    return null;

  const winnerSide = match.slots.indexOf(match.winner);
  const loserSide = 1 - winnerSide;
  const winner = discordText(event.teams[match.slots[winnerSide] - 1]);
  const loser = discordText(event.teams[match.slots[loserSide] - 1]);
  const score = `${match.scores[winnerSide]}–${match.scores[loserSide]}`;

  if (match.id === "GF") {
    return [
      `🏆 **${discordText(event.title)} — Champions**`,
      `**${winner}** win the tournament after defeating **${loser}** **${score}** in the grand final!`,
      "GGs to both teams, and thanks to everyone who played!",
    ].join("\n\n");
  }

  return [
    `🏆 **Match Result — ${match.stage} (${match.id})**`,
    `**${winner}** defeat **${loser}** **${score}** and advance to the next round!`,
    "GGs to both teams!",
  ].join("\n\n");
}
