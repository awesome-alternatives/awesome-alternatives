import type { Catalog } from "./catalog.ts";
import { byCodeUnit } from "./order.ts";
import { replacedSlugs } from "./rules.ts";
import type { DelistedTool, Tool } from "./types.ts";

export interface ListedCatalog extends Catalog {
  delisted: DelistedTool[];
}

type DelistedEntry = Tool & { delisted: string };

export const isDelisted = (tool: Tool): tool is DelistedEntry => tool.delisted !== undefined;

export const checkable = (tools: readonly Tool[], slugs: readonly string[]): Tool[] =>
  tools.filter((t) => slugs.includes(t.slug) && !isDelisted(t));

export function listedCatalog(catalog: Catalog): ListedCatalog {
  const delistedEntries = catalog.tools.filter(isDelisted);
  const delistedSlugs = new Set(delistedEntries.map((t) => t.slug));
  const tools = catalog.tools
    .filter((t) => !isDelisted(t))
    .map((t) => (t.replaces?.some((r) => delistedSlugs.has(r.tool)) ? { ...t, replaces: t.replaces.filter((r) => !delistedSlugs.has(r.tool)) } : t));
  const replaced = replacedSlugs(tools);
  const delisted = delistedEntries
    .map(({ slug, name, repository, category, delisted: reason }) => ({ slug, name, repository, category, reason }))
    .sort((a, b) => byCodeUnit(a.slug, b.slug));
  return { ...catalog, tools, products: catalog.products.filter((p) => replaced.has(p.slug)), delisted };
}
