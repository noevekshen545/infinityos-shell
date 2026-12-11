import assert from "node:assert/strict";
import { test } from "node:test";
import {
  appendHistory,
  loadHistory,
  makeHistoryEntry,
  parseHistory,
  saveHistory,
  serialiseHistory,
  FILE_HISTORY_LIMIT,
} from "../src/files-history";

test("operation history is newest-first and bounded", () => {
  let entries = [] as ReturnType<typeof makeHistoryEntry>[];
  for (let index = 0; index < FILE_HISTORY_LIMIT + 5; index += 1) {
    entries = appendHistory(
      entries,
      makeHistoryEntry("copy", [`/tmp/file-${index}`], { target: "/tmp/dest" }),
    );
  }
  assert.equal(entries.length, FILE_HISTORY_LIMIT);
  assert.equal(entries[0]?.sources[0], `/tmp/file-${FILE_HISTORY_LIMIT + 4}`);
  assert.equal(entries.at(-1)?.sources[0], `/tmp/file-5`);
});

test("history entries round-trip and malformed entries are ignored", () => {
  const entries = [
    makeHistoryEntry("trash", ["/home/infinity/a b (1).txt"], {
      target: "/home/infinity/.local/share/Trash/files",
      detail: "OK",
      at: 1_700_000_000_000,
      id: "one",
    }),
    makeHistoryEntry("extract", ["/tmp/a.zip"], { ok: false, detail: "Wrong password" }),
  ];
  const restored = parseHistory(serialiseHistory(entries));
  assert.deepEqual(restored, entries);
  assert.deepEqual(
    parseHistory(
      JSON.stringify([
        { id: "bad", at: "now", kind: "copy", sources: [], ok: true },
        ...entries,
        { nonsense: true },
      ]),
    ),
    entries,
  );
  assert.deepEqual(parseHistory("{not json"), []);
});

test("history storage helpers tolerate disabled storage", () => {
  const store = new Map<string, string>();
  const storage = {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
  };
  assert.deepEqual(loadHistory(null), []);
  const entry = makeHistoryEntry("move", ["/tmp/a"], { target: "/tmp/b" });
  saveHistory(storage, [entry]);
  assert.deepEqual(loadHistory(storage), [entry]);
  const broken = {
    getItem: () => {
      throw new Error("denied");
    },
    setItem: () => {
      throw new Error("denied");
    },
  };
  assert.deepEqual(loadHistory(broken), []);
  saveHistory(broken, [entry]);
});
