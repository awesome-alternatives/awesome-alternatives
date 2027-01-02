import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { Ajv2020 } from "ajv/dist/2020.js";
import { checkStructure, groupFindings, loadCatalog, toolRedirectFindings } from "../scripts/lib/catalog.ts";
import type { ToolRedirects } from "../scripts/lib/tool-redirects.ts";
import type { Category, Product, Tool } from "../scripts/lib/types.ts";

const categories = new Map<string, Category>([["release-automation", { name: "R", group: "g", description: "D" }]]);

function tool(slug: string, extra: Partial<Tool> = {}): Tool {
  return {
    slug,
    name: slug,
    repository: `https://github.com/acme/${slug}`,
    category: "release-automation",
    file: `data/tools/${slug}.yaml`,
    ...extra,
  };
}

function product(slug: string, extra: Partial<Product> = {}): Product {
  return {
    slug,
    name: slug,
    homepage: `https://example.com/${slug}`,
    vendor: "Acme",
    category: "release-automation",
    description: "A closed product.",
    file: `data/products/${slug}.yaml`,
    ...extra,
  };
}

const codes = (tools: Tool[], products: Product[] = []) =>
  checkStructure({ tools, products, categories }).map((f) => `${f.slug}:${f.code}`);

describe("checkStructure", () => {
  it("accepts a replacement pointing at a listed tool", () => {
    assert.deepEqual(codes([tool("a"), tool("b", { replaces: [{ tool: "a", fit: "full" }] })]), []);
  });

  it("rejects a replacement that points nowhere", () => {
    assert.deepEqual(codes([tool("b", { replaces: [{ tool: "ghost", fit: "full" }] })]), ["b:unknown-replacement"]);
  });

  it("rejects a tool replacing itself", () => {
    assert.deepEqual(codes([tool("a", { replaces: [{ tool: "a", fit: "full" }] })]), ["a:replaces-itself"]);
  });

  it("rejects the same replacement listed twice with different fits", () => {
    const b = tool("b", {
      replaces: [
        { tool: "a", fit: "full" },
        { tool: "a", fit: "partial" },
      ],
    });
    assert.deepEqual(codes([tool("a"), b]), ["b:duplicate-replacement"]);
  });

  it("rejects the same repository under two slugs, whatever the case", () => {
    const dupe = tool("b", { repository: "https://github.com/ACME/a" });
    assert.deepEqual(codes([tool("a"), dupe]), ["b:duplicate-repository"]);
  });

  it("accepts tools of one monorepo when each declares its own path", () => {
    const repo = "https://github.com/acme/mono";
    const cli = tool("cli", { repository: repo, path: "crates/cli" });
    const server = tool("server", { repository: repo, path: "crates/server" });
    assert.deepEqual(codes([cli, server]), []);
  });

  it("rejects a monorepo entry without a path, or two entries with the same path", () => {
    const repo = "https://github.com/acme/mono";
    const whole = tool("whole", { repository: repo });
    const part = tool("part", { repository: repo, path: "packages/part" });
    assert.deepEqual(codes([whole, part]), ["part:duplicate-repository"]);
    const again = tool("again", { repository: repo, path: "Packages/Part" });
    assert.deepEqual(codes([part, again]), ["again:duplicate-repository"]);
  });

  it("rejects a category that is not declared", () => {
    assert.deepEqual(codes([tool("a", { category: "made-up" })]), ["a:unknown-category"]);
  });
});

describe("deploy", () => {
  const kinds = new Map<string, Category>([
    ["forge", { name: "F", group: "g", description: "D", selfHost: true }],
    ["cli", { name: "C", group: "g", description: "D" }],
  ]);
  const check = (tool: Tool) =>
    checkStructure({ tools: [tool], products: [], categories: kinds }).map((f) => `${f.slug}:${f.code}`);

  it("accepts deploy methods on a tool people run themselves", () => {
    assert.deepEqual(check(tool("gitea", { category: "forge", deploy: ["container", "helm"] })), []);
  });

  it("rejects deploy methods on a tool whose category is not self-hosted", () => {
    assert.deepEqual(check(tool("ripgrep", { category: "cli", deploy: ["binary"] })), ["ripgrep:deploy-outside-self-host"]);
  });

  it("leaves an unknown category to its own error", () => {
    assert.deepEqual(check(tool("x", { category: "nope", deploy: ["binary"] })), ["x:unknown-category"]);
  });
});

