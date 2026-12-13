import assert from "node:assert/strict";
import { test } from "node:test";
import {
  contentSearchArgs,
  contentSearchCandidates,
  filenameSearchArgs,
  grepSearchArgs,
  parseGrepOutput,
  parseNullList,
  parseRipgrepJson,
  PC_SEARCH_EXCLUDES,
  pdfMatch,
  pdfSearchArgs,
  pdfTextArgs,
  relativeSearchLabel,
  searchScopeRoot,
} from "../src/files-search";

test("current-folder search is recursive and passes the folder as one argv element", () => {
  const root = "/home/infinity/My Projects (2026)";
  const args = filenameSearchArgs(root, "folder");
  assert.equal(args[0], "timeout");
  assert.ok(args.includes("find"));
  assert.ok(args.includes(root));
  assert.ok(args.includes("-type"));
  assert.ok(args.includes("f"));
  assert.ok(args.includes("-print0"));
  assert.equal(args.includes("-maxdepth"), false, "current folder must recurse");
  assert.equal(args.filter((arg) => arg === root).length, 1);
});

test("whole-PC search prunes /proc, /sys, /dev, /run and the live ISO mount", () => {
  const args = filenameSearchArgs("/", "pc");
  assert.ok(args.includes("("));
  assert.ok(args.includes(")"));
  assert.ok(args.includes("-prune"));
  for (const path of ["/proc", "/sys", "/dev", "/run", "/run/archiso", ...PC_SEARCH_EXCLUDES]) {
    assert.ok(args.includes(path), `missing prune for ${path}`);
  }
  assert.equal(args.includes("-maxdepth"), false);
});

test("content search disables the shell and keeps the query separate from paths", () => {
  const query = "a (quoted) 'term' $HOME";
  const root = "/home/infinity/Documents/With (parens)";
  const args = contentSearchArgs(query, root, "folder");
  assert.equal(args.includes("sh"), false);
  assert.equal(args.includes("-c"), false);
  assert.ok(args.includes("rg"));
  assert.ok(args.includes("--json"));
  assert.ok(args.includes("--fixed-strings"));
  const separator = args.indexOf("--");
  assert.ok(separator > 0);
  assert.equal(args[separator + 1], query);
  assert.equal(args[separator + 2], root);
  assert.ok(args.includes("--glob"));
  assert.ok(args.includes("!*.pdf"));
});

test("PDF search uses find recursively and pdftotext with a stdout dash", () => {
  const find = pdfSearchArgs("/home/infinity/Archive (old)", "folder");
  assert.ok(find.includes("-iname"));
  assert.ok(find.includes("*.pdf"));
  assert.equal(find.includes("-maxdepth"), false);
  const pdf = "/home/infinity/Archive (old)/Report 'Q1' (final).pdf";
  const text = pdfTextArgs(pdf);
  assert.deepEqual(text, [
    "timeout",
    "20",
    "pdftotext",
    "-q",
    "-layout",
    pdf,
    "-",
  ]);
});

test("search parsing preserves NUL-separated paths and ripgrep JSON lines", () => {
  const root = "/home/infinity/Documents";
  const paths = parseNullList(
    `${root}/a b.txt\0${root}/x (1).md\0`,
  );
  assert.deepEqual(paths, [`${root}/a b.txt`, `${root}/x (1).md`]);
  assert.equal(relativeSearchLabel(`${root}/deep/file.txt`, root), "deep/file.txt");

  const json = [
    JSON.stringify({
      type: "match",
      data: {
        path: { text: `${root}/a b.txt` },
        lines: { text: "first line\n" },
        line_number: 12,
      },
    }),
    JSON.stringify({
      type: "match",
      data: {
        path: { text: "/outside/file.txt" },
        lines: { text: "outside" },
        line_number: 1,
      },
    }),
    JSON.stringify({ type: "summary", data: {} }),
  ].join("\n");
  const hits = parseRipgrepJson(json);
  assert.deepEqual(hits, [
    { path: `${root}/a b.txt`, line: 12, snippet: "first line" },
    { path: "/outside/file.txt", line: 1, snippet: "outside" },
  ]);
  assert.equal(relativeSearchLabel("/outside/file.txt", root), "/outside/file.txt");
});

