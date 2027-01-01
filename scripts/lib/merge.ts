import { isDeepStrictEqual } from "node:util";
import { ownerOf } from "./facts.ts";
import type { ListedCatalog } from "./listed.ts";
import type { Applied } from "./maintainer-apply.ts";
import type { Proposal } from "./maintainer-editorial.ts";
import type { Snapshot } from "./publish.ts";
import { mergeSeries } from "./star-series.ts";
import type { EnrichedTool, OwnerFacts } from "./types.ts";

export interface RefreshedEntry {
  slug: string;
  blob: string;
  tool: EnrichedTool | null;
  owner: OwnerFacts | null;
  applied: Applied[];
  proposed: Proposal[];
}

type RefreshedFacts = Pick<RefreshedEntry, "slug" | "tool" | "owner">;

export function mergeEntries(previous: Snapshot, entries: readonly RefreshedFacts[]): Snapshot {
  const tools = new Map(previous.tools.map((t) => [t.slug, t]));
  const owners = { ...previous.owners };
  for (const { slug, tool, owner } of entries) {
    if (tool) tools.set(slug, withKeptSeries(tools.get(slug), tool));
    else tools.delete(slug);
    if (owner) owners[owner.login] = owner;
  }
  return {
    checkedAt: previous.checkedAt,
    owners,
    tools: [...tools.values()].sort((a, b) => a.slug.localeCompare(b.slug)),
  };
}

export function onlyListed(snapshot: Snapshot, { tools: listed }: ListedCatalog): Snapshot {
  const declared = new Map(listed.map((t) => [t.slug, t]));
  const slugs = new Set(declared.keys());
  const tools = snapshot.tools.flatMap((t) => {
    const entry = declared.get(t.slug);
    return entry ? [{ ...t, replaces: entry.replaces ?? [] }] : [];
  });
  const kept = new Set(tools.map((t) => ownerOf(t.repo.fullName)));
  const orphaned = new Set(snapshot.tools.filter((t) => !slugs.has(t.slug)).map((t) => ownerOf(t.repo.fullName)));
  const owners = Object.fromEntries(Object.entries(snapshot.owners).filter(([login]) => kept.has(login) || !orphaned.has(login)));
  return { ...snapshot, owners, tools };
}

function threeWay<T>(base: ReadonlyMap<string, T>, ours: ReadonlyMap<string, T>, theirs: ReadonlyMap<string, T>): [string, T][] {
  return [...new Set([...ours.keys(), ...theirs.keys()])].flatMap((key): [string, T][] => {
    const changedSinceBase = !isDeepStrictEqual(base.get(key), theirs.get(key));
    const value = (changedSinceBase ? theirs : ours).get(key);
    return value === undefined ? [] : [[key, value]];
  });
}

export function rebaseSnapshot(base: Snapshot, refreshed: Snapshot, current: Snapshot): Snapshot {
  const bySlug = ({ tools }: Snapshot) => new Map(tools.map((t) => [t.slug, t]));
  const byLogin = ({ owners }: Snapshot) => new Map(Object.entries(owners));
  const tools = threeWay(bySlug(base), bySlug(refreshed), bySlug(current)).map(([, tool]) => tool);
  return {
    checkedAt: current.checkedAt > refreshed.checkedAt ? current.checkedAt : refreshed.checkedAt,
    owners: Object.fromEntries(threeWay(byLogin(base), byLogin(refreshed), byLogin(current))),
    tools: tools.sort((a, b) => a.slug.localeCompare(b.slug)),
  };
}

function withKeptSeries(published: EnrichedTool | undefined, refreshed: EnrichedTool): EnrichedTool {
  if (!refreshed.starHistory) return refreshed;
  return { ...refreshed, starHistory: mergeSeries(published?.starHistory, refreshed.starHistory) };
}
