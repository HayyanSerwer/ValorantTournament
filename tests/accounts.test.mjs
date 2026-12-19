import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { randomBytes } from "node:crypto";
import {
  provisionAdmin,
  authenticateAdmin,
  activeAdmin,
  removeAdmin,
  hashPassword,
  verifyPassword,
} from "../lib/admin-accounts.mjs";
import { updateJson, readJson } from "../lib/json-store.mjs";

test("accounts: hashing, authentication, rate limiting, revocation, and locked writes", async () => {
  for (const key of ["DATABASE_URL", "KV_REST_API_URL", "KV_REST_API_TOKEN", "UPSTASH_REDIS_REST_URL", "UPSTASH_REDIS_REST_TOKEN"]) delete process.env[key];
  const directory = await mkdtemp(path.join(os.tmpdir(), "pg-admin-test-"));
  process.env.TOURNAMENT_DATA_DIR = directory;
  const password = randomBytes(24).toString("hex");
  try {
    const first = await hashPassword(password),
      second = await hashPassword(password);
    assert.notEqual(first, second);
    assert.equal(await verifyPassword(password, first), true);
    assert.equal(await verifyPassword("incorrect-password", first), false);
    await provisionAdmin("organizer", password);
    const admin = await authenticateAdmin("ORGANIZER", password);
    assert.ok(admin?.id);
    assert.ok(await activeAdmin(admin.id, admin.version));
    assert.equal(await authenticateAdmin("missing", password), null);
    assert.equal(
      await authenticateAdmin("organizer", "incorrect-password"),
      null,
    );
    await provisionAdmin("organizer", password);
    assert.equal(await activeAdmin(admin.id, admin.version), null);
    await provisionAdmin("second-admin", password);
    await removeAdmin("second-admin");
    assert.equal(await authenticateAdmin("second-admin", password), null);
    await assert.rejects(removeAdmin("organizer"), /last account/);
    for (let count = 0; count < 10; count++)
      await authenticateAdmin("organizer", "incorrect-password");
    assert.equal(await authenticateAdmin("organizer", password), null);
    await Promise.all(
      Array.from({ length: 8 }, () =>
        updateJson("counter.json", { value: 0 }, (data) => ({
          value: data.value + 1,
        })),
      ),
    );
    assert.equal((await readJson("counter.json")).value, 8);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
