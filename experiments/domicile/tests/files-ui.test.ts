import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const src = (name: string): string =>
  readFileSync(path.join(process.cwd(), "src", name), "utf8");

test("dual-pane mode gives the primary pane the same bar, crumbs and status", () => {
  const files = src("files-app.ts");
  const css = src("files-app.css");
  assert.match(files, /class: "files-dual-bar files-primary-bar"/);
  assert.match(files, /this\.primaryCrumbs = h\("div", \{ class: "files-crumbs files-primary-crumbs" \}\)/);
  assert.match(files, /this\.primaryStatus = h\("footer", \{ class: "files-status files-primary-status" \}\)/);
  assert.match(files, /primaryBack/);
  assert.match(files, /primaryForward/);
  assert.match(css, /\.files-app\.dual-pane \.files-toolbar-nav\s*\{\s*display: none/);
  assert.match(css, /\.files-app\.dual-pane \.files-pane-primary > \.files-primary-bar/);
  assert.match(css, /\.files-pane-primary > \.files-primary-bar,[\s\S]*?display: none/);
});

test("desktop delete uses Trash by default and keeps a permanent action", () => {
  const desktop = src("desktop-icons.ts");
  assert.match(desktop, /planTrashEntry/);
  assert.match(desktop, /Move to Trash/);
  assert.match(desktop, /Delete permanently/);
  assert.match(desktop, /private async removeEntries\([\s\S]*?permanent = false/);
  assert.match(desktop, /this\.recordHistory\(permanent \? "delete" : "trash"/);
});

test("context menus expose adaptive quick tiles and a slide-out sort menu", () => {
  const files = src("files-app.ts");
  const css = src("files-app.css");
  assert.match(files, /private quickTiles\(/);
  assert.match(files, /private sortSubmenu\(/);
  assert.match(files, /"infinityos\.domicile\.files\.actionCounts"/);
  assert.match(files, /class: `files-quick-tile/);
  assert.match(files, /class: "files-sort-flyout"/);
  assert.match(css, /\.files-quick-row\s*\{/);
  assert.match(css, /\.files-sort-flyout\.open\s*\{/);
  assert.match(css, /\.files-menu \.context-item\s*\{/);
});

test("files operations close automatically unless pinned and keep history", () => {
  const files = src("files-app.ts");
  const css = src("files-app.css");
  assert.match(files, /private scheduleOperationsClose\(/);
  assert.match(files, /2600/);
  assert.match(files, /operationsPinned/);
  assert.match(files, /private showHistory\(/);
  assert.match(files, /recordOperationHistory/);
  assert.match(files, /files-op-pin/);
  assert.match(css, /\.files-op-pin\.active/);
  assert.match(css, /\.files-history-row/);
});

test("drag and drop asks Copy / Move / Cancel before enqueueing", () => {
  const files = src("files-app.ts");
  assert.match(files, /private chooseTransfer\(/);
  assert.match(files, /this\.transfer\(paths, target\(\), event\.ctrlKey, true\)/);
  assert.match(files, /this\.text\.transferCopy/);
  assert.match(files, /this\.text\.transferMove/);
  assert.match(files, /if \(choice === "cancel"\) return/);
  assert.doesNotMatch(files, /window\.confirm\(/);
});

test("archive extraction uses argv candidates rather than a shell pipeline", () => {
  const files = src("files-app.ts");
  assert.match(files, /archiveExtractCandidates/);
  assert.match(files, /archiveNeedsPassword/);
  assert.doesNotMatch(files, /7z x -y -o\$\{shq/);
  assert.doesNotMatch(files, /unzip -o \$\{shq\(entry\.path\)\}/);
  assert.match(files, /if \(isArchiveName\(entry\.name\)\)/);
});

test("search panel uses scope helpers, content search and PDF progress", () => {
  const files = src("files-app.ts");
  const css = src("files-app.css");
  assert.match(files, /SEARCH_SCOPES/);
  assert.match(files, /contentSearchCandidates\(\s*query,\s*root,\s*scope/);
  assert.match(files, /parseGrepOutput/);
  assert.match(files, /pdfSearchArgs\(root, scope, this\.showHidden\)/);
  assert.match(files, /pdfTextArgs\(pdf\)/);
  assert.match(files, /cancelSearch/);
  assert.match(files, /searchPdfProgress/);
  assert.match(files, /runSearchCommand/);
  assert.match(css, /\.files-search-panel\.open/);
  assert.match(css, /\.files-search-scope\.active/);
  assert.match(css, /\.files-row \.files-search-match/);
  assert.match(css, /\.files-row \.files-search-context/);
});

test("undo and redo are wired to buttons, shortcuts and a confirmation", () => {
  const files = src("files-app.ts");
  const css = src("files-app.css");
  assert.match(files, /this\.undoButton = this\.toolButton\("undo"/);
  assert.match(files, /this\.redoButton = this\.toolButton\("redo"/);
  assert.match(files, /control && letter === "z"/);
  assert.match(files, /control && letter === "y"/);
  assert.match(files, /void this\.undo\(\)/);
  assert.match(files, /void this\.redo\(\)/);
  assert.match(files, /private syncUndoButtons\(/);
  assert.match(files, /private recordUndo\(/);
  assert.match(files, /action\.destructiveUndo/);
  assert.match(files, /private clearUndoHistory\(/);
  assert.match(files, /dropTrashActions/);
  assert.match(css, /\.files-tool\.disabled/);
});

test("properties show read-only mode and owner rows", () => {
  const files = src("files-app.ts");
  const props = src("files-props.ts");
  const css = src("files-app.css");
  assert.match(files, /statInfoArgv\(path\)/);
  assert.match(files, /this\.renderStatInfo\(permissions, info\)/);
  assert.match(files, /this\.text\.readOnlyNote/);
  assert.match(props, /STAT_FORMAT/);
  assert.match(props, /parseStatInfo/);
  assert.match(css, /\.files-props-perms/);
  assert.match(css, /\.files-props-note/);
});

test("network dialog gates protocols on detected GVfs modules", () => {
  const files = src("files-app.ts");
  const network = src("files-network.ts");
  const css = src("files-app.css");
  assert.match(files, /GVFS_PROBE_SCRIPT/);
  assert.match(files, /private async checkNetwork\(/);
  assert.match(files, /networkIsUnsupported|available\.length === 0/);
  assert.match(files, /this\.text\.networkUnavailable/);
  assert.match(files, /option\.disabled = support\[value\] !== true/);
  assert.match(network, /gvfsd-/);
  assert.match(network, /parseGvfsProbe/);
  assert.match(css, /\.files-server-unavailable/);
});

test("preview panel degrades through video, office and RAW helpers", () => {
  const files = src("files-app.ts");
  const preview = src("files-preview.ts");
  const css = src("files-app.css");
  assert.match(files, /isVideoName\(entry\.name\)/);
  assert.match(files, /ffmpegThumbnailArgv\(entry\.path, target\)/);
  assert.match(files, /officeConvertArgv\(command, entry\.path, dir, profile\)/);
  assert.match(files, /rawPreviewCandidates\(entry\.path, target, this\.previewTools\)/);
  assert.match(files, /this\.text\.previewVideoHint/);
  assert.match(files, /this\.text\.previewOfficeMissing/);
  assert.match(files, /this\.text\.previewRawMissing/);
  assert.match(preview, /VIDEO_STREAM_LIMIT/);
  assert.match(preview, /officePreviewPath/);
  assert.match(css, /\.files-preview-video/);
  assert.match(css, /\.files-preview-hint/);
});

test("drag and drop documentation states the WebKit window limitation", () => {
  const docs = readFileSync(path.join(process.cwd(), "docs", "FILE-MANAGER.md"), "utf8");
  assert.match(docs, /Internal drag and drop is preserved/);
  assert.match(docs, /External drag and drop is limited by the WebKit window/);
  assert.match(docs, /Permanent delete and Empty Trash are not undoable/);
  assert.match(docs, /unindexed and recursive/);
  assert.match(docs, /no custom network stack/);
});

