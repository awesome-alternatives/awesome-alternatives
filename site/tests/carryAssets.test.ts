import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../scripts/carry-assets.sh", import.meta.url));
const DAY = 24 * 60 * 60 * 1000;

function file(path: string, content: string, ageInDays = 0): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
  const time = new Date(Date.now() - ageInDays * DAY);
  utimesSync(path, time, time);
}

function carry(previous: Record<string, number>, shipped?: string[]) {
  const root = mkdtempSync(join(tmpdir(), "carry-assets-"));
  const dist = join(root, "dist");
  const manifest = join(root, "shipped-assets.txt");
  file(join(dist, "_astro", "Base.new.css"), "new");
  for (const [name, age] of Object.entries(previous)) {
    file(join(root, "previous", "html", "_astro", name), "old", age);
  }
  if (shipped) file(join(root, "previous", "shipped-assets.txt"), shipped.map((name) => `./${name}\n`).join(""));
  execFileSync("sh", [script, join(root, "previous"), dist, manifest]);
  const asset = (name: string) => join(dist, "_astro", name);
  return { asset, manifest: readFileSync(manifest, "utf8") };
}

test("keeps a recent asset of an earlier release, with its gzip copy and its age", () => {
  const { asset } = carry({ "Base.old.css": 3, "Base.old.css.gz": 3 });
  assert.equal(readFileSync(asset("Base.old.css"), "utf8"), "old");
  assert.ok(existsSync(asset("Base.old.css.gz")));
  assert.ok(Date.now() - statSync(asset("Base.old.css")).mtimeMs > 2 * DAY);
});

test("drops an asset last shipped more than a week ago", () => {
  const { asset } = carry({ "Base.ancient.css": 8 });
  assert.ok(!existsSync(asset("Base.ancient.css")));
});

test("counts the age from the last release that shipped the asset, not from its first build", () => {
  const { asset } = carry({ "Base.live.css": 30 }, ["Base.live.css"]);
  assert.ok(existsSync(asset("Base.live.css")));
  assert.ok(Date.now() - statSync(asset("Base.live.css")).mtimeMs < DAY);
});

test("lists only the assets of this build and never overwrites them", () => {
  const { asset, manifest } = carry({ "Base.new.css": 2, "Base.old.css": 2 });
  assert.equal(manifest, "./Base.new.css\n");
  assert.equal(readFileSync(asset("Base.new.css"), "utf8"), "new");
});

test("succeeds without a previous image", () => {
  const { asset, manifest } = carry({});
  assert.ok(existsSync(asset("Base.new.css")));
  assert.equal(manifest, "./Base.new.css\n");
});
