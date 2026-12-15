import { readFile, mkdir, writeFile, rename, rm } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import lockfile from "proper-lockfile";

// Storage backend: Upstash Redis (REST) when configured, otherwise local files.
// Serverless hosts such as Vercel have no persistent disk, so they need Redis.
// Vercel's Upstash integration sets KV_REST_API_*; Upstash itself uses
// UPSTASH_REDIS_REST_*.
function redisConfig() {
  const url =
    process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || "";
  const token =
    process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || "";
  return url && token ? { url: url.replace(/\/$/, ""), token } : null;
}
export function storageBackend() {
  return redisConfig() ? "redis" : "file";
}
const redisKey = (name) => `tournament:${name}`;

async function redis(command) {
  const { url, token } = redisConfig();
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(command),
    cache: "no-store",
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body.error)
    throw new Error(`Storage error: ${body.error || response.status}`);
  return body.result;
}

// Atomic compare-and-set: write only if the stored value is still the one we
// read ("" stands for "missing"). Replaces the file lock for concurrent saves.
const compareAndSet = `
local current = redis.call('GET', KEYS[1])
if (current == false and ARGV[1] == '') or current == ARGV[1] then
  redis.call('SET', KEYS[1], ARGV[2])
  return 1
end
return 0`;

async function readRaw(name) {
  return redis(["GET", redisKey(name)]);
}
async function updateRedis(name, fallback, transform) {
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const raw = await readRaw(name);
    const result = await transform(
      raw == null ? structuredClone(fallback) : JSON.parse(raw),
    );
    const written = await redis([
      "EVAL",
      compareAndSet,
      "1",
      redisKey(name),
      raw ?? "",
      JSON.stringify(result),
    ]);
    if (written === 1) return result;
    await new Promise((resolve) =>
      setTimeout(resolve, 40 + Math.random() * 160),
    );
  }
  throw new Error("Storage is busy. Try again.");
}

export function dataDirectory() {
  return path.resolve(process.env.TOURNAMENT_DATA_DIR || "data");
}
export async function readJson(name, fallback) {
  if (redisConfig()) {
    const raw = await readRaw(name);
    return raw == null ? structuredClone(fallback) : JSON.parse(raw);
  }
  try {
    return JSON.parse(await readFile(path.join(dataDirectory(), name), "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return structuredClone(fallback);
    throw error;
  }
}
export async function updateJson(name, fallback, transform) {
  if (redisConfig()) return updateRedis(name, fallback, transform);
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
