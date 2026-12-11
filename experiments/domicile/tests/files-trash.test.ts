import assert from "node:assert/strict";
import { test } from "node:test";
import {
  chooseTrashName,
  encodeTrashPath,
  planTrashEntry,
  trashInfoText,
  trashPaths,
  trashTimestamp,
} from "../src/files-trash";

test("XDG Trash paths live under the user data directory", () => {
  const paths = trashPaths("/home/infinity");
  assert.equal(paths.files, "/home/infinity/.local/share/Trash/files");
  assert.equal(paths.info, "/home/infinity/.local/share/Trash/info");
  assert.equal(
    trashPaths("/home/infinity", "/data/.local/share/").files,
    "/data/.local/share/Trash/files",
  );
});

test("trashinfo encodes spaces, parentheses and percent signs", () => {
  const info = trashInfoText(
    "/home/infinity/Desktop/Backup (1) 100%.zip",
    new Date(2026, 11, 11, 20, 5, 9),
  );
  assert.match(info, /^\[Trash Info\]\n/);
  assert.match(info, /Path=\/home\/infinity\/Desktop\/Backup%20\(1\)%20100%25\.zip/);
  assert.match(info, /DeletionDate=2026-12-11T20:05:09/);
  assert.equal(
    encodeTrashPath("/a b/'quoted'/(x).txt"),
    "/a%20b/'quoted'/(x).txt",
  );
  assert.match(trashTimestamp(new Date(2026, 0, 2, 3, 4, 5)), /^2026-01-02T03:04:05$/);
});

test("trash names keep the original basename and avoid collisions", () => {
  assert.equal(chooseTrashName("/home/infinity/a/notes.txt"), "notes.txt");
  assert.equal(
    chooseTrashName("/home/infinity/a/notes.txt", new Set(["notes.txt"])),
    "notes (2).txt",
  );
  assert.equal(
    chooseTrashName(
      "/home/infinity/a/notes.txt",
      new Set(["notes.txt", "notes (2).txt"]),
    ),
    "notes (3).txt",
  );
  const plan = planTrashEntry(
    "/home/infinity/Desktop/report (final).pdf",
    trashPaths("/home/infinity"),
    new Set(),
    new Date(2026, 0, 1, 0, 0, 0),
  );
  assert.equal(plan.name, "report (final).pdf");
  assert.equal(plan.filesPath, "/home/infinity/.local/share/Trash/files/report (final).pdf");
  assert.equal(plan.infoPath, "/home/infinity/.local/share/Trash/info/report (final).pdf.trashinfo");
  assert.match(plan.info, /Path=\/home\/infinity\/Desktop\/report%20\(final\)\.pdf/);
});
