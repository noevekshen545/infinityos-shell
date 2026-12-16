import assert from "node:assert/strict";
import { test } from "node:test";
import {
  archiveCompressCandidates,
  archiveExtractCandidates,
  archiveListCandidates,
  archiveListingHasLinks,
  archiveListingPreview,
  archiveListingUnsafePaths,
  archiveListPaths,
  archiveLooksEncrypted,
  archiveManagerArgv,
  archivePathIsUnsafe,
  archiveStem,
  isArchiveName,
  normaliseArchiveName,
} from "../src/files-archive";

const allTools = {
  "7z": true,
  bsdtar: true,
  unzip: true,
  tar: true,
  unrar: true,
  zip: true,
  "file-roller": true,
  ark: true,
} as const;

test("archive paths with spaces and parentheses stay individual argv entries", () => {
  const archive = "/home/infinity/Downloads/Backup (2026) [final].zip";
  const target = "/home/infinity/Downloads/Backup (2026) [final]";
  const candidates = archiveExtractCandidates(archive, target, allTools);
  assert.deepEqual(
    candidates.map((candidate) => candidate.tool),
    ["7z", "bsdtar", "unzip"],
  );
  for (const candidate of candidates) {
    assert.equal(candidate.argv.includes("sh"), false);
    assert.equal(candidate.argv.includes("-c"), false);
    assert.ok(candidate.argv.includes(archive));
  }
  const sevenZip = candidates[0];
  assert.ok(sevenZip);
  assert.equal(sevenZip.argv[0], "timeout");
  assert.ok(sevenZip.argv.includes(`-o${target}`));
  assert.ok(sevenZip.argv.includes("--"));
  const unzip = candidates[2];
  assert.ok(unzip);
  assert.ok(unzip.argv.includes(archive));
  assert.ok(unzip.argv.includes("-d"));
  assert.ok(unzip.argv.includes(target));
});

test("encrypted archives pass the password as its own argument, never through sh", () => {
  const archive = "/tmp/secret (1).7z";
  const candidates = archiveExtractCandidates(archive, "/tmp/out", allTools, "p a (ss) 'word'");
  const sevenZip = candidates.find((candidate) => candidate.tool === "7z");
  assert.ok(sevenZip);
  assert.ok(sevenZip.argv.includes("-pp a (ss) 'word'"));
  assert.equal(sevenZip.argv.includes("-c"), false);
  const clean = archiveExtractCandidates(archive, "/tmp/out", allTools);
  assert.equal(
    clean.some((candidate) => candidate.argv.some((arg) => arg.startsWith("-p"))),
    false,
  );
});

test("archive tools are skipped when unavailable and managers are preferred", () => {
  const candidates = archiveExtractCandidates(
    "/tmp/a.tar.gz",
    "/tmp/a",
    { tar: true, bsdtar: false, "7z": true },
  );
  assert.deepEqual(candidates.map((candidate) => candidate.tool), ["tar", "7z"]);
  assert.deepEqual(
    archiveExtractCandidates("/tmp/a.zip", "/tmp/a", { unzip: false }),
    [],
  );
  assert.deepEqual(archiveManagerArgv("/tmp/a.zip", allTools), [
    "file-roller",
    "/tmp/a.zip",
  ]);
  assert.deepEqual(
    archiveManagerArgv("/tmp/a.zip", { ark: true, "file-roller": false }),
    ["ark", "/tmp/a.zip"],
  );
  assert.equal(archiveManagerArgv("/tmp/a.zip", {}), null);
});

