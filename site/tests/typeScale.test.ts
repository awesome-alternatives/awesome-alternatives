import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

const SRC = new URL("../src/", import.meta.url);

const styles = readdirSync(SRC, { recursive: true, encoding: "utf8" })
  .filter((path) => /\.(css|astro)$/.test(path))
  .map((path) => readFileSync(new URL(path, SRC), "utf8"))
  .join("\n");

const defined = new Set([...styles.matchAll(/--(step-[a-z0-9]+):/g)].map((match) => match[1]));
const used = new Set([...styles.matchAll(/var\(--(step-[a-z0-9]+)\)/g)].map((match) => match[1]));
const declared = (property: string) =>
  [...styles.matchAll(new RegExp(`[\\s;{"]${property}:\\s*([^;}"]+)`, "g"))].map((match) => match[1].trim());

test("every font size is a type step, relative to its parent, or inherited", () => {
  const sizes = declared("font-size");
  assert.ok(sizes.length > 0);
  for (const size of sizes) {
    assert.match(size, /^(var\(--step-[a-z0-9]+\)|[\d.]+em|inherit)$/, size);
  }
});

test("the font shorthand never sets a raw size", () => {
  for (const font of declared("font")) {
    assert.match(font, /^(inherit$|var\(--step-[a-z0-9]+\)\/)/, font);
  }
});

test("type steps are all defined and all used", () => {
  assert.deepEqual([...used].sort(), [...defined].sort());
});
