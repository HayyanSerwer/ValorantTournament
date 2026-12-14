import { readFile, mkdir, writeFile, rename, rm } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import lockfile from "proper-lockfile";

export function dataDirectory() {
  return path.resolve(process.env.TOURNAMENT_DATA_DIR || "data");
}
export async function readJson(name, fallback) {
  try {
    return JSON.parse(await readFile(path.join(dataDirectory(), name), "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return structuredClone(fallback);
    throw error;
  }
}
export async function updateJson(name, fallback, transform) {
  const directory = dataDirectory();
  await mkdir(directory, { recursive: true });
  const target = path.join(directory, name);
  const release = await lockfile.lock(target, {
    realpath: false,
    retries: { retries: 12, minTimeout: 40, maxTimeout: 200 },
    stale: 30000,
  });
  const temporary = `${target}.${randomUUID()}.tmp`;
  try {
    const result = await transform(await readJson(name, fallback));
    await writeFile(temporary, JSON.stringify(result, null, 2), {
      mode: 0o600,
    });
    await rename(temporary, target);
    return result;
  } finally {
    await rm(temporary, { force: true });
    await release();
  }
}
