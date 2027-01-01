import { readFile, rename, writeFile } from "node:fs/promises";
import type { CommitWindow } from "./commit-window.ts";
import { type WindowRow, windowOf, windowRow } from "./facts-db.ts";

type FileRow = Omit<WindowRow, "walked_at"> & { walked_at: string };

export async function loadWindowFile(path: string): Promise<Map<string, CommitWindow>> {
  try {
    const rows = JSON.parse(await readFile(path, "utf8")) as FileRow[];
    const windows = new Map(rows.map((row) => windowOf({ ...row, walked_at: new Date(row.walked_at) })));
    console.log(`read the last commit walk of ${windows.size} repositories`);
    return windows;
  } catch (error) {
    console.error(`reading the last commit walks failed, every history is walked in full: ${error instanceof Error ? error.message : error}`);
    return new Map();
  }
}

export async function saveWindowFile(
  path: string,
  stored: ReadonlyMap<string, CommitWindow>,
  walked: ReadonlyMap<string, CommitWindow>,
  listed: readonly string[],
): Promise<void> {
  const kept = new Set(listed.map((fullName) => fullName.toLowerCase()));
  const rows = [...new Map([...stored, ...walked])]
    .filter(([repository]) => kept.has(repository.toLowerCase()))
    .map(([repository, window]) => windowRow(repository, window));
  try {
    await writeFile(`${path}.tmp`, JSON.stringify(rows));
    await rename(`${path}.tmp`, path);
    console.log(`kept the last commit walk of ${rows.length} repositories`);
  } catch (error) {
    console.error(`keeping the last commit walks failed: ${error instanceof Error ? error.message : error}`);
  }
}
