/**
 * Reversible file-operation journal for the Files app.
 *
 * The journal is intentionally in-memory: a restart, another process or a
 * removable disk can invalidate every recorded path.  Each entry stores the
 * exact argv-free steps needed to undo and redo one user action, so the UI
 * never guesses an inverse from the current directory listing.
 *
 * Permanent deletes and "Empty Trash" are not journaled.  There is no data to
 * restore once those commands finish, and pretending otherwise would be
 * worse than a disabled Undo button.
 */

export type UndoKind =
  | "copy"
  | "move"
  | "rename"
  | "trash"
  | "extract"
  | "compress"
  | "createFolder"
  | "createFile";

export type UndoStep =
  /** Move a path back or forward. Applied only when the destination is free. */
  | { op: "move"; from: string; to: string }
  /** Copy a path forward (redo of a copy). */
  | { op: "copy"; from: string; to: string }
  /** Remove a file or a directory tree created by an operation. */
  | { op: "remove"; path: string; recursive: boolean }
  /** Remove an empty directory (undo of New Folder). */
  | { op: "rmdir"; path: string }
  | { op: "mkdir"; path: string }
  | { op: "touch"; path: string }
  /** Move a path to Trash (redo of a trash action). */
  | { op: "trash"; path: string }
  /** Restore a path from Trash by its original location. */
  | { op: "restoreTrash"; path: string }
  /** Re-run a command that created an archive or extracted one. */
  | { op: "run"; argv: string[]; cwd?: string };

export type UndoAction = {
  id: string;
  at: number;
  kind: UndoKind;
  /** Paths shown in the confirmation dialog and the status toast. */
  paths: string[];
  undoSteps: UndoStep[];
  redoSteps: UndoStep[];
  /**
   * True when Undo deletes data that the operation created (copies, new files,
   * extracted folders and archives).  The UI must ask before applying it.
   */
  destructiveUndo: boolean;
};

export const UNDO_LIMIT = 50;

let sequence = 0;

const nextId = (): string => {
  sequence += 1;
  return `${Date.now().toString(36)}-${sequence.toString(36)}-${Math.random()
    .toString(36)
    .slice(2, 6)}`;
};

const makeAction = (
  kind: UndoKind,
  paths: readonly string[],
  undoSteps: readonly UndoStep[],
  redoSteps: readonly UndoStep[],
  options: { destructiveUndo?: boolean; at?: number; id?: string } = {},
): UndoAction => ({
  id: options.id ?? nextId(),
  at: options.at ?? Date.now(),
  kind,
  paths: [...paths],
  undoSteps: undoSteps.map((step) => ({ ...step })),
  redoSteps: redoSteps.map((step) => ({ ...step })),
  destructiveUndo: options.destructiveUndo ?? false,
});

export const renameAction = (
  oldPath: string,
  newPath: string,
  options: { at?: number; id?: string } = {},
): UndoAction =>
  makeAction(
    "rename",
    [oldPath, newPath],
    [{ op: "move", from: newPath, to: oldPath }],
    [{ op: "move", from: oldPath, to: newPath }],
    options,
  );

/** A batch rename is one user action even though it moves several paths. */
export const renamesAction = (
  renames: readonly { source: string; target: string }[],
  options: { at?: number; id?: string } = {},
): UndoAction => {
  const valid = uniqueMoves(renames);
  return makeAction(
    "rename",
    valid.flatMap((rename) => [rename.source, rename.target]),
    valid.map((rename) => ({ op: "move", from: rename.target, to: rename.source })),
    valid.map((rename) => ({ op: "move", from: rename.source, to: rename.target })),
    options,
  );
};

/** Keep the first occurrence of each source -> target pair. */
const uniqueMoves = (
  moves: readonly { source: string; target: string }[],
): { source: string; target: string }[] => {
  const seen = new Set<string>();
  const valid: { source: string; target: string }[] = [];
  for (const move of moves) {
    if (move.source === move.target) continue;
    const key = `${move.source}\0${move.target}`;
    if (seen.has(key)) continue;
    seen.add(key);
    valid.push(move);
  }
  return valid;
};

export const moveAction = (
  moves: readonly { source: string; target: string }[],
  options: { at?: number; id?: string } = {},
): UndoAction => {
  const valid = uniqueMoves(moves);
  const undoSteps: UndoStep[] = valid.map((move) => ({
    op: "move",
    from: move.target,
    to: move.source,
  }));
  const redoSteps: UndoStep[] = valid.map((move) => ({
    op: "move",
    from: move.source,
    to: move.target,
  }));
  return makeAction(
    "move",
    valid.map((move) => move.source),
    undoSteps,
    redoSteps,
    options,
  );
};

