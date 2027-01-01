import { existsSync } from "node:fs";
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { loadListedCatalog } from "./lib/catalog.ts";
import { gitEventHistory } from "./lib/event-history.ts";
import { commitMessage, writeApplied } from "./lib/maintainer-write.ts";
import { mergeEntries, onlyListed, type RefreshedEntry } from "./lib/merge.ts";
import { publishOrExplain, readPublished } from "./lib/publish.ts";

const [entriesDir, subject = "chore(catalog): refresh tools"] = process.argv.slice(2);
if (!entriesDir) {
  console.error("usage: node scripts/refresh-merge.ts <entries-dir> [commit subject]");
  process.exit(2);
}

const root = process.cwd();
const files = (await readdir(entriesDir)).filter((f) => f.endsWith(".json"));
const entries = await Promise.all(
  files.map(async (f) => JSON.parse(await readFile(join(entriesDir, f), "utf8")) as RefreshedEntry),
);

const applied = entries.flatMap((entry) => entry.applied).filter(({ file }) => existsSync(join(root, file)));
await writeApplied(root, applied);
const catalog = await loadListedCatalog(root);

const context = { now: new Date(), history: gitEventHistory(root) };
const snapshot = onlyListed(mergeEntries(await readPublished(root), entries), catalog);
if (await publishOrExplain(root, catalog, snapshot, context)) {
  const messageFile = process.env.COMMIT_MESSAGE_FILE;
  if (messageFile) await writeFile(messageFile, commitMessage(subject, applied));
  const proposalsFile = process.env.REFRESH_PROPOSALS;
  if (proposalsFile) await writeFile(proposalsFile, JSON.stringify(entries.flatMap((entry) => entry.proposed)));
  console.log(`merged ${entries.map((e) => e.slug).join(", ") || "removals"}`);
}
