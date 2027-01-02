import type { Catalog } from "./catalog.ts";
import type { Applied } from "./maintainer-apply.ts";
import { fieldName, withChange } from "./maintainer-fields.ts";
import { catalogGuard } from "./maintainer-guard.ts";
import type { RefreshedEntry } from "./merge.ts";
import type { MigrationPage } from "./migrations.ts";
import type { EnrichedTool, Tool } from "./types.ts";

function withDeclaredFields(published: EnrichedTool, { path, deploy, capabilities, replaces }: Tool, refused: ReadonlySet<string>): EnrichedTool {
  const { maintainerFields, ...rest } = published;
  const fields = maintainerFields?.filter((name) => !refused.has(name)) ?? [];
  return {
    ...rest,
    path: path ?? null,
    deploy: deploy ?? [],
    capabilities: capabilities ?? {},
    replaces: replaces ?? [],
    ...(fields.length ? { maintainerFields: fields } : {}),
  };
}

export function guardApplied(
  entries: readonly RefreshedEntry[],
  catalog: Catalog,
  pages: readonly MigrationPage[],
): { entries: RefreshedEntry[]; applied: Applied[] } {
  const guard = catalogGuard(catalog, pages);
  const declared = new Map(catalog.tools.map((tool) => [tool.slug, tool]));
  const applied: Applied[] = [];
  const guarded = entries.map((entry) => {
    const refused = new Set<string>();
    let tool = declared.get(entry.slug);
    for (const { changes, ...origin } of entry.applied) {
      if (!tool) continue;
      const accepted: Applied["changes"] = [];
      for (const change of changes) {
        const candidate: Tool = withChange(tool, change);
        const problem = guard.introducedError(candidate);
        if (problem) {
          console.error(`${entry.slug}: kept the published value of ${fieldName(change)}: it would make the catalog invalid (${problem})`);
          refused.add(fieldName(change));
        } else {
          guard.accept(candidate);
          accepted.push(change);
          tool = candidate;
        }
      }
      if (accepted.length) applied.push({ ...origin, changes: accepted });
    }
    return refused.size && tool && entry.tool ? { ...entry, tool: withDeclaredFields(entry.tool, tool, refused) } : entry;
  });
  return { entries: guarded, applied };
}
