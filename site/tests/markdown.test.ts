import assert from "node:assert/strict";
import { test } from "node:test";

import type { EnrichedTool } from "../../scripts/lib/types.ts";
import { toolMarkdown, type Surroundings } from "../src/lib/markdown.ts";

const around: Surroundings = {
  categoryName: "Python linting and formatting",
  selfHost: false,
  checkedAt: "2026-09-23T03:17:00.000Z",
  migrationNotes: [],
  capabilityLabels: { ci: "CI/CD" },
  nameOf: (slug) => ({ flake8: "Flake8", black: "Black" })[slug] ?? slug,
  replacedBy: [],
};

function tool(over: Partial<EnrichedTool> = {}, repo: Partial<EnrichedTool["repo"]> = {}): EnrichedTool {
  return {
    slug: "ruff",
    name: "Ruff",
    repository: "https://github.com/astral-sh/ruff",
    category: "python-lint-format",
    replaces: [],
    affiliation: null,
    path: null,
    addedAt: "2026-01-01",
    editedAt: "2026-02-01T10:00:00.000Z",
    factsChangedAt: null,
    maintainerVerified: false,
    flags: [],
    terms: "open",
    capabilities: {},
    deploy: [],
    release: null,
    releases: [],
    ...over,
    repo: {
      fullName: "astral-sh/ruff",
      description: "A linter.",
      homepage: null,
      language: "Rust",
      license: "MIT",
      stars: 1,
      forks: 0,
      topics: [],
      pushedAt: "2026-09-23T10:00:00Z",
      archived: false,
      fork: false,
      private: false,
      createdAt: "2022-01-01T00:00:00Z",
      ...repo,
    } as EnrichedTool["repo"],
  } as EnrichedTool;
}

test("a replacement carries the fit and the note that explains it", () => {
  const out = toolMarkdown(
    tool({ replaces: [{ tool: "flake8", fit: "full", note: "Reimplements its plugins." }] }),
    around,
  );
  assert.match(out, /- Flake8 \(full\): Reimplements its plugins\./);
});

test("a replacement with no note says so rather than trailing a bare colon", () => {
  const out = toolMarkdown(tool({ replaces: [{ tool: "black", fit: "drop-in" }] }), around);
  assert.match(out, /- Black \(drop-in\): no note/);
  assert.ok(!out.includes("(drop-in): \n"));
});