test("listing, encryption detection and previews are tool independent", () => {
  const listing = archiveListCandidates("/tmp/a.zip", allTools);
  assert.deepEqual(listing.map((candidate) => candidate.tool), ["unzip", "7z", "bsdtar"]);
  assert.ok(listing[0]?.argv.includes("/tmp/a.zip"));
  assert.equal(archiveLooksEncrypted("Everything is Ok"), false);
  assert.equal(archiveLooksEncrypted("Path = a.txt\nEncrypted = -"), false);
  assert.equal(archiveLooksEncrypted("Path = a.txt\nEncrypted = +"), true);
  assert.equal(archiveLooksEncrypted("ERROR: Wrong password?"), true);
  assert.equal(archiveLooksEncrypted("skipped: incorrect password"), true);
  assert.equal(archiveLooksEncrypted("Can not open encrypted archive"), true);
  assert.deepEqual(archiveListingPreview("a\nb\nc", 2), ["a", "b", "…"]);
  assert.equal(archiveStem("Backup (1).tar.gz"), "Backup (1)");
  assert.equal(archiveStem("archive.zip"), "archive");
  assert.equal(isArchiveName("file (1).zip"), true);
  assert.equal(isArchiveName("file.txt"), false);
});

test("archive member paths cannot escape the extraction directory", () => {
  assert.equal(archivePathIsUnsafe("docs/readme.txt"), false);
  assert.equal(archivePathIsUnsafe("docs/../readme.txt"), true);
  assert.equal(archivePathIsUnsafe("../readme.txt"), true);
  assert.equal(archivePathIsUnsafe("/etc/passwd"), true);
  assert.equal(archivePathIsUnsafe("C:\\Windows\\win.ini"), true);
  assert.equal(archivePathIsUnsafe("\\\\server\\share\\file"), true);
  assert.equal(archivePathIsUnsafe(""), true);

  const sevenZip = [
    "Path = /tmp/a.7z",
    "Type = 7z",
    "----------",
    "Path = safe/file.txt",
    "Size = 4",
    "----------",
    "Path = ../../escape.txt",
    "Size = 4",
  ].join("\n");
  assert.deepEqual(archiveListPaths("7z", sevenZip), ["safe/file.txt", "../../escape.txt"]);
  assert.deepEqual(archiveListingUnsafePaths("7z", sevenZip), ["../../escape.txt"]);
  assert.deepEqual(archiveListingUnsafePaths("tar", "a\n../b\nc"), ["../b"]);
  assert.equal(archiveListingHasLinks("Path = a\nSymbolic Link = /etc/passwd"), true);
  assert.equal(archiveListingHasLinks("Path = a\nSize = 1"), false);
});

test("archive creation uses argv candidates and picks zip or tar tools", () => {
  assert.equal(normaliseArchiveName("backup"), "backup.tar.gz");
  assert.equal(normaliseArchiveName("backup.zip"), "backup.zip");

  const zip = archiveCompressCandidates("/tmp/out.zip", "/tmp/work", ["a b.txt", "-odd"], allTools);
  assert.deepEqual(zip.map((command) => command.tool), ["7z", "zip"]);
  assert.deepEqual(zip[0]?.argv, ["7z", "a", "-tzip", "/tmp/out.zip", "--", "a b.txt", "-odd"]);
  assert.equal(zip[0]?.cwd, "/tmp/work");
  assert.deepEqual(zip[1]?.argv, ["zip", "-r", "/tmp/out.zip", "--", "a b.txt", "-odd"]);

  const tar = archiveCompressCandidates(
    "/tmp/out.tar.gz",
    "/tmp/work",
    ["a b.txt"],
    { tar: true, bsdtar: true, "7z": true },
  );
  assert.deepEqual(tar.map((command) => command.tool), ["tar", "bsdtar"]);
  assert.deepEqual(tar[0]?.argv, [
    "tar",
    "-czf",
    "/tmp/out.tar.gz",
    "-C",
    "/tmp/work",
    "--",
    "a b.txt",
  ]);
  assert.equal(tar[0]?.cwd, undefined);
  assert.deepEqual(
    archiveCompressCandidates("/tmp/out.7z", "/tmp/work", ["a"], { "7z": false }),
    [],
  );
});
