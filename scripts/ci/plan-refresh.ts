import { existsSync } from "node:fs";
import { appendFile, readFile } from "node:fs/promises";
import { type ChangedFile, planDispatch, planPush } from "../lib/refresh-plan.ts";

const { EVENT, SLUGS = "", CHANGED_FILES, FULL_REFRESH_PENDING, GITHUB_OUTPUT } = process.env;
if (!GITHUB_OUTPUT || (EVENT === "push" && !CHANGED_FILES)) {
  console.error("usage: EVENT=... GITHUB_OUTPUT=... [CHANGED_FILES=... | SLUGS=...] node scripts/ci/plan-refresh.ts");
  process.exit(2);
}

const exists = (slug: string) => existsSync(`data/tools/${slug}.yaml`);
const plan =
  EVENT === "push"
    ? planPush(JSON.parse(await readFile(CHANGED_FILES!, "utf8")) as ChangedFile[], exists, Number(FULL_REFRESH_PENDING) > 0)
    : planDispatch(SLUGS, exists);

if (plan.kind !== "tools") console.log(`::notice::${plan.reason}`);

const changed = plan.kind === "tools" ? plan.changed.join(" ") : "";
const refresh = plan.kind === "tools" ? plan.refresh : [];
await appendFile(GITHUB_OUTPUT, `full=${plan.kind === "full"}\nchanged=${changed}\nrefresh=${JSON.stringify(refresh)}\n`);
