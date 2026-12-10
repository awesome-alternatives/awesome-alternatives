import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const script = resolve(import.meta.dirname, "../scripts/ci/pending-data-release.sh");

function pendingAfter(...subjects: string[]): string {
  const repo = mkdtempSync(join(tmpdir(), "pending-"));
  const git = (...args: string[]) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", "-c", "tag.gpgsign=false", ...args], { cwd: repo });
  const commit = (subject: string) => git("commit", "-q", "--allow-empty", "-m", subject);
  try {
    git("init", "-q");
    commit("chore(catalog): refresh before the tag");
    git("tag", "site-v1.0.0");
    for (const subject of subjects) commit(subject);
    return execFileSync("bash", [script], { cwd: repo, encoding: "utf8" }).trim();
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
}

describe("pending-data-release", () => {
  it("has nothing to release right after a release", () => {
    assert.equal(pendingAfter(), "false");
    assert.equal(pendingAfter("chore(release): refresh v0.2.0 [skip ci]", "docs: explain"), "false");
  });

  it("finds catalog data committed since the last site release", () => {
    assert.equal(pendingAfter("chore(catalog): refresh lfsx", "docs: explain"), "true");
  });
});
