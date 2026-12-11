import assert from "node:assert/strict";
import { test } from "node:test";
import {
  dropDefaultAction,
  filterTransferSources,
  transferKind,
} from "../src/files-transfer";

const parentOf = (path: string): string => {
  const trimmed = path.replace(/\/+$/, "");
  const index = trimmed.lastIndexOf("/");
  return index <= 0 ? "/" : trimmed.slice(0, index);
};

test("drag default follows Ctrl and maps to the operation kind", () => {
  assert.equal(dropDefaultAction(true), "copy");
  assert.equal(dropDefaultAction(false), "move");
  assert.equal(transferKind("copy"), "copy");
  assert.equal(transferKind("move"), "move");
});

test("transfer plan drops duplicates, no-ops and recursive destinations", () => {
  const sources = filterTransferSources(
    [
      "/home/infinity/Desktop/Report (1).pdf",
      "/home/infinity/Desktop/Report (1).pdf",
      "/home/infinity/Desktop/Folder",
      "/home/infinity/Desktop/Folder/Child",
      "/home/infinity/Desktop/Target",
      "/home/infinity/Documents/Other.txt",
    ],
    "/home/infinity/Desktop/Target",
    parentOf,
  );
  assert.deepEqual(sources, [
    "/home/infinity/Desktop/Report (1).pdf",
    "/home/infinity/Desktop/Folder",
    "/home/infinity/Documents/Other.txt",
  ]);
  assert.deepEqual(
    filterTransferSources(["/home/infinity/a"], "/home/infinity/a", parentOf),
    [],
  );
});
