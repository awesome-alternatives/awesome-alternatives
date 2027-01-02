import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { blobOf } from "../scripts/lib/history.ts";
import type { RefreshedEntry } from "../scripts/lib/merge.ts";
import { CATALOG_PATH, type Snapshot } from "../scripts/lib/publish.ts";
import { checkout, declared, published, toolYaml, withSchema } from "./catalog-checkout.ts";

const SCRIPT = fileURLToPath(new URL("../scripts/refresh-merge.ts", import.meta.url));

const tool = (slug: string, owner: string, extra = "") => toolYaml(slug, `${owner}/${slug}`, extra);
const source = { fullName: "acme/mono", location: ".awesome-alternatives", commit: null };

async function merge(root: string, entries: readonly Omit<RefreshedEntry, "blob">[], blobs: Record<string, string> = {}) {
  const dir = join(root, "entries");
  await mkdir(dir);
  for (const entry of entries) {
    const blob = blobs[entry.slug] ?? blobOf(root, `data/tools/${entry.slug}.yaml`);
    await writeFile(join(dir, `${entry.slug}.json`), JSON.stringify({ ...entry, blob }));
  }
  const message = join(root, "message");
  const proposals = join(root, "proposals.json");
  execFileSync(process.execPath, [SCRIPT, dir, "chore(catalog): refresh kept removed"], {
    cwd: root,
    env: { ...process.env, COMMIT_MESSAGE_FILE: message, REFRESH_PROPOSALS: proposals },
  });
  const catalog = JSON.parse(await readFile(join(root, CATALOG_PATH), "utf8")) as Snapshot;
  return { catalog, message: await readFile(message, "utf8"), proposals: JSON.parse(await readFile(proposals, "utf8")) as unknown };
}

async function monorepo(declaredFields: string) {
  const slugs = ["a", "b"];
  const tools = slugs.map((slug) => published(declared(slug, "acme"), 10, false));
  const root = await checkout({ checkedAt: "2026-09-25T00:00:00.000Z", owners: {}, tools });
  await withSchema(root);
  for (const slug of slugs) {
    await writeFile(join(root, "data", "tools", `${slug}.yaml`), toolYaml(slug, "acme/mono", `path: p${slug}\n${declaredFields}`));
  }
  return { root, tools };
}

describe("refresh-merge.ts", () => {
  it("drops removed and delisted tools, writes the maintainers' values and hands over their proposals", async () => {
    const kept = published(declared("kept", "acme"), 10, false);
    const removed = published(declared("removed", "lonely"), 5, false);
    const delisted = published(declared("delisted", "acme"), 5, false);
    const owners = { acme: { login: "acme" }, lonely: { login: "lonely" } } as unknown as Snapshot["owners"];
    const replacesDelisted = { ...kept, replaces: [{ tool: "delisted", fit: "full" as const }] };
    const root = await checkout({ checkedAt: "2026-09-25T00:00:00.000Z", owners, tools: [replacesDelisted, removed, delisted] });
    await withSchema(root);
    await writeFile(join(root, "data", "tools", "kept.yaml"), tool("kept", "acme", "replaces:\n  - tool: delisted\n    fit: full\n"));
    await writeFile(join(root, "data", "tools", "delisted.yaml"), tool("delisted", "acme", "delisted: malware\n"));
    await rm(join(root, "data", "tools", "removed.yaml"));

    const entry = {
      slug: "kept",
      tool: replacesDelisted,
      owner: null,
      applied: [{ slug: "kept", file: "data/tools/kept.yaml", source, changes: [{ field: "path" as const, value: "cli" }] }],
      proposed: [{ slug: "kept", source, editorial: { affiliation: "Ours." } }],
    };
    const { catalog, message, proposals } = await merge(root, [entry]);

    assert.deepEqual(catalog.tools.map((t) => [t.slug, t.replaces]), [["kept", []]]);
    assert.deepEqual(Object.keys(catalog.owners), ["acme"]);
    assert.match(await readFile(join(root, "data", "tools", "kept.yaml"), "utf8"), /^path: cli$/m);
    assert.match(message, /^chore\(catalog\): refresh kept removed\n\nMaintainer-file: data\/tools\/kept\.yaml path /);
    assert.deepEqual(proposals, entry.proposed);
    assert.deepEqual(await readdir(join(root, "catalog")), ["c.md"]);
  });

  it("lists again a replacement whose tool is no longer delisted", async () => {
    const tools = ["kept", "relisted"].map((slug) => published(declared(slug, "acme"), 10, false));
    const root = await checkout({ checkedAt: "2026-09-25T00:00:00.000Z", owners: {}, tools });
    await withSchema(root);
    await writeFile(join(root, "data", "tools", "kept.yaml"), tool("kept", "acme", "replaces:\n  - tool: relisted\n    fit: full\n"));
    await writeFile(join(root, "data", "tools", "relisted.yaml"), tool("relisted", "acme"));
    const { catalog } = await merge(root, []);
    assert.deepEqual(catalog.tools[0]?.replaces, [{ tool: "relisted", fit: "full" }]);
  });

  it("skips the facts, values and proposals of an entry read from an older file", async () => {
    const { root, tools } = await monorepo("affiliation: Edited by a later push.\n");
    const [a] = tools;
    assert.ok(a);
    const stale = {
      slug: "a",
      tool: { ...a, affiliation: null, repo: { ...a.repo, stars: 999 } },
      owner: null,
      applied: [{ slug: "a", file: "data/tools/a.yaml", source, changes: [{ field: "path" as const, value: "old" }] }],
      proposed: [{ slug: "a", source, editorial: { affiliation: "Old." } }],
    };
    const { catalog, proposals } = await merge(root, [stale], { a: "0".repeat(40) });
    assert.equal(catalog.tools[0]?.repo.stars, 10);
    assert.deepEqual(proposals, []);
    assert.match(await readFile(join(root, "data", "tools", "a.yaml"), "utf8"), /^path: pa$/m);
  });

  it("drops only the value that collides with another tool of the same batch", async () => {
    const { root, tools } = await monorepo("");
    const entries = tools.map((published) => ({
      slug: published.slug,
      tool: { ...published, path: "x", maintainerFields: ["path"] },
      owner: null,
      applied: [{ slug: published.slug, file: `data/tools/${published.slug}.yaml`, source, changes: [{ field: "path" as const, value: "x" }] }],
      proposed: [],
    }));
    const { catalog, message } = await merge(root, entries);
    assert.deepEqual(catalog.tools.map((t) => [t.slug, t.path, t.maintainerFields]), [["a", "x", ["path"]], ["b", "pb", undefined]]);
    assert.match(await readFile(join(root, "data", "tools", "b.yaml"), "utf8"), /^path: pb$/m);
    assert.doesNotMatch(message, /data\/tools\/b\.yaml/);
  });
});