describe("capabilities", () => {
  const forges = new Map<string, Category>([
    [
      "release-automation",
      { name: "R", group: "g", description: "D", capabilities: { ci: { label: "CI/CD", match: ["ci"] } } },
    ],
  ]);
  const check = (tool: Tool) =>
    checkStructure({ tools: [tool], products: [], categories: forges }).map((f) => `${f.slug}:${f.code}`);

  it("accepts a capability its category declares", () => {
    assert.deepEqual(check(tool("forge", { capabilities: { ci: { docs: "https://example.com/ci" } } })), []);
  });

  it("rejects a capability outside its category's vocabulary", () => {
    assert.deepEqual(check(tool("forge", { capabilities: { wiki: { docs: "https://example.com/wiki" } } })), [
      "forge:unknown-capability",
    ]);
  });
});

describe("closed products", () => {
  const replacing = (slug: string) => tool("open", { replaces: [{ tool: slug, fit: "full" }] });

  it("lets a tool replace a closed product", () => {
    assert.deepEqual(codes([replacing("closed")], [product("closed")]), []);
  });

  it("rejects a product whose slug is already a tool, so one URL cannot mean two things", () => {
    assert.deepEqual(codes([tool("closed"), replacing("closed")], [product("closed")]), ["closed:product-collides"]);
  });

  it("rejects a product nothing replaces, since its page would list no alternative", () => {
    assert.deepEqual(codes([tool("open")], [product("closed")]), ["closed:unused-product"]);
  });

  it("rejects a product in a category that is not declared", () => {
    assert.deepEqual(codes([replacing("closed")], [product("closed", { category: "nope" })]), [
      "closed:unknown-category",
    ]);
  });
});

