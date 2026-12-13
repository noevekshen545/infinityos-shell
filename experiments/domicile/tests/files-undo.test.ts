import assert from "node:assert/strict";
import { test } from "node:test";
import {
  clearJournal,
  compressAction,
  copyAction,
  createFileAction,
  createFolderAction,
  dropTrashActions,
  extractAction,
  isSafeAction,
  isSafeJournalPath,
  moveAction,
  pushBackRedo,
  pushBackUndo,
  pushUndo,
  renameAction,
  renamesAction,
  trashAction,
  UNDO_LIMIT,
} from "../src/files-undo";

test("rename and move actions invert with exact source and target paths", () => {
  const rename = renameAction("/home/u/a.txt", "/home/u/b.txt", { at: 1, id: "r1" });
  assert.equal(rename.kind, "rename");
  assert.deepEqual(rename.undoSteps, [
    { op: "move", from: "/home/u/b.txt", to: "/home/u/a.txt" },
  ]);
  assert.deepEqual(rename.redoSteps, [
    { op: "move", from: "/home/u/a.txt", to: "/home/u/b.txt" },
  ]);
  assert.equal(rename.destructiveUndo, false);

  const move = moveAction([
    { source: "/home/u/a", target: "/home/u/dest/a" },
    { source: "/home/u/a", target: "/home/u/dest/a" },
    { source: "/home/u/b", target: "/home/u/b" },
  ], { at: 2, id: "m1" });
  assert.equal(move.kind, "move");
  assert.equal(move.undoSteps.length, 1);
  assert.deepEqual(move.redoSteps, [
    { op: "move", from: "/home/u/a", to: "/home/u/dest/a" },
  ]);
});

test("copy undo is marked destructive and removes the created targets", () => {
  const copy = copyAction([
    { source: "/home/u/report.pdf", target: "/home/u/Backup/report.pdf" },
  ]);
  assert.equal(copy.kind, "copy");
  assert.equal(copy.destructiveUndo, true);
  assert.deepEqual(copy.undoSteps, [
    { op: "remove", path: "/home/u/Backup/report.pdf", recursive: true },
  ]);
  assert.deepEqual(copy.redoSteps, [
    { op: "copy", from: "/home/u/report.pdf", to: "/home/u/Backup/report.pdf" },
  ]);
});

test("batch rename is one journal entry and keeps every pair", () => {
  const action = renamesAction([
    { source: "/home/u/IMG_1.jpg", target: "/home/u/Trip 01.jpg" },
    { source: "/home/u/IMG_2.jpg", target: "/home/u/Trip 02.jpg" },
  ]);
  assert.equal(action.kind, "rename");
  assert.deepEqual(action.undoSteps, [
    { op: "move", from: "/home/u/Trip 01.jpg", to: "/home/u/IMG_1.jpg" },
    { op: "move", from: "/home/u/Trip 02.jpg", to: "/home/u/IMG_2.jpg" },
  ]);
});

test("trash undo restores by original path and redo trashes again", () => {
  const action = trashAction(["/home/u/a b.txt", "/home/u/a b.txt"], { at: 7, id: "t1" });
  assert.deepEqual(action.paths, ["/home/u/a b.txt"]);
  assert.deepEqual(action.undoSteps, [
    { op: "restoreTrash", path: "/home/u/a b.txt" },
  ]);
  assert.deepEqual(action.redoSteps, [{ op: "trash", path: "/home/u/a b.txt" }]);
  assert.equal(action.destructiveUndo, false);
});

test("extract and compress store the command needed to redo them", () => {
  const extract = extractAction("/home/u/a.zip", "/home/u/a", ["unzip", "-o", "/home/u/a.zip", "-d", "/home/u/a"]);
  assert.deepEqual(extract.undoSteps, [
    { op: "remove", path: "/home/u/a", recursive: true },
  ]);
  assert.deepEqual(extract.redoSteps, [
    { op: "run", argv: ["unzip", "-o", "/home/u/a.zip", "-d", "/home/u/a"] },
  ]);
  assert.equal(extract.destructiveUndo, true);

  const compress = compressAction("/home/u/a.tar.gz", ["tar", "-czf", "/home/u/a.tar.gz", "-C", "/home/u", "--", "a"]);
  assert.equal(compress.destructiveUndo, true);
  assert.deepEqual(compress.undoSteps, [
    { op: "remove", path: "/home/u/a.tar.gz", recursive: false },
  ]);
});

test("new folder undo only rmdirs, while a new file is a destructive undo", () => {
  const folder = createFolderAction("/home/u/New folder");
  assert.deepEqual(folder.undoSteps, [{ op: "rmdir", path: "/home/u/New folder" }]);
  assert.deepEqual(folder.redoSteps, [{ op: "mkdir", path: "/home/u/New folder" }]);
  assert.equal(folder.destructiveUndo, false);

  const file = createFileAction("/home/u/notes.txt");
  assert.deepEqual(file.undoSteps, [
    { op: "remove", path: "/home/u/notes.txt", recursive: false },
  ]);
  assert.equal(file.destructiveUndo, true);
});

test("the undo stack is newest-first, bounded and clears redo on a new action", () => {
  let undo = [] as ReturnType<typeof renameAction>[];
  let redo = [] as ReturnType<typeof renameAction>[];
  for (let index = 0; index < UNDO_LIMIT + 3; index += 1) {
    const next = pushUndo(
      undo,
      renameAction(`/tmp/a-${index}`, `/tmp/b-${index}`, { id: `id-${index}` }),
    );
    undo = next.undo;
    redo = next.redo;
  }
  assert.equal(undo.length, UNDO_LIMIT);
  assert.equal(undo[0]?.id, `id-${UNDO_LIMIT + 2}`);
  assert.equal(redo.length, 0);

  const action = undo[0];
  assert.ok(action);
  const restoredUndo = pushBackUndo(undo.slice(1), action);
  assert.equal(restoredUndo[0]?.id, action.id);
  const restoredRedo = pushBackRedo([], action);
  assert.equal(restoredRedo[0]?.id, action.id);
});

test("unsafe journal paths and Empty Trash invalidation are explicit", () => {
  assert.equal(isSafeJournalPath("/home/u/a"), true);
  assert.equal(isSafeJournalPath("/home/u/../etc/passwd"), false);
  assert.equal(isSafeJournalPath("/"), false);
  assert.equal(isSafeJournalPath("relative/a"), false);
  assert.equal(isSafeJournalPath("/home/u", "/home/u"), false);
  assert.equal(isSafeAction(trashAction(["/home/u/a"]), "/home/u"), true);

  const trash = trashAction(["/home/u/a"]);
  const copy = copyAction([{ source: "/home/u/b", target: "/home/u/c" }]);
  assert.deepEqual(dropTrashActions([trash, copy]), [copy]);
  assert.deepEqual(clearJournal(), { undo: [], redo: [] });
});
