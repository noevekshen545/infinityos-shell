import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const source = (name: string): string =>
  readFileSync(path.join(process.cwd(), "src", name), "utf8");

// The shell's ISO fixture is checked into this repository; the deployed
// profiles receive the same file.
const profilePage = (app: string): string =>
  readFileSync(
    path.join(process.cwd(), "../../iso/airootfs/usr/share/infinityos/shell", app, "index.html"),
    "utf8",
  );

test("the shell opens the full calculator and Pigment pages through checkedIframe", () => {
  const shell = source("shell.ts");
  assert.match(shell, /private async openCalculatorApp\(\): Promise<void>/);
  assert.match(shell, /`\$\{SHELL_API_BASE_URL\}\/calculator\/`/);
  assert.match(shell, /`\$\{SHELL_API_BASE_URL\}\/pigment\/`/);
  assert.match(shell, /content: this\.checkedIframe\(frame, url\.toString\(\), \{\s*retry: \(\) => this\.warmLocalBackend\(\),/s);
  // The native calculator is only reached if createElement("iframe") fails.
  assert.match(shell, /frame = document\.createElement\("iframe"\);[\s\S]*?if \(frame !== null\) \{[\s\S]*?return;[\s\S]*?const app = new CalculatorApp/s);
  // The parent save bridge sanitises names, verifies the directory and checks
  // the engine's Result instead of reporting a blind success.
  assert.match(shell, /const plan = planPigmentSave\(name, mime\);/);
  assert.match(shell, /const directoryStat = unwrapFileResult\(await this\.domicile\.files\.stat\(directory\)\);/);
  assert.match(shell, /const written = unwrapFileResult\(await this\.domicile\.files\.write\(path, bytes\)\);/);
  assert.match(shell, /type: "infinity-pigment-saved", ok, path, error/);
});

test("the calculator page keeps every engineering tool and adds the modern skin", () => {
  const page = profilePage("calculator");
  assert.ok(page.length > 160_000, "the full calculator must not be replaced by a stub");
  for (const tab of ["calc", "conv", "graph", "prog", "stats", "date", "pct", "eq"]) {
    assert.match(page, new RegExp(`data-tab="${tab}"`), `missing ${tab} tab`);
  }
  for (const id of [
    "btnHistory", "histPanel", "engToggle", "convInput", "plotCanvas",
    "bitGrid", "statsInput", "dateDiffPanel", "pct-grid", "qOut",
  ]) {
    assert.ok(page.includes(id), `missing ${id}`);
  }
  assert.match(page, /<style id="modern-skin">/);
  assert.match(page, /body\[data-theme=dark\]/);
  // The page still listens for the shell theme and keeps its own toggle.
  assert.match(page, /data\.type!=='infinity-theme'/);
  assert.match(page, /#btnTheme'\)\.addEventListener\('click'/);
});

test("Pigment keeps its embedded save bridge and Open/Import inputs", () => {
  const page = profilePage("pigment");
  assert.match(page, /id="btnOpenProj"/);
  assert.match(page, /id="fileProject"/);
  assert.match(page, /id="fileImage"/);
  assert.match(page, /id="btnSaveProj"/);
  assert.match(page, /id="btnExport"/);
  assert.match(page, /window\.parent\.postMessage\(\{type:'infinity-pigment-save'/);
  assert.match(page, /d\.type!=='infinity-pigment-saved'/);
  // Theme query and postMessage support.
  assert.match(page, /data\.type!=='infinity-theme'/);
  assert.match(page, /SYSTEM\.theme/);
});
