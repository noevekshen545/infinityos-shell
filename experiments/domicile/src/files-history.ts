/**
 * Bounded file-operation history for the Files app.
 *
 * Entries are deliberately small and JSON-only so they can live in
 * localStorage without touching the user's filesystem.
 */

export type FileHistoryKind =
  | "copy"
  | "move"
  | "trash"
  | "delete"
  | "emptyTrash"
  | "extract"
  | "compress"
  | "restore"
  | "rename"
  | "create"
  | "sendToDesktop";

export type FileHistoryEntry = {
  id: string;
  at: number;
  kind: FileHistoryKind;
  sources: string[];
  target?: string;
  ok: boolean;
  detail?: string;
};

export const FILE_HISTORY_KEY = "infinityos.domicile.files.history";
export const FILE_HISTORY_LIMIT = 200;

const KINDS = new Set<FileHistoryKind>([
  "copy",
  "move",
  "trash",
  "delete",
  "emptyTrash",
  "extract",
  "compress",
  "restore",
  "rename",
  "create",
  "sendToDesktop",
]);

const isEntry = (value: unknown): value is FileHistoryEntry => {
  if (value === null || typeof value !== "object") return false;
  const item = value as Partial<FileHistoryEntry>;
  return (
    typeof item.id === "string" &&
    typeof item.at === "number" &&
    typeof item.kind === "string" &&
    KINDS.has(item.kind as FileHistoryKind) &&
    Array.isArray(item.sources) &&
    item.sources.every((path) => typeof path === "string") &&
    typeof item.ok === "boolean"
  );
};

export const makeHistoryEntry = (
  kind: FileHistoryKind,
  sources: readonly string[],
  options: {
    target?: string;
    ok?: boolean;
    detail?: string;
    at?: number;
    id?: string;
  } = {},
): FileHistoryEntry => ({
  id: options.id ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
  at: options.at ?? Date.now(),
  kind,
  sources: [...sources],
  ...(options.target === undefined || options.target === "" ? {} : { target: options.target }),
  ok: options.ok ?? true,
  ...(options.detail === undefined || options.detail === "" ? {} : { detail: options.detail }),
});

/** Newest first; malformed entries are ignored instead of clearing the list. */
export const parseHistory = (raw: string | null, limit = FILE_HISTORY_LIMIT): FileHistoryEntry[] => {
  if (raw === null || raw === "") return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.filter(isEntry).slice(0, limit);
};

export const appendHistory = (
  entries: readonly FileHistoryEntry[],
  entry: FileHistoryEntry,
  limit = FILE_HISTORY_LIMIT,
): FileHistoryEntry[] => [entry, ...entries.filter((item) => item.id !== entry.id)].slice(0, limit);

export const serialiseHistory = (entries: readonly FileHistoryEntry[]): string =>
  JSON.stringify(entries.slice(0, FILE_HISTORY_LIMIT));

type ReadStorage = { getItem: (key: string) => string | null };
type WriteStorage = { setItem: (key: string, value: string) => void };

export const loadHistory = (
  storage: ReadStorage | null,
  key = FILE_HISTORY_KEY,
): FileHistoryEntry[] => {
  if (storage === null) return [];
  try {
    return parseHistory(storage.getItem(key));
  } catch {
    return [];
  }
};

export const saveHistory = (
  storage: WriteStorage | null,
  entries: readonly FileHistoryEntry[],
  key = FILE_HISTORY_KEY,
): void => {
  if (storage === null) return;
  try {
    storage.setItem(key, serialiseHistory(entries));
  } catch {
    // Storage can be disabled or full; history is a convenience, not state.
  }
};

export const timestampLabel = (at: number): string =>
  new Date(at).toLocaleString(undefined, {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
