import test from "node:test";
import assert from "node:assert/strict";
import { neonConfig } from "@neondatabase/serverless";
import { readJson, storageBackend, updateJson } from "../lib/json-store.mjs";

test("Postgres reads, inserts, and retries conflicting updates", async () => {
  const previousUrl = process.env.DATABASE_URL;
  const previousFetch = neonConfig.fetchFunction;
  process.env.DATABASE_URL = "postgresql://test:test@example.com/test";
  let record = null;
  let conflict = true;
  neonConfig.fetchFunction = async (_url, options) => {
    const { query, params } = JSON.parse(options.body);
    let fields;
    let rows = [];
    if (query.startsWith("SELECT")) {
      fields = [{ name: "value", dataTypeID: 3802 }, { name: "version", dataTypeID: 23 }];
      if (record) rows = [[JSON.stringify(record.value), String(record.version)]];
    } else {
      fields = [{ name: "name", dataTypeID: 25 }];
      if (query.startsWith("INSERT") && !record) {
        record = { value: JSON.parse(params[1]), version: 0 };
        rows = [[params[0]]];
      } else if (query.startsWith("UPDATE")) {
        if (conflict) {
          conflict = false;
          record = { value: { count: 10 }, version: record.version + 1 };
        }
        if (record.version === Number(params[2])) {
          record = { value: JSON.parse(params[0]), version: record.version + 1 };
          rows = [[params[1]]];
        }
      }
    }
    return new Response(JSON.stringify({ fields, rows }), { status: 200 });
  };
  try {
    assert.equal(storageBackend(), "postgres");
    assert.deepEqual(await readJson("counter.json", { count: 0 }), { count: 0 });
    assert.deepEqual(await updateJson("counter.json", { count: 0 }, (value) => ({ count: value.count + 1 })), { count: 1 });
    assert.deepEqual(await updateJson("counter.json", { count: 0 }, (value) => ({ count: value.count + 1 })), { count: 11 });
    assert.deepEqual(await readJson("counter.json", {}), { count: 11 });
  } finally {
    if (previousUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = previousUrl;
    neonConfig.fetchFunction = previousFetch;
  }
});
