import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { CATALOG_PATH, type Snapshot } from "../scripts/lib/publish.ts";
import { checkout, declared, published, toolYaml, withSchema } from "./catalog-checkout.ts";

const SCRIPT = fileURLToPath(new URL("../scripts/ci/restore-refreshed.sh", import.meta.url));

async function setup() {
  const root = await mkdtemp(join(tmpdir(), "aa-restore-"));
  const work = join(root, "work");
  await mkdir(join(work, "data", "tools"), { recursive: true });
  await mkdir(join(root, "refreshed", "generated"), { recursive: true });
  const git = (...args: string[]) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", "-c", "core.autocrlf=false", ...args], {
      cwd: work,
      encoding: "utf8",
    });
  git("init", "--quiet");
  git("config", "core.autocrlf", "false");
  await writeFile(join(work, "data", "tools", "x.yaml"), "name: X\n");
  git("add", ".");
  git("commit", "--quiet", "-m", "init");
  const base = git("rev-parse", "HEAD").trim();
  await writeFile(join(work, "data", "tools", "x.yaml"), "name: X\ndeploy: [binary]\n");
  const patch = join(root, "values.patch");
  await writeFile(patch, git("diff", "--binary", "--", "data/tools"));
  git("checkout", "--quiet", "--", ".");
  await writeFile(join(root, "refreshed", "generated", "catalog.json"), "{}\n");
  const drafted = join(root, "drafted");
  await writeFile(drafted, "chore(catalog): refresh from GitHub\n\nMaintainer-file: data/tools/x.yaml deploy from o/r/.awesome-alternatives at the head of its default branch\n");
  const message = join(root, "message");
  const restore = () =>
    execFileSync("bash", [SCRIPT, join(root, "refreshed"), patch, drafted, base], { cwd: work, env: { ...process.env, COMMIT_MESSAGE_FILE: message } });
  return { work, git, drafted, message, restore };
}

describe("restore-refreshed.sh", () => {
  it("applies the values and hands the drafted message to the commit", async () => {
    const { work, message, drafted, restore } = await setup();
    restore();
    assert.equal(await readFile(join(work, "data", "tools", "x.yaml"), "utf8"), "name: X\ndeploy: [binary]\n");
    assert.equal(await readFile(message, "utf8"), await readFile(drafted, "utf8"));
  });

  it("falls back to the plain message on an attempt where the values no longer apply, and recovers on the next", async () => {
    const { work, git, message, drafted, restore } = await setup();
    await writeFile(join(work, "data", "tools", "x.yaml"), "name: Y\n");
    restore();
    assert.equal(await readFile(message, "utf8"), "");
    assert.match(await readFile(drafted, "utf8"), /Maintainer-file:/);

    git("checkout", "--quiet", "--", ".");
    restore();
    assert.equal(await readFile(message, "utf8"), await readFile(drafted, "utf8"));
  });

  it("keeps the README outside the catalog markers from the new main and takes the catalog block from the refresh", async () => {
    const { work, restore } = await setup();
    await writeFile(join(work, "README.md"), "new badges\n<!-- catalog:start -->\n\nold index\n\n<!-- catalog:end -->\nnew footer\n");
    await writeFile(
      join(work, "..", "refreshed", "README.md"),
      "old badges\n<!-- catalog:start -->\n\nfresh index\n\n<!-- catalog:end -->\nold footer\n",
    );
    restore();
    assert.equal(
      await readFile(join(work, "README.md"), "utf8"),
      "new badges\n<!-- catalog:start -->\n\nfresh index\n\n<!-- catalog:end -->\nnew footer\n",
    );
  });
});

describe("restore-refreshed.sh over a main that moved", () => {
  it("keeps main's newer entries and events and does not bring removed tools back", async () => {
    const entry = (slug: string, stars: number) => published(declared(slug, "acme"), stars, false);
    const owners = { acme: { login: "acme" } } as unknown as Snapshot["owners"];
    const atBase = { checkedAt: "2026-09-25T00:00:00.000Z", owners, tools: ["kept", "newer", "removed", "unpublished"].map((slug) => entry(slug, 10)) };
    const work = await checkout(atBase);
    await withSchema(work);
    for (const { slug } of atBase.tools) await writeFile(join(work, "data", "tools", `${slug}.yaml`), toolYaml(slug, `acme/${slug}`));
    const git = (...args: string[]) =>
      execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", ...args], { cwd: work, encoding: "utf8" });
    git("add", ".");
    git("commit", "--quiet", "-m", "sound");
    const base = git("rev-parse", "HEAD").trim();

    const root = await mkdtemp(join(tmpdir(), "aa-rebase-"));
    const refreshed = join(root, "refreshed");
    await mkdir(join(refreshed, "generated"), { recursive: true });
    await writeFile(
      join(refreshed, CATALOG_PATH),
      JSON.stringify({ ...atBase, checkedAt: "2026-09-26T00:00:00.000Z", tools: atBase.tools.map(({ slug }) => entry(slug, 20)) }),
    );
    await writeFile(join(refreshed, "generated", "events.json"), "[]\n");

    for (const slug of ["removed", "unpublished"]) await rm(join(work, "data", "tools", `${slug}.yaml`));
    await writeFile(join(work, "data", "tools", "added.yaml"), toolYaml("added", "acme/added"));
    await writeFile(join(work, CATALOG_PATH), JSON.stringify({ ...atBase, tools: [entry("added", 1), entry("kept", 10), entry("newer", 30), entry("unpublished", 10)] }));
    const at = new Date().toISOString();
    const recorded = [
      { type: "added", slug: "added", at, commit: null },
      { type: "removed", slug: "removed", at, commit: null },
    ];
    await writeFile(join(work, "generated", "events.json"), JSON.stringify(recorded));
    git("add", ".");
    git("commit", "--quiet", "-m", "newer main");

    const message = join(root, "message");
    execFileSync("bash", [SCRIPT, refreshed, join(root, "no.patch"), join(root, "drafted"), base], {
      cwd: work,
      env: { ...process.env, COMMIT_MESSAGE_FILE: message },
    });

    const catalog = JSON.parse(await readFile(join(work, CATALOG_PATH), "utf8")) as Snapshot;
    assert.deepEqual(catalog.tools.map((t) => [t.slug, t.repo.stars]), [["added", 1], ["kept", 20], ["newer", 30]]);
    assert.equal(catalog.checkedAt, "2026-09-26T00:00:00.000Z");
    const events = JSON.parse(await readFile(join(work, "generated", "events.json"), "utf8")) as { type: string; slug: string }[];
    assert.deepEqual(events.map((e) => `${e.type} ${e.slug}`).sort(), ["added added", "removed removed", "removed unpublished"]);
  });
});
