import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { appendFile, readFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import env from "@next/env";
import { storageBackend } from "../lib/json-store.mjs";
import {
  provisionAdmin,
  removeAdmin,
  normalizeUsername,
} from "../lib/admin-accounts.mjs";
env.loadEnvConfig(process.cwd());

async function passwordPrompt(label) {
  if (!stdin.isTTY)
    throw new Error("Run this command in an interactive terminal.");
  stdout.write(label);
  stdin.setRawMode(true);
  stdin.resume();
  stdin.setEncoding("utf8");
  return new Promise((resolve, reject) => {
    let value = "";
    const cleanup = () => {
      stdin.off("data", onData);
      stdin.setRawMode(false);
      stdin.pause();
      stdout.write("\n");
    };
    function onData(chunk) {
      for (const char of chunk) {
        if (char === "\u0003") {
          cleanup();
          reject(new Error("Cancelled."));
          return;
        }
        if (char === "\r" || char === "\n") {
          cleanup();
          resolve(value);
          return;
        }
        if (char === "\u007f" || char === "\b") {
          value = value.slice(0, -1);
          continue;
        }
        if (char >= " " && value.length < 129) value += char;
      }
    }
    stdin.on("data", onData);
  });
}
try {
  const input = createInterface({ input: stdin, output: stdout });
  console.log(
    process.argv.includes("--remove")
      ? "Remove an admin account (existing sessions are revoked)."
      : "Create an admin, or reset an existing admin password.",
  );
  console.log(
    storageBackend() === "postgres"
      ? "Storage: Postgres (check DATABASE_URL points to the intended database)."
      : storageBackend() === "redis"
      ? "Storage: Redis (shared with your deployed site)."
      : "Storage: local files in data/ (only this machine). Configure DATABASE_URL or Redis to manage shared data.",
  );
  const username = normalizeUsername(await input.question("Admin username: "));
  input.close();
  if (process.argv.includes("--remove")) {
    await removeAdmin(username);
    console.log("Admin removed.");
  } else {
    const password = await passwordPrompt(
      "Password (12–128 characters; hidden): ",
    );
    const confirmation = await passwordPrompt("Confirm password (hidden): ");
    if (password !== confirmation) throw new Error("Passwords do not match.");
    await provisionAdmin(username, password);
    if (!process.env.AUTH_SECRET) {
      let existing = "";
      try {
        existing = await readFile(".env.local", "utf8");
      } catch (error) {
        if (error.code !== "ENOENT") throw error;
      }
      // Keep user settings; append a fresh session signing key without printing it.
      await appendFile(
        ".env.local",
        `\nAUTH_SECRET=${randomBytes(32).toString("base64")}\n`,
        { mode: 0o600 },
      );
    }
    console.log("Admin saved. Restart the app, then sign in at /signin.");
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
