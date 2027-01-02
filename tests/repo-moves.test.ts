import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import { Ajv2020 } from "ajv/dist/2020.js";
import { parse } from "yaml";
import type { GraphQL, GraphQLErrorEntry, GraphQLResponse } from "../scripts/lib/graphql.ts";
import { createProposalHost } from "../scripts/lib/maintainer-host.ts";
import type { ProposalHost } from "../scripts/lib/maintainer-propose.ts";
import type { PullSummary } from "../scripts/lib/maintainer-pull.ts";
import {
  MAX_MOVE_PULLS_PER_RUN,
  type Move,
  moveBody,
  movedYaml,
  movesOf,
  proposeMoves,
  readNames,
  type RepositoryIdentity,
  withholdTakenOver,
} from "../scripts/lib/repo-moves.ts";
import { BEHIND_ALLOW_LIST, GONE, type Read, type Tool } from "../scripts/lib/types.ts";

const COMMIT = "0123456789abcdef0123456789abcdef01234567";

function tool(slug: string, fullName = `acme/${slug}`): Tool {
  return { slug, name: slug, repository: `https://github.com/${fullName}`, category: "search", file: `data/tools/${slug}.yaml` };
}

const read = (fullName: string, databaseId?: number): Read<RepositoryIdentity> => ({
  status: "read",
  value: { fullName, ...(databaseId ? { databaseId } : {}) },
});
const published = (slug: string, databaseId?: number, repository = `https://github.com/acme/${slug}`) =>
  new Map([[slug, { repository, repo: { ...(databaseId ? { databaseId } : {}) } }]]);
const entry = (slug: string) => ({ slug, file: `data/tools/${slug}.yaml`, repository: `https://github.com/acme/${slug}` });
const gone = (slug: string): Move => ({ ...entry(slug), kind: "gone" });
const renamed = (slug: string, to: string): Move => ({ ...entry(slug), kind: "renamed", to });
const taken = (slug: string, was: number, now: number): Move => ({ ...entry(slug), kind: "taken", was, now });
const NONE = new Map();

describe("movesOf", () => {
  it("reports a repository GitHub no longer has and one that answers under another name", () => {
    const tools = [tool("a"), tool("b"), tool("c")];
    assert.deepEqual(movesOf(tools, [GONE, read("other/b"), read("acme/c")], NONE), [gone("a"), renamed("b", "other/b")]);
  });

  it("ignores a change of case, which GitHub resolves without a redirect", () => {
    assert.deepEqual(movesOf([tool("a", "Acme/A"), tool("b")], [read("acme/a"), read("acme/b")], NONE), []);
  });

  it("proposes nothing for a repository it could not read", () => {
    const unreadable: Read<string> = { status: "unreadable", reason: "502" };
    assert.deepEqual(movesOf([tool("a"), tool("b"), tool("c")], [BEHIND_ALLOW_LIST, unreadable, read("acme/c")], NONE), []);
  });

  it("reports a repository whose id changed under the same URL, even though the name still resolves", () => {
    assert.deepEqual(movesOf([tool("a")], [read("acme/a", 2)], published("a", 1)), [taken("a", 1, 2)]);
  });

  it("reports nothing for the same id, for an id nothing recorded yet, or for a read without an id", () => {
    assert.deepEqual(movesOf([tool("a")], [read("acme/a", 1)], published("a", 1)), []);
    assert.deepEqual(movesOf([tool("a")], [read("acme/a", 2)], published("a")), []);
    assert.deepEqual(movesOf([tool("a")], [read("acme/a")], published("a", 1)), []);
  });

  it("still reports a rename as one when the id is the same", () => {
    assert.deepEqual(movesOf([tool("b")], [read("other/b", 1)], published("b", 1)), [renamed("b", "other/b")]);
  });

  it("does not report an id change once the entry names another repository than the one published", () => {
    const moved = published("a", 1, "https://github.com/acme/a_old");
    assert.deepEqual(movesOf([tool("a")], [read("acme/a", 2)], moved), []);
  });

  it("refuses when most repositories look gone, which means the token sees nothing", () => {
    assert.throws(() => movesOf([tool("a"), tool("b"), tool("c")], [GONE, GONE, read("acme/c")], NONE), /2 of 3 tools/);
  });
});

