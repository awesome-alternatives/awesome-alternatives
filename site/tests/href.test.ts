import assert from "node:assert/strict";
import { test } from "node:test";

import { toolWebsite, webHref } from "../src/lib/href.ts";

test("webHref keeps http and https links as they are", () => {
  for (const url of ["https://example.com/docs", "http://example.com", "HTTPS://EXAMPLE.COM"]) {
    assert.equal(webHref(url), url);
  }
});

test("webHref refuses every other scheme, including ones a browser would still run", () => {
  for (const url of [
    "javascript:alert(1)",
    "JavaScript:alert(1)",
    " javascript:alert(1)",
    "java\tscript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "vbscript:msgbox(1)",
    "//example.com",
    "example.com",
    "",
  ]) {
    assert.equal(webHref(url), null, url);
  }
  assert.equal(webHref(null), null);
  assert.equal(webHref(undefined), null);
});

const GITHUB_HOMEPAGE = "https://repo-homepage.example";
const OWN_WEBSITE = "https://tool.example";

test("toolWebsite prefers the entry's website over the GitHub homepage", () => {
  assert.equal(toolWebsite({ website: OWN_WEBSITE, repo: { homepage: GITHUB_HOMEPAGE } }), OWN_WEBSITE);
});

test("toolWebsite falls back to the GitHub homepage when the entry has no website", () => {
  assert.equal(toolWebsite({ repo: { homepage: GITHUB_HOMEPAGE } }), GITHUB_HOMEPAGE);
});

test("toolWebsite is null when neither is set", () => {
  assert.equal(toolWebsite({ repo: { homepage: null } }), null);
});

test("toolWebsite never returns a non-web link and skips a bad website for a good homepage", () => {
  assert.equal(toolWebsite({ website: "javascript:alert(1)", repo: { homepage: GITHUB_HOMEPAGE } }), GITHUB_HOMEPAGE);
  assert.equal(toolWebsite({ website: "javascript:alert(1)", repo: { homepage: "data:text/html,x" } }), null);
});
