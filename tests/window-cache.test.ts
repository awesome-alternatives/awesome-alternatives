import assert from "node:assert/strict";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { type CommitWindow, walkContributors } from "../scripts/lib/commit-window.ts";
import type { GraphQL } from "../scripts/lib/graphql.ts";
import { isRecheckDay } from "../scripts/lib/recheck.ts";
import { loadWindowFile, saveWindowFile } from "../scripts/lib/window-cache.ts";

const DAY_MS = 24 * 60 * 60 * 1000;
const NAMES = ["acme/quiet", "acme/busy"] as const;
const DAYS = Array.from({ length: 30 }, (_, i) => new Date(Date.parse("2026-09-01T05:00:00.000Z") + i * DAY_MS))
  .filter((day) => NAMES.every((name) => !isRecheckDay(name, day)))
  .slice(0, 3);

const oid = (n: number) => n.toString(16).padStart(40, "0");

function github(): GraphQL & { walked: string[] } {
  const gql = {
    walked: [] as string[],
    async query<T>(_: string, variables: Record<string, string>) {
      const data: Record<string, unknown> = {};
      for (const key of Object.keys(variables).filter((k) => /^h\d+$/.test(k))) {
        const i = key.slice(1);
        gql.walked.push(`${variables[`o${i}`]}/${variables[`n${i}`]}`);
        const node = { oid: variables[key] ?? "", committedDate: "2026-08-30T00:00:00.000Z", author: { name: "dev", email: null, user: null } };
        data[`r${i}`] = { object: { history: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [node] } } };
      }
      return { data: data as T, errors: [] };
    },
    spent: () => ({ queries: 0, cost: 0, remaining: null }),
  };
  return gql;
}

const window: CommitWindow = { head: oid(1), walkedAt: "2026-09-01T05:00:00.000Z", complete: true, commits: [] };
const file = async () => join(await mkdtemp(join(tmpdir(), "aa-windows-")), "windows.json");

async function run(path: string, heads: readonly [number, number], day: Date) {
  const stored = await loadWindowFile(path);
  const gql = github();
  const repositories = NAMES.map((fullName, i) => ({ fullName, head: oid(heads[i] as number) }));
  const { contributors, windows } = await walkContributors(gql, repositories, stored, day);
  await saveWindowFile(path, stored, windows, NAMES);
  return { walked: gql.walked, contributors };
}

describe("window cache file", () => {
  it("does not walk an unchanged repository again, run after run", async (t) => {
    t.mock.method(console, "log", () => {});
    t.mock.method(console, "error", () => {});
    const path = await file();
    const [first, second, third] = DAYS as [Date, Date, Date];
    assert.deepEqual((await run(path, [1, 2], first)).walked, [...NAMES]);
    assert.deepEqual((await run(path, [1, 3], second)).walked, ["acme/busy"]);
    const last = await run(path, [1, 3], third);
    assert.deepEqual(last.walked, []);
    assert.deepEqual(last.contributors, [{ count: 1, capped: false }, { count: 1, capped: false }]);
  });

  it("keeps the window of a listed repository that was not walked, and drops one no longer listed", async (t) => {
    t.mock.method(console, "log", () => {});
    const path = await file();
    const stored = new Map([["Acme/Unread", window], ["acme/removed", window]]);
    await saveWindowFile(path, stored, new Map([["acme/new", window]]), ["acme/unread", "acme/new"]);
    assert.deepEqual([...(await loadWindowFile(path))], [["Acme/Unread", window], ["acme/new", window]]);
  });

  for (const [label, content] of [
    ["missing", null],
    ["truncated", '[{"repository":"acme/tool"'],
    ["of the wrong shape", '{"repository":"acme/tool"}'],
  ] as const) {
    it(`walks every history in full when the file is ${label}`, async (t) => {
      const errors = t.mock.method(console, "error", () => {});
      const path = await file();
      if (content !== null) await writeFile(path, content);
      assert.equal((await loadWindowFile(path)).size, 0);
      assert.match(String(errors.mock.calls[0]?.arguments[0]), /walked in full/);
    });
  }

  it("reports a file it cannot write instead of failing the refresh", async (t) => {
    const errors = t.mock.method(console, "error", () => {});
    await saveWindowFile(join(await file(), "no-such-directory"), new Map(), new Map([["acme/tool", window]]), ["acme/tool"]);
    assert.match(String(errors.mock.calls[0]?.arguments[0]), /keeping the last commit walks failed/);
  });
});
