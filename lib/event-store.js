import "server-only";
import { readJson, updateJson } from "./json-store.mjs";
import { defaultEvent, validateEvent } from "./event-schema.mjs";
export async function readEvent() {
  return validateEvent(await readJson("event.json", defaultEvent));
}
export async function mutateEvent(revision, transform) {
  return updateJson("event.json", defaultEvent, async (stored) => {
    const current = validateEvent(stored);
    if (!Number.isSafeInteger(revision) || revision !== current.revision)
      throw Object.assign(
        new Error(
          "Another admin saved first. Load the latest version, then reapply your change.",
        ),
        { conflict: true },
      );
    const next = validateEvent(await transform(current));
    next.revision = current.revision + 1;
    return next;
  });
}
