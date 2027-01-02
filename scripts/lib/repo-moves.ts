import { createHash } from "node:crypto";
import { repoPath } from "./github.ts";
import type { GraphQL } from "./graphql.ts";
import { REPOSITORY_SHAPE } from "./facts-graphql.ts";
import { aliasedBatches, aliasedQuery } from "./graphql-batch.ts";
import { printable } from "./maintainer-file.ts";
import type { ProposalHost } from "./maintainer-propose.ts";
import { decideByMarker } from "./maintainer-pull.ts";
import type { Read, RepoFacts, Tool } from "./types.ts";

export const MAX_MOVE_PULLS_PER_RUN = 5;
const MARKER = "repository-move:";

export type Move = Pick<Tool, "slug" | "file" | "repository"> &
  ({ kind: "gone" } | { kind: "renamed"; to: string } | { kind: "taken"; was: number; now: number });

export interface RepositoryIdentity {
  fullName: string;
  databaseId?: number;
}

export interface PublishedIdentity {
  repository: string;
  repo: Pick<RepoFacts, "databaseId">;
}

export type PublishedIdentities = ReadonlyMap<string, PublishedIdentity>;

export type MoveOutcome =
  | { slug: string; result: "opened" | "updated"; number: number }
  | { slug: string; result: "skipped" | "failed"; reason: string };

export interface MoveContext {
  base: string;
  read(file: string): Promise<string>;
  host: ProposalHost;
}

function namesQuery(tools: readonly Pick<Tool, "repository">[]) {
  const declarations: string[] = [];
  const fields: string[] = [];
  const variables: Record<string, string> = {};
  tools.forEach((tool, i) => {
    const [owner = "", name = ""] = repoPath(tool.repository).split("/");
    variables[`o${i}`] = owner;
    variables[`n${i}`] = name;
    declarations.push(`$o${i}: String!`, `$n${i}: String!`);
    fields.push(`r${i}: repository(owner: $o${i}, name: $n${i}) { nameWithOwner databaseId }`);
  });
  return { query: aliasedQuery(declarations, fields), variables };
}

export async function readNames(gql: GraphQL, tools: readonly Pick<Tool, "repository">[]): Promise<Read<RepositoryIdentity>[]> {
  const outcomes = await aliasedBatches(gql, tools, REPOSITORY_SHAPE, {
    alias: "r",
    query: namesQuery,
    read: (node: { nameWithOwner: string; databaseId?: number | null }): RepositoryIdentity => ({
      fullName: node.nameWithOwner,
      ...(node.databaseId ? { databaseId: node.databaseId } : {}),
    }),
    failures: "report",
  });
  return outcomes.map((outcome) => (outcome.status === "failed" ? { status: "unreadable", reason: "GitHub failed on it" } : outcome));
}

export function replacedId(
  tool: Pick<Tool, "repository">,
  before: PublishedIdentity | undefined,
  databaseId: number | undefined,
): { was: number; now: number } | null {
  const was = before?.repo.databaseId;
  if (before?.repository !== tool.repository || was === undefined || databaseId === undefined || was === databaseId) return null;
  return { was, now: databaseId };
}

export function withholdTakenOver<T extends { repo: Pick<RepoFacts, "fullName" | "databaseId"> }>(
  tools: readonly Pick<Tool, "slug" | "repository">[],
  reads: readonly Read<T>[],
  published: PublishedIdentities,
): Read<T>[] {
  return reads.map((read, i): Read<T> => {
    const tool = tools[i];
    if (!tool || read.status !== "read") return read;
    const replaced = replacedId(tool, published.get(tool.slug), read.value.repo.databaseId);
    if (!replaced) return read;
    return { status: "unreadable", reason: `${read.value.repo.fullName} is now a different repository (id ${replaced.now}, was ${replaced.was})` };
  });
}

export function movesOf(tools: readonly Tool[], reads: readonly Read<RepositoryIdentity>[], published: PublishedIdentities): Move[] {
  const moves = tools.flatMap((tool, i): Move[] => {
    const { slug, file, repository } = tool;
    const read = reads[i];
    if (read?.status === "gone") return [{ slug, file, repository, kind: "gone" }];
    if (read?.status !== "read") return [];
    const replaced = replacedId(tool, published.get(slug), read.value.databaseId);
    if (replaced) return [{ slug, file, repository, kind: "taken", ...replaced }];
    if (read.value.fullName.toLowerCase() === repoPath(repository).toLowerCase()) return [];
    return [{ slug, file, repository, kind: "renamed", to: read.value.fullName }];
  });
  const gone = moves.filter((move) => move.kind === "gone").length;
  if (gone * 2 > tools.length) throw new Error(`GitHub answered no repository for ${gone} of ${tools.length} tools, which is the token, not the catalog`);
  return moves;
}

