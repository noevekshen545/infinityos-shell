import assert from "node:assert/strict";
import { test } from "node:test";
import {
  EMPTY_PREVIEW_TOOLS,
  VIDEO_STREAM_LIMIT,
  ffmpegThumbnailArgv,
  isOfficeName,
  isRawName,
  isVideoName,
  officeCommand,
  officeConvertArgv,
  officePreviewPath,
  previewKind,
  rawPreviewCandidates,
  videoMime,
} from "../src/files-preview";

test("preview kinds cover media, office, RAW and archives", () => {
  assert.equal(previewKind("photo.JPG"), "image");
  assert.equal(previewKind("clip.mp4"), "video");
  assert.equal(previewKind("manual.pdf"), "pdf");
  assert.equal(previewKind("report.docx"), "office");
  assert.equal(previewKind("shot.CR3"), "raw");
  assert.equal(previewKind("notes.md"), "text");
  assert.equal(previewKind("backup.tar.gz"), "archive");
  assert.equal(previewKind("binary.bin"), "none");
  assert.equal(isVideoName("movie.mkv"), true);
  assert.equal(isOfficeName("slides.odp"), true);
  assert.equal(isRawName("negative.NEF"), true);
  assert.equal(VIDEO_STREAM_LIMIT, 160 * 1024 * 1024);
});

test("video MIME types are explicit and fall back to mp4", () => {
  assert.equal(videoMime("a.webm"), "video/webm");
  assert.equal(videoMime("a.ogv"), "video/ogg");
  assert.equal(videoMime("a.mov"), "video/quicktime");
  assert.equal(videoMime("a.mkv"), "video/x-matroska");
  assert.equal(videoMime("a.unknown"), "video/mp4");
});

test("ffmpeg thumbnails keep the path as one argv element", () => {
  const path = "/home/u/My Videos/clip (final).mp4";
  const args = ffmpegThumbnailArgv(path, "/tmp/thumb.jpg", 2);
  assert.equal(args.includes("sh"), false);
  assert.equal(args.includes("-c"), false);
  assert.ok(args.includes(path));
  assert.ok(args.includes("/tmp/thumb.jpg"));
  assert.equal(args[args.indexOf("-ss") + 1], "2");
  assert.ok(args.includes("-frames:v"));
});

test("LibreOffice conversion targets a private profile and a PDF", () => {
  assert.equal(officeCommand(EMPTY_PREVIEW_TOOLS), null);
  assert.equal(officeCommand({ libreoffice: true, soffice: true }), "libreoffice");
  assert.equal(officeCommand({ libreoffice: false, soffice: true }), "soffice");
  const dir = "/tmp/preview dir";
  const profile = "/tmp/preview dir/profile dir";
  const path = "/home/u/Documents/Annual report (2026).docx";
  const args = officeConvertArgv("soffice", path, dir, profile);
  assert.equal(args.includes("sh"), false);
  assert.ok(args.includes("--headless"));
  assert.ok(args.includes("--convert-to"));
  assert.ok(args.includes("pdf"));
  assert.ok(args.includes(path));
  assert.ok(
    args.includes(`-env:UserInstallation=file:///tmp/preview%20dir/profile%20dir`),
  );
  assert.equal(
    officePreviewPath(path, dir),
    "/tmp/preview dir/Annual report (2026).pdf",
  );
});

test("RAW previews prefer ImageMagick, then ufraw, then dcraw stdout", () => {
  const tools = {
    ...EMPTY_PREVIEW_TOOLS,
    magick: true,
    convert: true,
    ufraw: true,
    dcraw: true,
    dcraw_emu: true,
  };
  const candidates = rawPreviewCandidates("/home/u/shot.CR2", "/tmp/raw.jpg", tools);
  assert.deepEqual(
    candidates.map((candidate) => candidate.tool),
    ["magick", "convert", "ufraw-batch", "dcraw", "dcraw_emu"],
  );
  const magick = candidates[0];
  assert.ok(magick?.argv.includes("/home/u/shot.CR2[0]"));
  assert.ok(magick?.argv.includes("/tmp/raw.jpg"));
  const dcraw = candidates[3];
  assert.equal(dcraw?.output, undefined);
  assert.ok(dcraw?.argv.includes("-e"));
  assert.ok(dcraw?.argv.includes("-c"));
  assert.deepEqual(
    rawPreviewCandidates("/home/u/shot.CR2", "/tmp/raw.jpg", EMPTY_PREVIEW_TOOLS),
    [],
  );
});
