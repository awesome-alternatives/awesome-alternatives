import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { installationsFromEnv } from "./lib/app.ts";
import { loadListedCatalog } from "./lib/catalog.ts";
import { createGitHub } from "./lib/github.ts";
import { createGraphQL } from "./lib/graphql.ts";
import { blobOf } from "./lib/history.ts";
import { githubChecks } from "./lib/maintainer-apply.ts";
import type { RefreshedEntry } from "./lib/merge.ts";
import { readMigrationPages } from "./lib/migrations.ts";
import { readPublished } from "./lib/publish.ts";
import { refreshTools } from "./lib/refresh-run.ts";
import type { Tool } from "./lib/types.ts";

const [slug, outDir] = process.argv.slice(2);
if (!slug || !outDir) {
  console.error("usage: node scripts/refresh-tool.ts <slug> <out-dir>");
  process.exit(2);
}

const root = process.cwd();
const catalog = await loadListedCatalog(root);
const tool = catalog.tools.find((t) => t.slug === slug);
if (!tool && !catalog.delisted.some((t) => t.slug === slug)) {
  console.error(`${slug}: no such tool in data/tools`);
  process.exit(1);
}

const blob = blobOf(root, `data/tools/${slug}.yaml`);

async function refreshed(target: Tool): Promise<RefreshedEntry> {
  const clients = {
    gh: createGitHub(process.env.GITHUB_TOKEN),
    anonymous: createGitHub(undefined),
    gql: createGraphQL(process.env.GITHUB_TOKEN),
    installations: installationsFromEnv(process.env),
  };
  const { tools, owners, applied, proposed } = await refreshTools(root, await readPublished(root), clients, catalog.tools, [target], new Date(), {
    maintainerFiles: { catalog, migrationPages: await readMigrationPages(root), checks: githubChecks(clients.gh) },
  });
  const [enriched = null] = tools;
  const [owner = null] = Object.values(owners);
  return { slug: target.slug, blob, tool: enriched, owner, applied, proposed };
}

const entry: RefreshedEntry = tool ? await refreshed(tool) : { slug, blob, tool: null, owner: null, applied: [], proposed: [] };

await mkdir(outDir, { recursive: true });
await writeFile(join(outDir, `${slug}.json`), `${JSON.stringify(entry)}\n`);
console.log(`refreshed ${slug}`);
