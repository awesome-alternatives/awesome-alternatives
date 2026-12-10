import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, it } from "node:test";
import type { Installations } from "../scripts/lib/app.ts";
import type { GqlPulse, GqlRepository } from "../scripts/lib/facts-graphql.ts";
import type { GitHub } from "../scripts/lib/github.ts";
import type { FieldChecks } from "../scripts/lib/maintainer-apply.ts";
import type { GraphQL, GraphQLErrorEntry, GraphQLResponse } from "../scripts/lib/graphql.ts";
import { CATALOG_PATH, publish, type Snapshot } from "../scripts/lib/publish.ts";
import { refreshTools } from "../scripts/lib/refresh-run.ts";
import type { EnrichedTool, Tool } from "../scripts/lib/types.ts";
import { catalogOf, checkout, declared, published } from "./catalog-checkout.ts";

const NOW = new Date("2026-09-26T03:17:00.000Z");
const recorded = JSON.parse(readFileSync(new URL("fixtures/graphql-repositories.json", import.meta.url), "utf8"));
const template = recorded.response.data.r0 as GqlRepository;

function repository(owner: string, name: string): GqlRepository & GqlPulse {
  return {
    ...template,
    newest: { nodes: [] },
    nameWithOwner: `${owner}/${name}`,
    pushedAt: "2026-09-25T00:00:00Z",
    defaultBranchRef: { name: "main", target: { oid: `head-${name}` } },
    latestRelease: null,
    tags: { nodes: [] },
    claim: null,
  };
}

function github(unreadableHistory: ReadonlySet<string>): GraphQL {
  return {
    async query<T>(query: string, variables: Record<string, string>) {
      const data: Record<string, unknown> = {};
      const errors: GraphQLErrorEntry[] = [];
      for (const [key, value] of Object.entries(variables)) {
        const index = key.slice(1);
        if (/\.\.\.(Pulse|Detail)\b/.test(query) && key.startsWith("n")) data[`r${index}`] = repository(variables[`o${index}`] ?? "", value);
        if (query.includes("history(") && key.startsWith("n")) {
          if (unreadableHistory.has(value)) {
            data[`r${index}`] = null;
            errors.push({ path: [`r${index}`, "object", "history"], message: "Something went wrong while executing your query. This may be the result of a timeout" });
          } else {
            const author = { name: "Alice", email: "alice@example.com", user: { login: "alice" } };
            data[`r${index}`] = { object: { history: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [{ oid: `head-${value}`, committedDate: "2026-09-25T00:00:00Z", author }] } } };
          }
        }
        if (query.includes("repositoryOwner") && key.startsWith("l")) {
          data[`o${index}`] = { __typename: "User", login: value, url: `https://github.com/${value}`, name: null, bio: null, websiteUrl: null };
        }
      }
      return { data, errors } as GraphQLResponse<T>;
    },
    spent: () => ({ queries: 0, cost: 0, remaining: null }),
  };
}

const rest: GitHub = {
  async get() {
    return null;
  },
};

function installedOnAcme(): Installations & { lists: number } {
  const installations = {
    lists: 0,
    async list() {
      installations.lists++;
      return { accounts: new Set(["acme"]), repositories: new Set<string>() };
    },
  };
  return installations;
}

const fine = declared("fine", "acme");
const other = declared("other", "acme");
const broken = declared("broken", "bob");