describe("loadCatalog", () => {
  async function fixture(files: Record<string, string>, products: Record<string, string> = {}): Promise<string> {
    const root = await mkdtemp(join(tmpdir(), "aa-"));
    await cp(join(import.meta.dirname, "../schema"), join(root, "schema"), { recursive: true });
    await cp(join(import.meta.dirname, "../data/categories.yaml"), join(root, "data/categories.yaml"));
    await cp(join(import.meta.dirname, "../data/groups.yaml"), join(root, "data/groups.yaml"));
    await mkdir(join(root, "data/tools"), { recursive: true });
    for (const [name, body] of Object.entries(files)) await writeFile(join(root, "data/tools", name), body);
    if (Object.keys(products).length) await mkdir(join(root, "data/products"), { recursive: true });
    for (const [name, body] of Object.entries(products)) await writeFile(join(root, "data/products", name), body);
    return root;
  }

  it("loads a closed product from data/products and holds it to its own schema", async () => {
    const root = await fixture(
      {
        "agent.yaml": [
          "name: Agent",
          "repository: https://github.com/acme/agent",
          "category: release-automation",
          "replaces:",
          "  - tool: closed",
          "    fit: full",
        ].join("\n"),
      },
      {
        "closed.yaml": [
          "name: Closed",
          "homepage: https://example.com",
          "vendor: Acme",
          "category: release-automation",
          "description: A closed product.",
        ].join("\n"),
        "leaky.yaml": [
          "name: Leaky",
          "homepage: https://example.com",
          "vendor: Acme",
          "category: release-automation",
          "description: D.",
          "stars: 5",
        ].join("\n"),
      },
    );
    const { catalog, findings } = await loadCatalog(root);
    assert.deepEqual(
      catalog.products.map((p) => p.slug),
      ["closed"],
    );
    assert.deepEqual(
      findings.map((f) => `${f.slug}:${f.code}`),
      ["leaky:schema"],
    );
  });

  it("loads a valid entry and takes the slug from the file name", async () => {
    const root = await fixture({
      "good.yaml": "name: Good\nrepository: https://github.com/acme/good\ncategory: release-automation\n",
    });
    const { catalog, findings } = await loadCatalog(root);
    assert.deepEqual(findings, []);
    assert.equal(catalog.tools[0]?.slug, "good");
  });

  it("holds data/categories.yaml to its schema and names the category at fault", async () => {
    const root = await fixture({});
    await writeFile(
      join(root, "data/categories.yaml"),
      [
        "release-automation:",
        "  name: Release automation",
        "  group: development",
        "  description: Version bumps.",
        "  selfhost: true",
        "changelog:",
        "  name: Changelog generation",
        "  group: development",
        "ci:",
        "  name: CI",
        "  group: development",
        "  description: Pipelines.",
        "  capabilities:",
        "    kubernetes:",
        "      label: On Kubernetes",
        "      match: []",
        "Bad_Slug:",
        "  name: Bad",
        "  group: development",
        "  description: Bad.",
      ].join("\n"),
    );
    const { findings } = await loadCatalog(root);
    assert.deepEqual(
      findings.map((f) => [f.slug, f.code, f.message]),
      [
        ["Bad_Slug", "schema", "data/categories.yaml / Bad_Slug is not a lowercase slug"],
        ["release-automation", "schema", "data/categories.yaml / must NOT have additional properties (selfhost)"],
        ["changelog", "schema", "data/categories.yaml / must have required property 'description'"],
        ["ci", "schema", "data/categories.yaml /capabilities/kubernetes/match must NOT have fewer than 1 items"],
      ],
    );
  });

  it("refuses a category whose group is not declared", () => {
    const found = groupFindings(
      new Map([
        ["lint", { name: "Lint", group: "development", description: "D" }],
        ["lost", { name: "Lost", group: "elsewhere", description: "D" }],
      ]),
      new Map([["development", { name: "Development", description: "D", display: "table" }]]),
    );
    assert.deepEqual(
      found.map((f) => [f.slug, f.code]),
      [["lost", "unknown-group"]],
    );
  });

  it("holds data/groups.yaml to its schema", async () => {
    const root = await fixture({});
    await writeFile(join(root, "data/groups.yaml"), "development:\n  name: Development\n  description: D\n  display: mosaic\n");
    const { findings } = await loadCatalog(root);
    assert.ok(findings.some((f) => f.code === "schema" && f.message.startsWith("data/groups.yaml /development/display")));
  });

  it("accepts the categories the catalog declares", async () => {
    const { findings } = await loadCatalog(join(import.meta.dirname, ".."));
    assert.deepEqual(findings.filter((f) => f.code === "schema"), []);
  });

  it("loads a tool with an https website", async () => {
    const root = await fixture({
      "sited.yaml": "name: Sited\nrepository: https://github.com/acme/sited\ncategory: release-automation\nwebsite: https://sited.example.com/docs\n",
    });
    const { catalog, findings } = await loadCatalog(root);
    assert.deepEqual(findings, []);
    assert.equal(catalog.tools.find((t) => t.slug === "sited")?.website, "https://sited.example.com/docs");
  });

  it("loads a tool without a website", async () => {
    const root = await fixture({
      "bare.yaml": "name: Bare\nrepository: https://github.com/acme/bare\ncategory: release-automation\n",
    });
    const { catalog, findings } = await loadCatalog(root);
    assert.deepEqual(findings, []);
    assert.equal(catalog.tools[0]?.website, undefined);
  });

  it("rejects a website that is not https or not a string", async () => {
    const head = "name: W\nrepository: https://github.com/acme/w\ncategory: release-automation\n";
    for (const website of ["http://w.example.com", "javascript:alert(1)", "https://", "https://a b.example.com", "[https://w.example.com]", "42", "~"]) {
      const root = await fixture({ "w.yaml": `${head}website: ${website}\n` });
      const { findings } = await loadCatalog(root);
      assert.deepEqual(
        findings.map((f) => f.code),
        ["schema"],
        website,
      );
    }
  });

  it("rejects a field the schema does not know, so facts cannot be smuggled in", async () => {
    const root = await fixture({
      "sneaky.yaml":
        "name: Sneaky\nrepository: https://github.com/acme/sneaky\ncategory: release-automation\nstars: 99999\n",
    });
    const { findings } = await loadCatalog(root);
    assert.deepEqual(
      findings.map((f) => f.code),
      ["schema"],
    );
  });

  it("rejects a repository that is not on github.com", async () => {
    const root = await fixture({
      "elsewhere.yaml": "name: E\nrepository: https://gitlab.com/acme/e\ncategory: release-automation\n",
    });
    const { findings } = await loadCatalog(root);
    assert.deepEqual(
      findings.map((f) => f.code),
      ["schema"],
    );
  });

  it("rejects a file name that is not a lowercase slug", async () => {
    const root = await fixture({
      "Bad_Name.yaml": "name: B\nrepository: https://github.com/acme/b\ncategory: release-automation\n",
    });
    const { findings } = await loadCatalog(root);
    assert.deepEqual(
      findings.map((f) => f.code),
      ["bad-slug"],
    );
  });

  it("sends a merged category to a live one, and rejects a redirect that shadows a category or leads nowhere", async () => {
    const root = await fixture({});
    await writeFile(
      join(root, "data/category-redirects.yaml"),
      ["semver-tools: release-automation", "changelog: release-automation", "go-lint: nowhere", "chained: semver-tools"].join("\n"),
    );
    const { findings } = await loadCatalog(root);
    assert.deepEqual(
      findings.map((f) => `${f.slug}:${f.code}`),
      ["changelog:redirect-shadows-category", "go-lint:unknown-category", "chained:unknown-category"],
    );
  });

  it("holds data/category-redirects.yaml to its schema", async () => {
    const root = await fixture({});
    await writeFile(join(root, "data/category-redirects.yaml"), "Old_Slug: release-automation\n");
    const { findings } = await loadCatalog(root);
    assert.deepEqual(
      findings.map((f) => `${f.slug}:${f.code}`),
      ["data/category-redirects.yaml:schema"],
    );
  });

  const agent = ["name: Agent", "repository: https://github.com/acme/agent", "category: release-automation"].join("\n");

  it("rejects a new tool that takes the name of an active tool redirect, and names the file to edit", async () => {
    const root = await fixture({ "agent.yaml": agent, "whishper.yaml": agent.replace("acme/agent", "acme/whishper") });
    await writeFile(join(root, "data/tool-redirects.yaml"), ["whishper:", "  to: agent", "  until: 2999-01-01"].join("\n"));
    const { findings } = await loadCatalog(root);
    assert.deepEqual(
      findings.map((f) => `${f.slug}:${f.code}`),
      ["whishper:reused-slug"],
    );
    assert.match(findings[0]?.message ?? "", /data\/tool-redirects\.yaml/);
    assert.match(findings[0]?.message ?? "", /2999-01-01/);
  });

  it("accepts a tool redirect to an existing tool with no entry in the way", async () => {
    const root = await fixture({ "agent.yaml": agent });
    await writeFile(join(root, "data/tool-redirects.yaml"), ["whishper:", "  to: agent", "  until: 2999-01-01"].join("\n"));
    const { findings } = await loadCatalog(root);
    assert.deepEqual(findings, []);
  });

  it("holds data/tool-redirects.yaml to its schema", async () => {
    const root = await fixture({ "agent.yaml": agent });
    await writeFile(join(root, "data/tool-redirects.yaml"), ["whishper:", "  to: agent", "roxycloud:", "  to: agent", "  until: next year"].join("\n"));
    const { findings } = await loadCatalog(root);
    assert.deepEqual(
      findings.map((f) => `${f.slug}:${f.code}`),
      ["data/tool-redirects.yaml:schema", "data/tool-redirects.yaml:schema"],
    );
  });
});

