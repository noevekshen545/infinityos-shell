import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { mergeCatalogEntries } from "../src/apps";

const root = path.join(process.cwd(), "..", "..");
const read = (relative: string): string =>
  readFileSync(path.join(root, relative), "utf8");

test("the download manager is visible in the application catalog", () => {
  const merged = mergeCatalogEntries([]).map((app) => app.id);
  assert.ok(merged.includes("infinity-downloads.desktop"), merged.join(", "));

  const desktop = read("iso/airootfs/usr/share/applications/infinity-downloads.desktop");
  assert.match(desktop, /^\[Desktop Entry\]/);
  assert.match(desktop, /Name\[ru\]=Загрузки/);
  assert.match(desktop, /Exec=infinity-open --app downloads/);
  assert.match(desktop, /StartupWMClass=infinity-downloads/);

  const apps = read("experiments/domicile/src/apps.ts");
  assert.match(apps, /id: "infinity-downloads\.desktop"/);
  assert.match(apps, /command: \["infinity-open", "--app", "downloads"\]/);

  const shell = read("experiments/domicile/src/shell.ts");
  assert.match(shell, /match: "infinity-downloads"[^\n]*path: "\/downloads"/);

  const page = read("iso/airootfs/usr/share/infinityos/shell/apps/downloads.html");
  assert.match(page, /<title>Загрузки/);
  assert.match(page, /\/api\/torrent\/list/);

  const server = read("iso/airootfs/usr/lib/infinityos/shell/server.py");
  assert.match(server, /path == "\/downloads"/);
  assert.match(server, /_serve_file\("apps\/downloads\.html"\)/);
});