export const copyAction = (
  copies: readonly { source: string; target: string }[],
  options: { at?: number; id?: string } = {},
): UndoAction => {
  const valid = uniqueMoves(copies);
  const undoSteps: UndoStep[] = valid.map((copy) => ({
    op: "remove",
    path: copy.target,
    recursive: true,
  }));
  const redoSteps: UndoStep[] = valid.map((copy) => ({
    op: "copy",
    from: copy.source,
    to: copy.target,
  }));
  return makeAction(
    "copy",
    valid.map((copy) => copy.source),
    undoSteps,
    redoSteps,
    { ...options, destructiveUndo: true },
  );
};

export const trashAction = (
  paths: readonly string[],
  options: { at?: number; id?: string } = {},
): UndoAction => {
  const unique = [...new Set(paths)];
  return makeAction(
    "trash",
    unique,
    unique.map((path) => ({ op: "restoreTrash", path })),
    unique.map((path) => ({ op: "trash", path })),
    options,
  );
};

export const extractAction = (
  archive: string,
  target: string,
  argv: readonly string[],
  options: { at?: number; id?: string; cwd?: string } = {},
): UndoAction =>
  makeAction(
    "extract",
    [archive, target],
    [{ op: "remove", path: target, recursive: true }],
    [{ op: "run", argv: [...argv], ...(options.cwd === undefined ? {} : { cwd: options.cwd }) }],
    { ...options, destructiveUndo: true },
  );

export const compressAction = (
  archive: string,
  argv: readonly string[],
  options: { at?: number; id?: string; cwd?: string } = {},
): UndoAction =>
  makeAction(
    "compress",
    [archive],
    [{ op: "remove", path: archive, recursive: false }],
    [{ op: "run", argv: [...argv], ...(options.cwd === undefined ? {} : { cwd: options.cwd }) }],
    { ...options, destructiveUndo: true },
  );

export const createFolderAction = (
  path: string,
  options: { at?: number; id?: string } = {},
): UndoAction =>
  makeAction(
    "createFolder",
    [path],
    [{ op: "rmdir", path }],
    [{ op: "mkdir", path }],
    options,
  );

export const createFileAction = (
  path: string,
  options: { at?: number; id?: string } = {},
): UndoAction =>
  makeAction(
    "createFile",
    [path],
    [{ op: "remove", path, recursive: false }],
    [{ op: "touch", path }],
    { ...options, destructiveUndo: true },
  );

/**
 * A recorded path must stay absolute and may not be the filesystem root.
 * `home` is optional because the desktop may not have resolved it yet.
 * The check is deliberately conservative; the caller also confirms any
 * destructive step before running it.
 */
export const isSafeJournalPath = (path: string, home?: string): boolean => {
  if (path === "" || !path.startsWith("/")) return false;
  const trimmed = path.replace(/\/+$/, "");
  if (trimmed === "" || trimmed === "/") return false;
  if (home !== undefined && trimmed === home.replace(/\/+$/, "")) return false;
  return !path.split("/").includes("..");
};

export const isSafeAction = (action: UndoAction, home?: string): boolean => {
  if (action.paths.length === 0) return false;
  if (!action.paths.every((path) => isSafeJournalPath(path, home))) return false;
  const stepPaths = [...action.undoSteps, ...action.redoSteps].flatMap((step) => {
    switch (step.op) {
      case "move":
      case "copy":
        return [step.from, step.to];
      case "remove":
      case "rmdir":
      case "mkdir":
      case "touch":
      case "trash":
      case "restoreTrash":
        return [step.path];
      default:
        return [];
    }
  });
  return stepPaths.every((path) => isSafeJournalPath(path, home));
};

/** Newest-first, bounded undo stack. Recording a new action clears redo. */
export const pushUndo = (
  undo: readonly UndoAction[],
  action: UndoAction,
  limit = UNDO_LIMIT,
): { undo: UndoAction[]; redo: UndoAction[] } => ({
  undo: [action, ...undo.filter((item) => item.id !== action.id)].slice(0, limit),
  redo: [],
});

/** Push an already-popped action back after a failed Undo. */
export const pushBackUndo = (
  undo: readonly UndoAction[],
  action: UndoAction,
  limit = UNDO_LIMIT,
): UndoAction[] => [action, ...undo.filter((item) => item.id !== action.id)].slice(0, limit);

/** Push an already-popped action back after a failed Redo. */
export const pushBackRedo = (
  redo: readonly UndoAction[],
  action: UndoAction,
  limit = UNDO_LIMIT,
): UndoAction[] => [action, ...redo.filter((item) => item.id !== action.id)].slice(0, limit);

/** Undo/redo entries that depended on Trash must die with an Empty Trash. */
export const dropTrashActions = (
  actions: readonly UndoAction[],
): UndoAction[] => actions.filter((action) => action.kind !== "trash");

export const clearJournal = (): { undo: UndoAction[]; redo: UndoAction[] } => ({
  undo: [],
  redo: [],
});
