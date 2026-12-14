"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "../../auth";
import { isAdminSession } from "../../lib/admin-policy";
import { validateEvent } from "../../lib/event-schema";
import { writeEvent } from "../../lib/event-store";

export async function saveEvent(previousState, formData) {
  const session = await getSession();
  if (!isAdminSession(session))
    return {
      error: true,
      message: "Admin access is required. Sign in with the organizer account.",
    };
  let event;
  try {
    event = validateEvent({
      ...Object.fromEntries(
        [
          "title",
          "dates",
          "server",
          "prize",
          "announcementTitle",
          "announcement",
        ].map((key) => [key, formData.get(key)]),
      ),
      teams: Array.from({ length: 8 }, (_, index) =>
        formData.get(`team-${index}`),
      ),
    });
  } catch (error) {
    return { error: true, message: error.message };
  }
  try {
    await writeEvent(event);
  } catch {
    return {
      error: true,
      message:
        "Changes could not be saved. Check that the server data directory is writable.",
    };
  }
  revalidatePath("/");
  revalidatePath("/admin");
  return { error: false, message: "Changes published to the tournament page." };
}