describe("readNames", () => {
  it("reads the name GitHub answers with, and a missing repository as gone", async () => {
    const gql: GraphQL = {
      async query<T>() {
        return { data: { r0: { nameWithOwner: "other/a" }, r1: null }, errors: [{ type: "NOT_FOUND", path: ["r1"], message: "Could not resolve" }] } as GraphQLResponse<T>;
      },
      spent: () => ({ queries: 1, cost: 1, remaining: null }),
    };
    assert.deepEqual(await readNames(gql, [tool("a"), tool("b")]), [read("other/a"), GONE]);
  });

  it("reads the id of the repository with the name", async () => {
    const gql: GraphQL = {
      async query<T>() {
        const errors: GraphQLErrorEntry[] = [];
        return { data: { r0: { nameWithOwner: "acme/a", databaseId: 42 } }, errors } as GraphQLResponse<T>;
      },
      spent: () => ({ queries: 1, cost: 1, remaining: null }),
    };
    assert.deepEqual(await readNames(gql, [tool("a")]), [read("acme/a", 42)]);
  });
});

describe("withholdTakenOver", () => {
  const facts = (databaseId: number): Read<{ repo: { fullName: string; databaseId: number } }> => ({
    status: "read",
    value: { repo: { fullName: "acme/a", databaseId } },
  });

  it("turns a read whose id changed under the same URL into an unreadable one", () => {
    assert.deepEqual(withholdTakenOver([tool("a")], [facts(2)], published("a", 1)), [
      { status: "unreadable", reason: "acme/a is now a different repository (id 2, was 1)" },
    ]);
  });

  it("passes through a read with the same id and one nothing was published for", () => {
    assert.deepEqual(withholdTakenOver([tool("a")], [facts(1)], published("a", 1)), [facts(1)]);
    assert.deepEqual(withholdTakenOver([tool("a")], [facts(2)], NONE), [facts(2)]);
  });

  it("passes through a repository that is gone", () => {
    assert.deepEqual(withholdTakenOver([tool("a")], [GONE], published("a", 1)), [GONE]);
  });
});

describe("movedYaml", () => {
  const ENTRY = "name: b\nrepository: https://github.com/acme/b\npath: packages/b\ncategory: search\n";

  it("points the entry at the new name and leaves every other line alone", () => {
    assert.equal(movedYaml(ENTRY, renamed("b", "other/b")), "name: b\nrepository: https://github.com/other/b\npath: packages/b\ncategory: search\n");
  });

  it("delists the entry of a gone repository and keeps every other line", () => {
    assert.equal(movedYaml(ENTRY, gone("b")), `${ENTRY}delisted: The repository of this project no longer answers on GitHub. It was deleted or made private.\n`);
  });

  it("delists the entry of a taken-over repository with both ids", () => {
    assert.equal(
      movedYaml(ENTRY, taken("b", 1, 2)),
      `${ENTRY}delisted: The repository name of this project now belongs to a different GitHub repository (id 2, it was 1).\n`,
    );
  });

  it("puts the delisting on its own line when the file does not end with a newline", () => {
    assert.equal(parse(movedYaml(ENTRY.trimEnd(), gone("b"))).category, "search");
  });

  it("writes reasons that parse as one string the schema accepts", async () => {
    const schema = JSON.parse(await readFile(new URL("../schema/tool.schema.json", import.meta.url), "utf8"));
    const validate = new Ajv2020().compile(schema);
    for (const move of [gone("b"), taken("b", Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER - 1)]) {
      const delisted: unknown = parse(movedYaml(ENTRY, move));
      assert.ok(validate(delisted), JSON.stringify(validate.errors));
    }
  });

  it("refuses an entry that does not spell the repository the catalog read", () => {
    assert.throws(() => movedYaml("repository: 'https://github.com/acme/b'\n", renamed("b", "other/b")), /no line/);
  });
});

