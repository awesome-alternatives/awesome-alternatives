import { categoryGroups, categoryName, targets, tools } from "../lib/catalog.ts";
import { markdownText } from "../lib/markdownText.ts";
import { REPO } from "../lib/repo.ts";
import { SITE } from "../lib/site.ts";

const CATALOG = `https://raw.githubusercontent.com${new URL(REPO).pathname}/main/generated/catalog.json`;

function body(): string {
  const alternatives = targets()
    .map((target) => `- [Alternatives to ${markdownText(target.name)}](${SITE}/alternatives/${target.slug}/): ${target.alternatives.length}`)
    .join("\n");
  const browse = categoryGroups
    .map((group) => `- [${markdownText(categoryName(group.label))}](${SITE}/categories/${group.slug}/): ${group.tools.length}`)
    .join("\n");

  return `# awesome-alternatives

> Open-source alternatives to the developer tools people already run. Stars, releases, licences, whether the latest release carries a signature GitHub verified, and whether a repository is archived are read from GitHub every night rather than typed by hand.

${tools.length} tools in ${categoryGroups.length} categories, covering ${targets().length} tools and closed products that something here replaces.

The catalog file is the source of truth and is under CC BY-SA 4.0: reuse it with a link to awesome-alternatives.com, under the same licence. Read it instead of scraping these pages: one request carries every field the site renders, and it cannot go stale between a page being cached and a tool being archived.

## Data

- [catalog.json](${CATALOG}): every tool with its GitHub facts, what it replaces and how well, and under \`products\` the closed products some of them replace (Claude Code, GitHub, Slack...), which have no repository and so no GitHub facts. CC BY-SA 4.0, around 540 KB.
- [search-index.json](${SITE}/search-index.json): names, slugs and categories only, around 11 KB, enough to resolve a tool name without reading the catalog.
- [Feed](${SITE}/feed.xml): tools newly added to the catalog.
- One tool as markdown: ${SITE}/tools/{slug}.md, for example ${SITE}/tools/ruff.md. The slug is the last part of a tool's page URL. Read this when you want one entry and not the catalog.

## API

Base URL ${SITE}/api. No key, no account.

- [GET /v1/tools](${SITE}/api/v1/tools): the catalog, filtered by \`replaces\`, \`language\`, \`license\`, \`category\`, \`dropIn=true\`, \`terms\` (\`open\`, \`open-core\`, \`source-available\`, or \`unknown\` for not checked), \`selfHost=true\`, \`maintained=true\` (not archived, pushed within the last year) \`capabilities\` (a comma list, every one required; the keys are in /v1/vocabulary) and \`deploy\` (a comma list of \`container\`, \`compose\`, \`helm\`, \`binary\` or \`package\`, every one required). When capabilities or deploy methods are asked for, \`near\` lists the tools that have some of them, each with what it is \`missing\` and \`missingDeploy\`. Results are ranked by how well each tool replaces the target, then by stars. Archived repositories are never returned.
- [GET /v1/vocabulary](${SITE}/api/v1/vocabulary): every value those filters accept, so a caller can build a valid query without guessing.
- GET /v1/tools/{slug}/readme: the project README as sanitised HTML.
- GET /v1/tools/{slug}/security: the OpenSSF Scorecard and the repository's published advisories.
- POST /v1/search: free text, body \`{"q": "semantic-release but in Rust"}\`. This one is limited to 20 requests a minute per address, and it is the only endpoint that may forward your text to an external language model when it cannot read the query itself. The endpoints above cost nothing and are not limited, so prefer them when you already know what you are filtering on.

## MCP

The same catalog is a Model Context Protocol server at ${SITE}/api/mcp, over Streamable HTTP, with no key and no account. For Claude Code: \`claude mcp add --transport http awesome-alternatives ${SITE}/api/mcp\`.

- \`find_alternatives\`: alternatives to a tool or closed product, by slug or name, each with its fit and a note, with the filters of /v1/tools.
- \`get_tool\`: everything the catalog holds on one tool, by slug.
- \`list_tools\`: the /v1/tools filters, paged.
- \`list_categories\`: every category with its description, tool count and capability keys.
- \`search\`: free text, read with keywords and the local model only, never sent to an external model. It has its own quota per address and answers a tool error with \`retryAfterSeconds\` past it; the other tools are not limited.

## What people replace

${alternatives}

## Categories

${browse}

## Adding a tool

- [How to contribute](${SITE}/contribute/): one YAML file per tool, listing only what a contributor knows better than GitHub.
- [How the catalog is built](${SITE}/about/): where each figure comes from and what the warnings mean.
`;
}

export function GET() {
  return new Response(body(), {
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}
