export const MAX_TOOLS_PER_REFRESH = 20;
export const COMPARE_FILE_LIMIT = 300;

const TOOL_FILE = /^data\/tools\/([^/]*)\.yaml$/;
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export interface ChangedFile {
  filename: string;
  previous_filename?: string;
}

export type RefreshPlan =
  | { kind: "tools"; changed: string[]; refresh: string[] }
  | { kind: "full"; reason: string }
  | { kind: "none"; reason: string };

type ToolExists = (slug: string) => boolean;

function validSlug(slug: string): string {
  if (!SLUG.test(slug)) throw new Error(`${slug} is not a tool slug`);
  return slug;
}

function sortedUnique(slugs: readonly string[]): string[] {
  return [...new Set(slugs)].sort((a, b) => a.localeCompare(b));
}

function changedSlugs(files: readonly ChangedFile[]): string[] {
  const paths = files.flatMap((file) => [file.filename, file.previous_filename ?? ""]);
  return sortedUnique(paths.flatMap((path) => TOOL_FILE.exec(path)?.[1] ?? []).map(validSlug));
}

const isOtherData = ({ filename }: ChangedFile) => filename.startsWith("data/") && !filename.startsWith("data/tools/");

export function planPush(files: readonly ChangedFile[], exists: ToolExists, fullRefreshPending: boolean): RefreshPlan {
  if (files.length >= COMPARE_FILE_LIMIT) return { kind: "full", reason: "too many files changed to list them all" };
  if (files.some(isOtherData)) return { kind: "none", reason: "data/ paths outside data/tools changed, Refresh runs for this push" };
  const changed = changedSlugs(files);
  if (changed.length === 0) return { kind: "none", reason: "no tool changed" };
  if (changed.length > MAX_TOOLS_PER_REFRESH) return { kind: "full", reason: `${changed.length} tools changed` };
  if (fullRefreshPending) return { kind: "full", reason: "a full refresh is in flight and would overwrite these tools" };
  return { kind: "tools", changed, refresh: changed.filter(exists) };
}

export function planDispatch(input: string, exists: ToolExists): RefreshPlan {
  const slugs = sortedUnique(input.split(/\s+/).filter(Boolean));
  const unknown = slugs.find((slug) => !SLUG.test(slug) || !exists(slug));
  if (unknown !== undefined) throw new Error(`${unknown} is not a tool in data/tools`);
  if (slugs.length === 0 || slugs.length > MAX_TOOLS_PER_REFRESH) {
    throw new Error(`expected between 1 and ${MAX_TOOLS_PER_REFRESH} slugs, got ${slugs.length}`);
  }
  return { kind: "tools", changed: slugs, refresh: slugs };
}