test("PDF text matching returns the first matching line and scope roots resolve", () => {
  const match = pdfMatch("Title\nSome (text)\nNeedle in a PDF\nNeedle again", "needle");
  assert.ok(match);
  assert.equal(match.line, 3);
  assert.equal(match.snippet, "Needle in a PDF");
  assert.equal(pdfMatch("nothing", "needle"), null);
  const context = { current: "/work/project", home: "/home/infinity" };
  assert.equal(searchScopeRoot("folder", context), "/work/project");
  assert.equal(searchScopeRoot("home", context), "/home/infinity");
  assert.equal(searchScopeRoot("desktop", context), "/home/infinity/Desktop");
  assert.equal(searchScopeRoot("downloads", context), "/home/infinity/Downloads");
  assert.equal(searchScopeRoot("pc", context), "/");
});

test("hidden entries are pruned unless the Hidden toggle is on", () => {
  const hidden = filenameSearchArgs("/home/infinity", "folder");
  assert.ok(hidden.includes("-path"));
  assert.ok(hidden.includes("*/.*"));
  assert.ok(hidden.includes("-prune"));
  const shown = filenameSearchArgs("/home/infinity", "folder", true);
  assert.equal(shown.includes("*/.*"), false);
  assert.ok(contentSearchArgs("needle", "/home/infinity", "folder", true).includes("--hidden"));
  assert.equal(
    contentSearchArgs("needle", "/home/infinity", "folder").includes("--hidden"),
    false,
  );
});

test("grep is the fallback and never receives a shell string", () => {
  const query = "a (quoted) 'term' $HOME";
  const root = "/home/infinity/Documents/With (parens)";
  const args = grepSearchArgs(query, root, "folder");
  assert.ok(args.includes("grep"));
  assert.ok(args.includes("-rInZ"));
  assert.ok(args.includes("-F"));
  assert.ok(args.includes("--binary-files=without-match"));
  assert.ok(args.includes("--exclude=.*"));
  assert.ok(args.includes("--exclude-dir=.*"));
  assert.equal(args.includes("sh"), false);
  assert.equal(args.includes("-c"), false);
  assert.equal(args[args.indexOf("-e") + 1], query);
  assert.equal(args.at(-1), root);

  const pc = grepSearchArgs("x", "/", "pc");
  assert.ok(pc.includes("proc"));
  assert.ok(pc.includes("run"));
});

test("content search candidates prefer ripgrep and degrade to grep", () => {
  const both = contentSearchCandidates("needle", "/home/u", "folder", {
    rg: true,
    grep: true,
  });
  assert.deepEqual(both.map((candidate) => candidate.tool), ["rg", "grep"]);
  assert.ok(both[0]?.argv.includes("--json"));
  assert.ok(both[1]?.argv.includes("-rInZ"));

  const grepOnly = contentSearchCandidates("needle", "/home/u", "folder", {
    rg: false,
    grep: true,
  });
  assert.deepEqual(grepOnly.map((candidate) => candidate.tool), ["grep"]);
  assert.deepEqual(
    contentSearchCandidates("needle", "/home/u", "folder", { rg: false, grep: false }),
    [],
  );
});

test("ripgrep context lines attach to their file and grep output keeps NUL paths", () => {
  const root = "/home/infinity/Documents";
  const json = [
    JSON.stringify({
      type: "context",
      data: {
        path: { text: `${root}/a b.txt` },
        lines: { text: "previous\n" },
        line_number: 11,
      },
    }),
    JSON.stringify({
      type: "match",
      data: {
        path: { text: `${root}/a b.txt` },
        lines: { text: "needle here\n" },
        line_number: 12,
      },
    }),
    JSON.stringify({
      type: "context",
      data: {
        path: { text: `${root}/a b.txt` },
        lines: { text: "following\n" },
        line_number: 13,
      },
    }),
    JSON.stringify({
      type: "match",
      data: {
        path: { text: `${root}/b:c.txt` },
        lines: { text: "another needle" },
        line_number: 3,
      },
    }),
  ].join("\n");
  assert.deepEqual(parseRipgrepJson(json), [
    {
      path: `${root}/a b.txt`,
      line: 12,
      snippet: "needle here",
      context: ["11: previous", "13: following"],
    },
    { path: `${root}/b:c.txt`, line: 3, snippet: "another needle" },
  ]);

  const grep = [
    `${root}/a b.txt\u000012:needle here`,
    `${root}/b:c.txt\u00003:another needle`,
    `${root}/a b.txt\u000020:second match is ignored`,
  ].join("\n");
  assert.deepEqual(parseGrepOutput(grep), [
    { path: `${root}/a b.txt`, line: 12, snippet: "needle here" },
    { path: `${root}/b:c.txt`, line: 3, snippet: "another needle" },
  ]);
});
