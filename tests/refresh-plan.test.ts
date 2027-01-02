import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { COMPARE_FILE_LIMIT, MAX_TOOLS_PER_REFRESH, planDispatch, planPush } from "../scripts/lib/refresh-plan.ts";

const exists = (slug: string) => slug !== "gone";
const files = (...filenames: string[]) => filenames.map((filename) => ({ filename }));
const toolFiles = (count: number) => files(...Array.from({ length: count }, (_, i) => `data/tools/t${i}.yaml`));

describe("planPush", () => {
  it("refreshes a changed tool", () => {
    assert.deepEqual(planPush(files("data/tools/a.yaml", "README.md"), exists, false), { kind: "tools", changed: ["a"], refresh: ["a"] });
  });

  it("keeps a removed tool in the changes but has nothing to read for it", () => {
    assert.deepEqual(planPush(files("data/tools/gone.yaml"), exists, false), { kind: "tools", changed: ["gone"], refresh: [] });
  });

  it("takes both names of a renamed tool", () => {
    const renamed = [{ filename: "data/tools/a.yaml", previous_filename: "data/tools/gone.yaml" }];
    assert.deepEqual(planPush(renamed, exists, false), { kind: "tools", changed: ["a", "gone"], refresh: ["a"] });
  });

  it("does nothing when another data/ path already starts the full refresh", () => {
    assert.equal(planPush(files("data/tools/a.yaml", "data/products/p.yaml"), exists, false).kind, "none");
  });

  it("does nothing when no tool changed", () => {
    assert.equal(planPush(files("data/tools/README.md"), exists, false).kind, "none");
  });

  it("asks for the full refresh above the batch limit and not at it", () => {
    assert.equal(planPush(toolFiles(MAX_TOOLS_PER_REFRESH), exists, false).kind, "tools");
    assert.equal(planPush(toolFiles(MAX_TOOLS_PER_REFRESH + 1), exists, false).kind, "full");
  });

  it("asks for the full refresh when the comparison is truncated", () => {
    const truncated = files(...Array.from({ length: COMPARE_FILE_LIMIT }, (_, i) => `site/${i}`));
    assert.equal(planPush(truncated, exists, false).kind, "full");
  });

  it("restarts a full refresh in flight, which would overwrite the tools with its older snapshot", () => {
    assert.equal(planPush(files("data/tools/a.yaml"), exists, true).kind, "full");
    assert.equal(planPush(files("site/a"), exists, true).kind, "none");
  });

  it("refuses a file name that is not a slug", () => {
    assert.throws(() => planPush(files("data/tools/$(id).yaml"), exists, false), /not a tool slug/);
  });
});

describe("planDispatch", () => {
  it("refreshes each slug once", () => {
    assert.deepEqual(planDispatch(" b a  b ", exists), { kind: "tools", changed: ["a", "b"], refresh: ["a", "b"] });
  });

  it("refuses unknown tools, an empty list and an oversized one", () => {
    assert.throws(() => planDispatch("gone", exists), /not a tool in data\/tools/);
    assert.throws(() => planDispatch("../a", exists), /not a tool in data\/tools/);
    assert.throws(() => planDispatch("  ", exists), /got 0/);
    const many = Array.from({ length: MAX_TOOLS_PER_REFRESH + 1 }, (_, i) => `t${i}`).join(" ");
    assert.throws(() => planDispatch(many, exists), /got 21/);
  });
});
