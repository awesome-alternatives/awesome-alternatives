import { writeFile } from "node:fs/promises";
import { installationsFromEnv } from "./lib/app.ts";
import { loadListedCatalog } from "./lib/catalog.ts";
import type { CommitWindow } from "./lib/commit-window.ts";
import { gitEventHistory } from "./lib/event-history.ts";
import { loadWindows, RECORD_FAILED_EXIT_CODE, recordFacts } from "./lib/facts-db.ts";
import { createGitHub, repoPath } from "./lib/github.ts";
import { createGraphQL } from "./lib/graphql.ts";
import { githubChecks } from "./lib/maintainer-apply.ts";
import { commitMessage, writeApplied } from "./lib/maintainer-write.ts";
import { readMigrationPages } from "./lib/migrations.ts";
import { publishOrExplain, readPublished } from "./lib/publish.ts";
import { refreshTools } from "./lib/refresh-run.ts";
import { secondsSince } from "./lib/timing.ts";
import { runRows } from "./lib/tool-facts.ts";
import { loadWindowFile, saveWindowFile } from "./lib/window-cache.ts";

const started = performance.now();
const root = process.cwd();
const catalog = await loadListedCatalog(root);

const clients = {
  gh: createGitHub(process.env.GITHUB_TOKEN),
  anonymous: createGitHub(undefined),
  gql: createGraphQL(process.env.GITHUB_TOKEN),
  installations: installationsFromEnv(process.env),
};
const now = new Date();
const previous = await readPublished(root);
const databaseUrl = process.env.DATABASE_URL;
const windowsFile = databaseUrl ? undefined : process.env.REFRESH_WINDOWS;
let stored = new Map<string, CommitWindow>();
if (databaseUrl) stored = await loadWindows(databaseUrl);
else if (windowsFile) stored = await loadWindowFile(windowsFile);
const { tools, owners, facts, windows, applied, proposed } = await refreshTools(root, previous, clients, catalog.tools, catalog.tools, now, {
  windows: stored,
  force: process.env.REFRESH_FORCE === "true",
  maintainerFiles: { catalog, migrationPages: await readMigrationPages(root), checks: githubChecks(clients.gh) },
});

const checkedAt = now.toISOString();
const published = await publishOrExplain(root, catalog, { checkedAt, owners, tools }, { now, history: gitEventHistory(root) });

if (published) {
  await writeApplied(root, applied);
  const messageFile = process.env.REFRESH_COMMIT_MESSAGE;
  if (messageFile) await writeFile(messageFile, commitMessage("chore(catalog): refresh from GitHub", applied));
  for (const { slug, changes } of applied) console.log(`${slug}: applied ${changes.length} values from its maintainer file`);
}

if (published && windowsFile) {
  const listed = [...tools.map((tool) => tool.repo.fullName), ...catalog.tools.map((tool) => repoPath(tool.repository))];
  await saveWindowFile(windowsFile, stored, windows, listed);
}

const proposalsFile = process.env.REFRESH_PROPOSALS;
if (proposalsFile) await writeFile(proposalsFile, JSON.stringify(proposed));

if (published && databaseUrl && !(await recordFacts(databaseUrl, runRows(checkedAt, tools, facts), windows))) {
  process.exitCode = RECORD_FAILED_EXIT_CODE;
}

const { queries, cost, remaining } = clients.gql.spent();
const outcome = published ? `refreshed ${tools.length} tools` : "refused to publish";
console.log(`${outcome} in ${secondsSince(started)} s and ${queries} GraphQL queries costing ${cost} points, ${remaining ?? "?"} left`);