test("a tool others replace points at their markdown, so an agent can walk the graph", () => {
  const out = toolMarkdown(tool(), { ...around, replacedBy: [{ slug: "rspack", name: "Rspack" }] });
  assert.match(out, /## Replaced by/);
  assert.match(out, /- Rspack: https:\/\/awesome-alternatives\.com\/tools\/rspack\.md/);
});

test("an archived repository says so, since that is why someone is reading this", () => {
  assert.match(toolMarkdown(tool({}, { archived: true }), around), /- Archived: /);
  assert.ok(!toolMarkdown(tool(), around).includes("- Archived:"));
});

test("a missing language, licence or release reads as absent rather than as a null", () => {
  const out = toolMarkdown(tool({ release: null }, { language: null, license: null }), around);
  assert.match(out, /- Language: not detected/);
  assert.match(out, /- Licence: not detected/);
  assert.match(out, /- Latest release: none/);
  assert.ok(!out.includes("null") && !out.includes("undefined"));
});

test("a signed release is distinguished from an unsigned one", () => {
  const release = { tag: "1.0.0", publishedAt: null, url: "https://example.com/r", source: "release" as const };
  assert.match(toolMarkdown(tool({ release: { ...release, signed: true } }), around), /1\.0\.0, signed/);
  assert.match(toolMarkdown(tool({ release: { ...release, signed: false } }), around), /1\.0\.0, unsigned/);
});

test("affiliation is printed when the entry declares one and omitted otherwise", () => {
  const declared = toolMarkdown(tool({ affiliation: "Maintained by FerrLabs." }), around);
  assert.match(declared, /## Affiliation\n\nMaintained by FerrLabs\./);
  assert.ok(!toolMarkdown(tool(), around).includes("## Affiliation"));
});

test("verification and warnings surface only when they are true", () => {
  assert.match(toolMarkdown(tool({ maintainerVerified: true }), around), /- Verified: /);
  assert.match(toolMarkdown(tool({ flags: ["inactive"] }), around), /- Warnings: inactive/);
  const plain = toolMarkdown(tool(), around);
  assert.ok(!plain.includes("- Verified:") && !plain.includes("- Warnings:"));
});

test("the last push is a date, not a timestamp nobody asked for", () => {
  assert.match(toolMarkdown(tool(), around), /- Last push: 2026-09-23\n/);
});

test("terms are spelled out, since a bare label means nothing to a reader who has not seen the site", () => {
  assert.match(toolMarkdown(tool({ terms: "open-core" }), around), /- Terms: open core, part of it is under a licence/);
  assert.match(toolMarkdown(tool({ terms: "unknown" }), around), /- Terms: not checked/);
});

test("self-hosting is claimed only for a category of things you run", () => {
  assert.match(toolMarkdown(tool(), { ...around, selfHost: true }), /- Self-hosted: /);
  assert.ok(!toolMarkdown(tool(), around).includes("- Self-hosted:"));
});

test("freshness says when the facts were read and when a person last touched the entry", () => {
  const out = toolMarkdown(tool(), around);
  assert.ok(out.includes("- Read from GitHub: 2026-09-23\n"));
  assert.ok(
    out.includes(
      "- Entry last edited: 2026-02-01, https://github.com/awesome-alternatives/awesome-alternatives/commits/main/data/tools/ruff.yaml",
    ),
  );
});

test("a catalog without a check date leaves that line out rather than inventing one", () => {
  const out = toolMarkdown(tool(), { ...around, checkedAt: null });
  assert.ok(!out.includes("Read from GitHub"));
  assert.match(out, /- Entry last edited: /);
});

test("an official migration guide is linked under the replacement it belongs to", () => {
  const out = toolMarkdown(
    tool({ replaces: [{ tool: "flake8", fit: "full", migration: "https://example.com/from-flake8" }] }),
    around,
  );
  assert.ok(out.includes("  - Official migration guide: https://example.com/from-flake8"));
  assert.ok(!toolMarkdown(tool({ replaces: [{ tool: "black", fit: "full" }] }), around).includes("migration guide"));
});

test("a replacement with a migration page links to it", () => {
  const out = toolMarkdown(tool({ replaces: [{ tool: "flake8", fit: "full" }] }), { ...around, migrationNotes: ["flake8"] });
  assert.ok(out.includes("  - Migration notes: https://awesome-alternatives.com/migrate/flake8/ruff/"));
});

test("declared capabilities are listed with their documentation and any known limit", () => {
  const out = toolMarkdown(
    tool({ capabilities: { ci: { docs: "https://example.com/ci", note: "Needs a runner." } } }),
    around,
  );
  assert.ok(out.includes(["## Capabilities", "", "- CI/CD: https://example.com/ci (Needs a runner.)"].join("\n")));
  assert.ok(!toolMarkdown(tool(), around).includes("## Capabilities"));
});

test("deploy methods are spelled out in their declared order, and the line is left out when there are none", () => {
  const out = toolMarkdown(tool({ deploy: ["container", "helm", "package"] }), { ...around, selfHost: true });
  assert.ok(out.includes("- Deploy: container image, Helm chart, OS packages\n"));
  assert.ok(!toolMarkdown(tool(), { ...around, selfHost: true }).includes("- Deploy:"));
});

test("the facts say how old the project is and who committed lately, and leave out platforms nobody named", () => {
  const out = toolMarkdown(tool({ contributors: { count: 1, capped: false }, platforms: [] }), around);
  assert.ok(out.includes("- Created: 2022, 4 years ago\n"));
  assert.ok(out.includes("- Active contributors: 1 commit author on the default branch in the last 90 days, bots left out\n"));
  assert.ok(!out.includes("- Platforms"));
  assert.ok(!out.includes("- Release cadence"));
});

test("a capped contributor count reads as a lower bound, and a monorepo entry says it counts the whole repository", () => {
  const out = toolMarkdown(
    tool({
      path: "apps/oxlint",
      contributors: { count: 57, capped: true },
      platforms: [{ os: "linux", architectures: ["x86_64"] }],
    }),
    around,
  );
  assert.match(out, /- Active contributors: at least 57 commit authors \(only the latest 500 commits were read\)/);
  assert.match(out, /counted across the whole repository, not only apps\/oxlint\n/);
  assert.ok(out.includes("- Platforms, read from the latest release's files: Linux (x86_64)\n"));
});

test("text from an entry or from GitHub cannot inject structure into the markdown", () => {
  const hostile = "fine\n---\ntitle: injected\n# Owned <script>alert(1)</script> [x](javascript:1)";
  const out = toolMarkdown(
    tool(
      {
        name: "# Ruff",
        affiliation: "# Owned by nobody",
        replaces: [{ tool: "flake8", fit: "full", note: hostile, migration: "https://example.com/a](javascript:x)" }],
        capabilities: { ci: { docs: "https://example.com/ci", note: hostile } },
      },
      { description: hostile, language: "<b>Rust</b>", license: "[MIT](javascript:1)" },
    ),
    around,
  );
  const lines = out.split("\n");
  assert.equal(lines[0], "# \\# Ruff");
  assert.deepEqual(
    lines.filter((line) => /^(#|---|title:)/.test(line)),
    ["# \\# Ruff", "## Replaces", "## Facts from GitHub", "## Freshness", "## Capabilities", "## Affiliation", "## Links"],
  );
  assert.ok(lines.includes("\\# Owned by nobody"));
  assert.ok(!/(^|[^\\])[[<]/.test(out.replaceAll("Linux (x86_64)", "")));
  assert.ok(out.includes("- Official migration guide: https://example.com/a%5D(javascript:x)"));
});

test("the homepage line shows the entry's website over the GitHub homepage", () => {
  const out = toolMarkdown(tool({ website: "https://ruff.example" }, { homepage: "https://github-homepage.example" }), around);
  assert.match(out, /- Homepage: https:\/\/ruff\.example/);
  assert.ok(!out.includes("github-homepage.example"));
});

test("the homepage line falls back to the GitHub homepage without a website", () => {
  assert.match(toolMarkdown(tool({}, { homepage: "https://github-homepage.example" }), around), /- Homepage: https:\/\/github-homepage\.example/);
});

test("no homepage line when the tool has neither a website nor a GitHub homepage", () => {
  assert.ok(!toolMarkdown(tool(), around).includes("- Homepage:"));
});
