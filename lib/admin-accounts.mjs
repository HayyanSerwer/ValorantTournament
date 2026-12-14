import {
  randomBytes,
  randomUUID,
  scrypt as scryptCallback,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import { readJson, updateJson } from "./json-store.mjs";
const scrypt = promisify(scryptCallback);
const options = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export function normalizeUsername(value) {
  if (typeof value !== "string" || !/^[a-zA-Z0-9._-]{3,40}$/.test(value.trim()))
    throw new Error(
      "Use 3–40 letters, numbers, dots, underscores, or hyphens for the username.",
    );
  return value.trim().toLowerCase();
}
export async function hashPassword(password) {
  if (
    typeof password !== "string" ||
    password.length < 12 ||
    password.length > 128
  )
    throw new Error("Use a password with 12–128 characters.");
  const salt = randomBytes(16).toString("hex");
  const hash = await scrypt(password, salt, 64, options);
  return `${salt}:${hash.toString("hex")}`;
}
export async function verifyPassword(password, stored) {
  if (typeof password !== "string" || password.length > 128) return false;
  const [salt, encoded] = (
    stored || `${"0".repeat(32)}:${"0".repeat(128)}`
  ).split(":");
  const actual = await scrypt(password, salt, 64, options);
  const expected = Buffer.from(encoded, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
export async function provisionAdmin(username, password) {
  username = normalizeUsername(username);
  const passwordHash = await hashPassword(password);
  await updateJson("admins.json", [], (accounts) => {
    const existing = accounts.find((account) => account.username === username);
    const account = {
      id: existing?.id || randomUUID(),
      username,
      passwordHash,
      version: randomUUID(),
    };
    return [...accounts.filter((item) => item.username !== username), account];
  });
}
export async function removeAdmin(username) {
  username = normalizeUsername(username);
  await updateJson("admins.json", [], (accounts) => {
    if (!accounts.some((account) => account.username === username))
      throw new Error("Admin not found.");
    if (accounts.length <= 1)
      throw new Error("Create another admin before removing the last account.");
    return accounts.filter((account) => account.username !== username);
  });
}
export async function activeAdmin(id, version) {
  return (
    (await readJson("admins.json", [])).find(
      (account) => account.id === id && account.version === version,
    ) || null
  );
}
export async function authenticateAdmin(username, password) {
  try {
    username = normalizeUsername(username);
  } catch {
    return null;
  }
  if (typeof password !== "string" || password.length > 128) return null;
  const now = Date.now();
  let allowed = false;
  await updateJson("login-attempts.json", { attempts: [] }, (state) => {
    const attempts = state.attempts.filter(
      (attempt) => now - attempt.at < 15 * 60 * 1000,
    );
    allowed =
      attempts.length < 200 &&
      attempts.filter((attempt) => attempt.username === username).length < 10;
    if (allowed) attempts.push({ username, at: now });
    return { attempts };
  });
  if (!allowed) return null;
  const account = (await readJson("admins.json", [])).find(
    (item) => item.username === username,
  );
  const valid = await verifyPassword(password, account?.passwordHash);
  if (!account || !valid) return null;
  await updateJson("login-attempts.json", { attempts: [] }, (state) => ({
    attempts: state.attempts.filter((attempt) => attempt.username !== username),
  }));
  return { id: account.id, name: account.username, version: account.version };
}
