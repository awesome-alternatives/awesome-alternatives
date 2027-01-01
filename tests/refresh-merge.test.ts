import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import type { RefreshedEntry } from "../scripts/lib/merge.ts";
import { CATALOG_PATH, type Snapshot } from "../scripts/lib/publish.ts";
import { checkout, declared, published } from "./catalog-checkout.ts";

const SCRIPT = fileURLToPath(new URL("../scripts/refresh-merge.ts", import.meta.url));
const SCHEMA = fileURLToPath(new URL("../schema", import.meta.url));

const tool = (slug: string, owner: string, extra = "") =>
  `name: ${slug}\nrepository: https://github.com/${owner}/${slug}\ncategory: c\n${extra}`;

describe("refresh-merge.ts", () => {
  it("drops removed and banned tools, writes the maintainers' values and hands over their proposals", async () => {
    const kept = published(declared("kept", "acme"), 10, false);
    const removed = published(declared("removed", "lonely"), 5, false);
    const banned = published(declared("banned", "acme"), 5, false);
    const owners = { acme: { login: "acme" }, lonely: { login: "lonely" } } as unknown as Snapshot["owners"];
    const replacesBanned = { ...kept, replaces: [{ tool: "banned", fit: "full" as const }] };
    const root = await checkout({ checkedAt: "2026-09-25T00:00:00.000Z", owners, tools: [replacesBanned, removed, banned] });
    await cp(SCHEMA, join(root, "schema"), { recursive: true });
    await writeFile(join(root, "data", "categories.yaml"), "c:\n  name: C\n  group: g\n  description: D\n");
    await writeFile(join(root, "data", "groups.yaml"), "g:\n  name: G\n  description: D\n  display: table\n");
    await writeFile(join(root, "data", "tools", "kept.yaml"), tool("kept", "acme", "replaces:\n  - tool: banned\n    fit: full\n"));
    await writeFile(join(root, "data", "tools", "banned.yaml"), tool("banned", "acme", "banned: malware\n"));
    await rm(join(root, "data", "tools", "removed.yaml"));

    const entries = join(root, "entries");
    await mkdir(entries);
    const source = { fullName: "acme/kept", location: ".awesome-alternatives", commit: null };
    const entry: RefreshedEntry = {
      slug: "kept",
      tool: replacesBanned,
      owner: null,
      applied: [{ slug: "kept", file: "data/tools/kept.yaml", source, changes: [{ field: "path", value: "cli" }] }],
      proposed: [{ slug: "kept", source, editorial: { affiliation: "Ours." } }],
    };
    await writeFile(join(entries, "kept.json"), JSON.stringify(entry));

    const message = join(root, "message");
    const proposals = join(root, "proposals.json");
    execFileSync(process.execPath, [SCRIPT, entries, "chore(catalog): refresh kept removed"], {
      cwd: root,
      env: { ...process.env, COMMIT_MESSAGE_FILE: message, REFRESH_PROPOSALS: proposals },
    });

    const catalog = JSON.parse(await readFile(join(root, CATALOG_PATH), "utf8")) as Snapshot;
    assert.deepEqual(catalog.tools.map((t) => [t.slug, t.replaces]), [["kept", []]]);
    assert.deepEqual(Object.keys(catalog.owners), ["acme"]);
    assert.match(await readFile(join(root, "data", "tools", "kept.yaml"), "utf8"), /^path: cli$/m);
    assert.match(await readFile(message, "utf8"), /^chore\(catalog\): refresh kept removed\n\nMaintainer-file: data\/tools\/kept\.yaml path /);
    assert.deepEqual(JSON.parse(await readFile(proposals, "utf8")), entry.proposed);
    assert.deepEqual(await readdir(join(root, "catalog")), ["c.md"]);
  });
});
