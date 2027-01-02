import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { loadListedCatalog } from "../lib/catalog.ts";
import { gitEventHistory } from "../lib/event-history.ts";
import { git } from "../lib/history.ts";
import { onlyListed, rebaseSnapshot } from "../lib/merge.ts";
import { CATALOG_PATH, publishOrExplain, readPublished, type Snapshot } from "../lib/publish.ts";

const [base, refreshedDir] = process.argv.slice(2);
if (!base || !refreshedDir) {
  console.error("usage: node scripts/ci/rebase-refreshed.ts <base commit> <refreshed directory>");
  process.exit(2);
}

const root = process.cwd();
const catalog = await loadListedCatalog(root);
const atBase = JSON.parse(git(root, ["show", `${base}:${CATALOG_PATH}`])) as Snapshot;
const refreshed = JSON.parse(await readFile(join(refreshedDir, CATALOG_PATH), "utf8")) as Snapshot;
const snapshot = onlyListed(rebaseSnapshot(atBase, refreshed, await readPublished(root)), catalog);
await publishOrExplain(root, catalog, snapshot, { now: new Date(), history: gitEventHistory(root) });