describe("toolRedirectFindings", () => {
  const now = new Date("2027-06-01T00:00:00Z");
  const catalog = { tools: [tool("anysub")], products: [product("closed")] };
  const check = (redirects: ToolRedirects) => toolRedirectFindings(redirects, catalog, now).map((f) => `${f.slug}:${f.severity}:${f.code}`);

  it("accepts an active entry that points at an existing tool", () => {
    assert.deepEqual(check({ whishper: { to: "anysub", until: "2027-11-14" } }), []);
  });

  it("rejects an entry whose slug is a tool or a product while it is active", () => {
    assert.deepEqual(check({ anysub: { to: "anysub", until: "2027-11-14" }, closed: { to: "anysub", until: "2027-11-14" } }), [
      "anysub:error:reused-slug",
      "closed:error:reused-slug",
    ]);
  });

  it("frees the slug once the entry has expired, and reports the entry as removable without blocking", () => {
    assert.deepEqual(check({ anysub: { to: "anysub", until: "2027-05-31" } }), ["anysub:warning:expired-redirect"]);
  });

  it("keeps the slug blocked through the last day", () => {
    assert.deepEqual(check({ anysub: { to: "anysub", until: "2027-06-01" } }), ["anysub:error:reused-slug"]);
  });

  it("rejects a target that is not a tool, a product being no target", () => {
    assert.deepEqual(check({ whishper: { to: "nowhere", until: "2027-11-14" }, roxycloud: { to: "closed", until: "2027-11-14" } }), [
      "whishper:error:unknown-redirect-target",
      "roxycloud:error:unknown-redirect-target",
    ]);
  });

  it("rejects a date that matches the format but is not a day", () => {
    assert.deepEqual(check({ whishper: { to: "anysub", until: "2027-02-30" } }), ["whishper:error:invalid-redirect-date"]);
  });
});