describe("proposeMoves", () => {
  interface Recorded {
    pushed: [string, string, string][];
    opened: [string, string][];
    updated: number[];
  }

  function host(pulls: (branch: string) => PullSummary[] = () => []): ProposalHost & { recorded: Recorded } {
    const recorded: Recorded = { pushed: [], opened: [], updated: [] };
    return {
      recorded,
      async pulls(branch) {
        if (branch === "repository/broken") throw new Error("GitHub 502");
        return pulls(branch);
      },
      async push(branch, _, file, text) {
        recorded.pushed.push([branch, file, text]);
      },
      async open(branch, title) {
        recorded.opened.push([branch, title]);
        return 7;
      },
      async update(number) {
        recorded.updated.push(number);
      },
    };
  }

  const context = (fake: ProposalHost) => ({ base: COMMIT, read: async () => "repository: https://github.com/acme/b\n", host: fake });

  it("opens a pull request that delists a gone entry and one that renames a moved one", async () => {
    const fake = host();
    const outcomes = await proposeMoves([gone("a"), renamed("b", "other/b")], context(fake));
    assert.deepEqual(outcomes, [
      { slug: "a", result: "opened", number: 7 },
      { slug: "b", result: "opened", number: 7 },
    ]);
    assert.deepEqual(fake.recorded.pushed, [
      ["repository/a", "data/tools/a.yaml", movedYaml("repository: https://github.com/acme/b\n", gone("a"))],
      ["repository/b", "data/tools/b.yaml", "repository: https://github.com/other/b\n"],
    ]);
    assert.deepEqual(fake.recorded.opened, [
      ["repository/a", "fix(catalog): delist a, its repository is gone"],
      ["repository/b", "fix(catalog): follow b to other/b"],
    ]);
  });

  it("opens a pull request that delists the entry of a taken-over repository and says why", async () => {
    const fake = host();
    assert.deepEqual(await proposeMoves([taken("a", 1, 2)], context(fake)), [{ slug: "a", result: "opened", number: 7 }]);
    assert.deepEqual(fake.recorded.pushed, [["repository/a", "data/tools/a.yaml", movedYaml("repository: https://github.com/acme/b\n", taken("a", 1, 2))]]);
    assert.deepEqual(fake.recorded.opened, [["repository/a", "fix(catalog): delist a, its repository name is now another repository"]]);
    assert.match(moveBody(taken("a", 1, 2)), /id is 2, it was 1/);
  });

  it("proposes again when the name is taken over by yet another repository", async () => {
    const closed = [{ number: 3, state: "closed" as const, body: moveBody(taken("a", 1, 2)) }];
    const fake = host(() => closed);
    assert.deepEqual(await proposeMoves([taken("a", 1, 2)], context(fake)), [{ slug: "a", result: "skipped", reason: "#3 proposed the same content and was closed" }]);
    assert.deepEqual(await proposeMoves([taken("a", 1, 3)], context(fake)), [{ slug: "a", result: "opened", number: 7 }]);
  });

  it("does not reopen a finding a person closed, but does once the repository moves again", async () => {
    const closed = [{ number: 3, state: "closed" as const, body: moveBody(renamed("b", "other/b")) }];
    const fake = host(() => closed);
    assert.deepEqual(await proposeMoves([renamed("b", "other/b")], context(fake)), [
      { slug: "b", result: "skipped", reason: "#3 proposed the same content and was closed" },
    ]);
    assert.deepEqual(await proposeMoves([renamed("b", "third/b")], context(fake)), [{ slug: "b", result: "opened", number: 7 }]);
  });

  it("updates the open pull request of a tool rather than opening a second one", async () => {
    const fake = host(() => [{ number: 5, state: "open", body: moveBody(renamed("b", "other/b")) }]);
    assert.deepEqual(await proposeMoves([renamed("b", "third/b")], context(fake)), [{ slug: "b", result: "updated", number: 5 }]);
    assert.deepEqual(fake.recorded.updated, [5]);
  });

  it("keeps going past a failure and opens at most a few pull requests a run", async () => {
    const moves = [gone("broken"), ...Array.from({ length: MAX_MOVE_PULLS_PER_RUN + 1 }, (_, i) => gone(`t${i}`))];
    const outcomes = await proposeMoves(moves, context(host()));
    assert.deepEqual(outcomes[0], { slug: "broken", result: "failed", reason: "GitHub 502" });
    assert.equal(outcomes.filter((o) => o.result === "opened").length, MAX_MOVE_PULLS_PER_RUN);
    assert.deepEqual(outcomes.at(-1), { slug: `t${MAX_MOVE_PULLS_PER_RUN}`, result: "skipped", reason: "left to the next run" });
  });
});

describe("the proposal host", () => {
  it("writes the new text over the file on the branch", async () => {
    const calls: [string, string, unknown][] = [];
    const fetchImpl = (async (url: string, init: RequestInit) => {
      calls.push([init.method ?? "GET", url.replace("https://api.github.com", ""), init.body ? JSON.parse(String(init.body)) : undefined]);
      const body = init.method === "GET" ? { sha: "blob" } : {};
      return new Response(JSON.stringify(body), { status: 200 });
    }) as typeof fetch;
    await createProposalHost("org/repo", "token", fetchImpl).push("repository/a", COMMIT, "data/tools/a.yaml", "name: a\n", "delist a");
    assert.deepEqual(calls.at(-1), [
      "PUT",
      "/repos/org/repo/contents/data/tools/a.yaml",
      { message: "delist a", content: Buffer.from("name: a\n").toString("base64"), sha: "blob", branch: "repository/a" },
    ]);
  });
});
