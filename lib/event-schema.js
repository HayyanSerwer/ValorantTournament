export const defaultEvent = {
  title: "Community Clash",
  dates: "Dates to be announced",
  server: "To be announced",
  prize: "To be announced",
  announcementTitle: "Getting ready for the first clash.",
  announcement:
    "Dates and registration details are being finalized. Check the Paki Gang Discord for announcements from the organizers.",
  teams: Array(8).fill(""),
};

const limits = {
  title: 60,
  dates: 100,
  server: 60,
  prize: 80,
  announcementTitle: 100,
  announcement: 1200,
};

export function validateEvent(input) {
  if (!input || typeof input !== "object")
    throw new Error("Invalid event details.");
  const event = {};
  for (const [field, max] of Object.entries(limits)) {
    const value = input[field];
    if (
      typeof value !== "string" ||
      !value.trim() ||
      value.trim().length > max
    ) {
      throw new Error(`${field} must contain between 1 and ${max} characters.`);
    }
    event[field] = value.trim();
  }
  if (!Array.isArray(input.teams) || input.teams.length !== 8)
    throw new Error("Exactly eight team slots are required.");
  event.teams = input.teams.map((team) => {
    if (typeof team !== "string" || team.trim().length > 40)
      throw new Error("Team names must be at most 40 characters.");
    return team.trim();
  });
  const names = event.teams.filter(Boolean).map((name) => name.toLowerCase());
  if (new Set(names).size !== names.length)
    throw new Error("Team names must be unique.");
  return event;
}