describe("the generated catalog", () => {
  async function schema() {
    const root = join(import.meta.dirname, "..");
    const validate = new Ajv2020({ allErrors: true }).compile(
      JSON.parse(await readFile(join(root, "schema/catalog.schema.json"), "utf8")),
    );
    return { validate, catalog: JSON.parse(await readFile(join(root, "generated/catalog.json"), "utf8")) };
  }

  it("matches the schema the site and the API read it against", async () => {
    const { validate, catalog } = await schema();
    assert.ok(validate(catalog), JSON.stringify(validate.errors));
  });

  it("rejects a trend the refresh could not have written", async () => {
    const { validate, catalog } = await schema();
    const [first] = catalog.tools;
    assert.equal(validate({ ...catalog, tools: [{ ...first, trend: { stars: 12 } }] }), false);
    assert.equal(validate({ ...catalog, tools: [{ ...first, trend: 12 }] }), false);
  });

  it("accepts an entry that predates the trend field, which the first refresh fills in", async () => {
    const { validate, catalog } = await schema();
    const { trend: _trend, ...without } = catalog.tools[0];
    assert.ok(validate({ ...catalog, tools: [without] }), JSON.stringify(validate.errors));
  });

  it("accepts a daily star series and rejects one the refresh could not have written", async () => {
    const { validate, catalog } = await schema();
    const [first] = catalog.tools;
    const withSeries = (starHistory: unknown) => validate({ ...catalog, tools: [{ ...first, starHistory }] });
    assert.ok(withSeries({ from: "2026-09-22", stars: [100, 110] }), JSON.stringify(validate.errors));
    assert.equal(withSeries({ from: "2026-09-22T00:00:00Z", stars: [100] }), false);
    assert.equal(withSeries({ from: "2026-09-22", stars: [] }), false);
    assert.equal(withSeries({ from: "2026-09-22", stars: [1.5] }), false);
    assert.equal(withSeries({ from: "2026-09-22", stars: Array.from({ length: 33 }, () => 1) }), false);
  });

  it("accepts the contributor count and platforms the refresh writes, and nothing rawer", async () => {
    const { validate, catalog } = await schema();
    const [first] = catalog.tools;
    const withActivity = (contributors: unknown, platforms: unknown) =>
      validate({ ...catalog, tools: [{ ...first, contributors, platforms }] });
    assert.ok(withActivity({ count: 12, capped: true }, [{ os: "linux", architectures: ["x86_64", "arm64"] }]), JSON.stringify(validate.errors));
    assert.ok(withActivity(null, []), JSON.stringify(validate.errors));
    assert.equal(withActivity({ count: -1, capped: false }, []), false);
    assert.equal(withActivity({ count: 3, capped: false, emails: ["a@b.c"] }, []), false);
    assert.equal(withActivity(null, ["ripgrep-x86_64-unknown-linux-musl.tar.gz"]), false);
    assert.equal(withActivity(null, [{ os: "solaris", architectures: [] }]), false);
  });
});

describe("delisted", () => {
  const entry = (delisted: string) => `name: Bad\nrepository: https://github.com/acme/bad\ncategory: release-automation\ndelisted: ${JSON.stringify(delisted)}\n`;

  async function findingsFor(delisted: string) {
    const root = await mkdtemp(join(tmpdir(), "aa-"));
    await cp(join(import.meta.dirname, "../schema"), join(root, "schema"), { recursive: true });
    await cp(join(import.meta.dirname, "../data/categories.yaml"), join(root, "data/categories.yaml"));
    await cp(join(import.meta.dirname, "../data/groups.yaml"), join(root, "data/groups.yaml"));
    await mkdir(join(root, "data/tools"), { recursive: true });
    await writeFile(join(root, "data/tools/bad.yaml"), entry(delisted));
    return loadCatalog(root);
  }

  it("loads a delisted entry with its reason", async () => {
    const { catalog, findings } = await findingsFor("Hosts malware.");
    assert.deepEqual(findings, []);
    assert.equal(catalog.tools[0]?.delisted, "Hosts malware.");
  });

  it("rejects an empty reason and one past 300 characters", async () => {
    for (const reason of ["", "x".repeat(301)]) {
      const { findings } = await findingsFor(reason);
      assert.deepEqual(findings.map((f) => `${f.slug}:${f.code}`), ["bad:schema"]);
    }
  });

  it("is accepted by the published catalog schema as a top-level list", async () => {
    const validate = new Ajv2020({ allErrors: true }).compile(
      JSON.parse(await readFile(join(import.meta.dirname, "../schema/catalog.schema.json"), "utf8")),
    );
    const catalog = JSON.parse(await readFile(join(import.meta.dirname, "../generated/catalog.json"), "utf8"));
    const delisted = { slug: "bad", name: "Bad", repository: "https://github.com/acme/bad", category: "c", reason: "No." };
    assert.ok(validate({ ...catalog, delisted: [delisted] }), JSON.stringify(validate.errors));
    assert.ok(!validate({ ...catalog, delisted: [{ ...delisted, reason: "" }] }));
  });
});