export function moveBranch({ slug }: Move): string {
  return `repository/${slug}`;
}

export function moveTitle(move: Move): string {
  switch (move.kind) {
    case "gone":
      return `fix(catalog): delist ${move.slug}, its repository is gone`;
    case "taken":
      return `fix(catalog): delist ${move.slug}, its repository name is now another repository`;
    case "renamed":
      return `fix(catalog): follow ${move.slug} to ${move.to}`;
  }
}

function findingOf(move: Move): string {
  switch (move.kind) {
    case "gone":
      return `${move.slug} gone`;
    case "taken":
      return `${move.slug} taken ${move.now}`;
    case "renamed":
      return `${move.slug} renamed ${move.to}`;
  }
}

function moveMarker(move: Move): string {
  const finding = findingOf(move);
  return `${MARKER} ${createHash("sha256").update(finding).digest("hex")}`;
}

function moveLines(move: Move): string[] {
  switch (move.kind) {
    case "gone":
      return [
        `${move.repository} no longer answers on GitHub: it was deleted or made private.`,
        "",
        `Until this entry is delisted, the refresh keeps \`${move.slug}\` with its last published facts. Merge to delist it, or close this and fix the entry if the project lives on somewhere else.`,
      ];
    case "taken":
      return [
        `${move.repository} now answers as a different repository: its GitHub id is ${move.now}, it was ${move.was} when the entry was last published.`,
        "",
        `The name was probably reused after the project moved or was deleted. Until this entry names the project's repository, the refresh keeps \`${move.slug}\` with its last published facts instead of taking the stars, language, license and releases of the new repository. Merge to delist it, or close this and point \`repository:\` at where the project lives now.`,
      ];
    case "renamed":
      return [
        `${move.repository} now answers as https://github.com/${move.to}.`,
        "",
        `The refresh still reads it through GitHub's redirect, but does not apply its maintainer file until the entry names the repository it really is. A redirect also follows a transfer to another owner, so check that \`${move.to}\` is still the same project before merging.`,
      ];
  }
}

export function moveBody(move: Move): string {
  return [...moveLines(move), "", "A closed pull request is not opened again for the same finding.", "", `<!-- ${moveMarker(move)} -->`].join("\n");
}

function delistReason(move: Exclude<Move, { kind: "renamed" }>): string {
  switch (move.kind) {
    case "gone":
      return "The repository of this project no longer answers on GitHub. It was deleted or made private.";
    case "taken":
      return `The repository name of this project now belongs to a different GitHub repository (id ${move.now}, it was ${move.was}).`;
  }
}

function delistedYaml(text: string, reason: string): string {
  return `${text.trimEnd()}\ndelisted: ${reason}\n`;
}

function renamedYaml(text: string, { file, repository, to }: Extract<Move, { kind: "renamed" }>): string {
  const lines = text.split("\n");
  const at = lines.indexOf(`repository: ${repository}`);
  if (at === -1) throw new Error(`${file} has no line \`repository: ${repository}\``);
  lines[at] = `repository: https://github.com/${to}`;
  return lines.join("\n");
}

export function movedYaml(text: string, move: Move): string {
  return move.kind === "renamed" ? renamedYaml(text, move) : delistedYaml(text, delistReason(move));
}

async function proposeMove(move: Move, { base, read, host }: MoveContext): Promise<MoveOutcome> {
  const branch = moveBranch(move);
  const body = moveBody(move);
  const decision = decideByMarker(await host.pulls(branch), moveMarker(move));
  if (decision.action === "skip") return { slug: move.slug, result: "skipped", reason: decision.reason };
  const title = moveTitle(move);
  await host.push(branch, base, move.file, movedYaml(await read(move.file), move), title);
  const number = decision.action === "open" ? await host.open(branch, title, body) : decision.number;
  if (decision.action === "update") await host.update(number, title, body);
  return { slug: move.slug, result: decision.action === "open" ? "opened" : "updated", number };
}

export async function proposeMoves(moves: readonly Move[], context: MoveContext): Promise<MoveOutcome[]> {
  const outcomes: MoveOutcome[] = [];
  let pulls = MAX_MOVE_PULLS_PER_RUN;
  for (const move of moves) {
    if (pulls === 0) {
      outcomes.push({ slug: move.slug, result: "skipped", reason: "left to the next run" });
      continue;
    }
    try {
      const outcome = await proposeMove(move, context);
      if (outcome.result !== "skipped") pulls--;
      outcomes.push(outcome);
    } catch (error) {
      outcomes.push({ slug: move.slug, result: "failed", reason: printable((error as Error).message, 300) });
    }
  }
  return outcomes;
}
