import "server-only";
import { readFile, mkdir, writeFile, rename, rm } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { defaultEvent, validateEvent } from "./event-schema";

function dataPath() {
  return path.join(
    process.env.TOURNAMENT_DATA_DIR || path.join(process.cwd(), "data"),
    "event.json",
  );
}

export async function readEvent() {
  try {
    return validateEvent(JSON.parse(await readFile(dataPath(), "utf8")));
  } catch (error) {
    if (error.code === "ENOENT") return structuredClone(defaultEvent);
    throw error;
  }
}

export async function writeEvent(input) {
  const event = validateEvent(input);
  const target = dataPath();
  await mkdir(path.dirname(target), { recursive: true });
  const temporary = `${target}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, JSON.stringify(event, null, 2), {
      encoding: "utf8",
      mode: 0o600,
    });
    await rename(temporary, target);
  } finally {
    await rm(temporary, { force: true });
  }
}