describe("refreshTools", () => {
  it("publishes a tool whose commit history GitHub cannot read, without an active contributor count", async () => {
    const snapshot: Snapshot = { checkedAt: "2026-09-25T03:17:00.000Z", owners: {}, tools: [published(broken, 1, false), published(fine, 1, false)] };
    const root = await checkout(snapshot);
    const installations = installedOnAcme();
    const clients = { gql: github(new Set(["broken"])), gh: rest, anonymous: rest, installations };
    const { tools, owners } = await refreshTools(root, snapshot, clients, [broken, fine], [broken, fine], NOW);

    const bySlug = new Map(tools.map((t) => [t.slug, t]));
    assert.equal(bySlug.get("broken")?.contributors, null);
    assert.deepEqual(bySlug.get("fine")?.contributors, { count: 1, capped: false });
    assert.deepEqual(Object.keys(owners), ["acme", "bob"]);

    await publish(root, catalogOf(broken, fine), { checkedAt: NOW.toISOString(), owners, tools });
    const written = JSON.parse(await readFile(join(root, CATALOG_PATH), "utf8")) as Snapshot;
    assert.deepEqual(
      written.tools.map((t) => [t.slug, t.contributors ?? null]),
      [
        ["broken", null],
        ["fine", { count: 1, capped: false }],
      ],
    );
  });

  it("lists the app's installations once for the whole run, and verifies each tool from that list", async () => {
    const snapshot: Snapshot = { checkedAt: "2026-09-25T03:17:00.000Z", owners: {}, tools: [] };
    const root = await checkout(snapshot);
    const installations = installedOnAcme();
    const clients = { gql: github(new Set()), gh: rest, anonymous: rest, installations };
    const { tools } = await refreshTools(root, snapshot, clients, [fine, other, broken], [fine, other, broken], NOW);
    assert.equal(installations.lists, 1);
    assert.deepEqual(
      tools.map((t) => [t.slug, t.maintainerVerified]),
      [
        ["broken", false],
        ["fine", true],
        ["other", true],
      ],
    );
  });

  it("dates the verification of a tool its .awesome-alternatives file names, and not of one the app verifies", async () => {
    const snapshot: Snapshot = { checkedAt: "2026-09-25T03:17:00.000Z", owners: {}, tools: [] };
    const root = await checkout(snapshot);
    const inner = github(new Set());
    const claimDates: string[][] = [];
    const gql: GraphQL = {
      async query<T>(query: string, variables: Record<string, string>) {
        if (query.includes("root: object(")) {
          claimDates.push(Object.entries(variables).flatMap(([key, value]) => (key.startsWith("n") ? [value] : [])));
          const history = { root: { nodes: [{ committedDate: "2026-09-10T00:00:00Z" }] } };
          const data: Record<string, unknown> = { r0: { root: { text: "fine\n" }, defaultBranchRef: { target: history } } };
          return { data, errors: [] } as GraphQLResponse<T>;
        }
        const answer = await inner.query<Record<string, GqlPulse | null>>(query, variables);
        if (query.includes("...Pulse")) {
          for (const node of Object.values(answer.data ?? {})) {
            if (node?.nameWithOwner === "acme/fine") node.claim = { text: "fine\n" };
          }
        }
        return answer as GraphQLResponse<T>;
      },
      spent: inner.spent,
    };
    const clients = { gql, gh: rest, anonymous: rest, installations: installedOnAcme() };
    const { tools } = await refreshTools(root, snapshot, clients, [fine, other], [fine, other], NOW);
    assert.deepEqual(claimDates, [["fine"]]);
    assert.deepEqual(
      tools.map((t) => [t.slug, t.maintainerVerified, t.verifiedAt]),
      [
        ["fine", true, "2026-09-10T00:00:00.000Z"],
        ["other", true, null],
      ],
    );
  });

  it("applies the factual fields of a tool's own maintainer file, verifies it, and marks which fields came from there", async () => {
    const snapshot: Snapshot = { checkedAt: "2026-09-25T03:17:00.000Z", owners: {}, tools: [published(fine, 1, false), published(other, 1, false)] };
    const root = await checkout(snapshot);
    const inner = github(new Set());
    const gql: GraphQL = {
      async query<T>(query: string, variables: Record<string, string>) {
        const answer = await inner.query<Record<string, GqlPulse | null>>(query, variables);
        if (query.includes("...Pulse")) {
          for (const node of Object.values(answer.data ?? {})) {
            if (node?.nameWithOwner === "acme/fine") node.claim = { text: "tools:\n  fine:\n    path: packages/fine\n  other:\n    path: src\n" };
          }
        }
        return answer as GraphQLResponse<T>;
      },
      spent: inner.spent,
    };
    const checked: string[] = [];
    const checks: FieldChecks = {
      async directoryExists(fullName, _, path) {
        checked.push(`${fullName}:${path}`);
        return true;
      },
      unprovenDeploy: async () => [],
      unreachable: async () => null,
    };
    const clients = { gql, gh: rest, anonymous: rest, installations: null };
    const { tools, applied } = await refreshTools(root, snapshot, clients, [fine, other], [fine, other], NOW, {
      maintainerFiles: { catalog: catalogOf(fine, other), migrationPages: [], checks },
    });
    assert.deepEqual(
      tools.map((t) => [t.slug, t.maintainerVerified, t.path, t.maintainerFields ?? null]),
      [
        ["fine", true, "packages/fine", ["path"]],
        ["other", false, null, null],
      ],
    );
    assert.deepEqual(checked, ["acme/fine:packages/fine"]);
    assert.deepEqual(
      applied.map((a) => [a.slug, a.source.fullName, a.source.commit, a.changes]),
      [["fine", "acme/fine", "head-fine", [{ field: "path", value: "packages/fine" }]]],
    );
  });

  it("keeps the published detail of a repository nothing moved in, unless the run is forced", async () => {
    const snapshot: Snapshot = { checkedAt: "2026-09-25T03:17:00.000Z", owners: {}, tools: [published(other, 1, false)] };
    const root = await checkout(snapshot);
    const run = async (force: boolean) => {
      const inner = github(new Set());
      let details = 0;
      const gql: GraphQL = {
        async query<T>(query: string, variables: Record<string, string>) {
          if (query.includes("...Detail")) details++;
          return inner.query<T>(query, variables);
        },
        spent: inner.spent,
      };
      const { tools } = await refreshTools(root, snapshot, { gql, gh: rest, anonymous: rest, installations: null }, [other], [other], NOW, { force });
      return { details, release: tools[0]?.release ?? null };
    };

    assert.deepEqual(await run(false), { details: 0, release: snapshot.tools[0]?.release });
    assert.deepEqual(await run(true), { details: 1, release: null });
  });

  it("fails loudly when no commit history at all can be read, rather than publishing every tool without a count", async () => {
    const snapshot: Snapshot = { checkedAt: "2026-09-25T03:17:00.000Z", owners: {}, tools: [] };
    const root = await checkout(snapshot);
    const clients = { gql: github(new Set(["fine", "other"])), gh: rest, anonymous: rest, installations: null };
    await assert.rejects(refreshTools(root, snapshot, clients, [fine, other], [fine, other], NOW), /rejected the batch/);
  });

  describe("a repository name reused by another repository", () => {
    const ids = (byName: Record<string, number>): GraphQL => {
      const inner = github(new Set());
      return {
        async query<T>(query: string, variables: Record<string, string>) {
          const answer = await inner.query<Record<string, GqlPulse | null>>(query, variables);
          if (query.includes("...Pulse")) {
            for (const node of Object.values(answer.data ?? {})) {
              if (node) node.databaseId = byName[node.nameWithOwner.split("/")[1] ?? ""] ?? null;
            }
          }
          return answer as GraphQLResponse<T>;
        },
        spent: inner.spent,
      };
    };
    const earlier = (tool: Tool, databaseId?: number, repository = tool.repository): EnrichedTool => {
      const entry = published(tool, 1, false);
      return { ...entry, repository, repo: { ...entry.repo, ...(databaseId ? { databaseId } : {}) } };
    };
    const refresh = async (before: EnrichedTool, gql: GraphQL) => {
      const snapshot: Snapshot = { checkedAt: "2026-09-25T03:17:00.000Z", owners: {}, tools: [before] };
      const clients = { gql, gh: rest, anonymous: rest, installations: null };
      const { tools } = await refreshTools(await checkout(snapshot), snapshot, clients, [fine], [fine], NOW);
      return tools[0];
    };

    it("keeps the published facts when the id changes under the same URL", async () => {
      const kept = await refresh(earlier(fine, 1), ids({ fine: 2 }));
      assert.equal(kept?.repo.databaseId, 1);
      assert.equal(kept?.repo.stars, 1);
    });

    it("publishes the facts and records the id when no earlier run saw one", async () => {
      const read = await refresh(earlier(fine), ids({ fine: 2 }));
      assert.equal(read?.repo.databaseId, 2);
      assert.notEqual(read?.repo.stars, 1);
    });

    it("publishes the facts when the id is the same", async () => {
      const read = await refresh(earlier(fine, 2), ids({ fine: 2 }));
      assert.equal(read?.repo.databaseId, 2);
      assert.notEqual(read?.repo.stars, 1);
    });

    it("publishes the facts once the entry names another repository", async () => {
      const read = await refresh(earlier(fine, 1, "https://github.com/acme/fine_legacy"), ids({ fine: 2 }));
      assert.equal(read?.repo.databaseId, 2);
    });
  });
});
