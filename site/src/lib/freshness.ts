import type { EnrichedTool } from "../../../scripts/lib/types.ts";
import { REPO } from "./repo.ts";

export type Dated = Pick<EnrichedTool, "editedAt" | "factsChangedAt"> & {
  release: { publishedAt: string | null } | null;
};

export function lastModified(tool: Dated): string {
  return [tool.release?.publishedAt ?? null, tool.factsChangedAt]
    .filter((date): date is string => date !== null)
    .reduce((latest, date) => (Date.parse(date) > Date.parse(latest) ? date : latest), tool.editedAt);
}

export function historyUrl(slug: string): string {
  return `${REPO}/commits/main/data/tools/${slug}.yaml`;
}
