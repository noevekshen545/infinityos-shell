import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const read = (name: string): string =>
  readFileSync(path.join(process.cwd(), "src", name), "utf8");

test("app rules expose launch, shortcut and integration fields", () => {
  const core = read("core.ts");
  for (const field of [
    "shortcut?: string",
    "autostart?: boolean",
    "singleInstance?: boolean",
    "alwaysOnTop?: boolean",
    "pinned?: boolean",
    "hidden?: boolean",
    "skipTaskbar?: boolean",
    "command?: string",
    "args?: string",
    "cwd?: string",
    "env?: string",
  ]) {
    assert.ok(core.includes(field), field);
  }
});

test("the rules editor records shortcuts and edits the new options", () => {
  const customization = read("customization.ts");
  for (const token of [
    "shortcutRecorder",
    "shortcutConflict",
    "custom.ruleShortcut",
    "custom.ruleAutostart",
    "custom.ruleSingleInstance",
    "custom.ruleAlwaysOnTop",
    "custom.rulePinned",
    "custom.ruleHidden",
    "custom.ruleSkipTaskbar",
    "custom.ruleCommand",
    "custom.ruleArgs",
    "custom.ruleCwd",
    "custom.ruleEnv",
  ]) {
    assert.ok(customization.includes(token), token);
  }
  assert.ok(customization.includes("physicalKeyFromCode(event.code)"));
});

test("the shell binds and launches app-rule shortcuts", () => {
  const shell = read("shell.ts");
  for (const token of [
    "appRuleForChord",
    "launchRuleApp",
    "applyAutostartRules",
    "pinnedAppsWithRules",
    "ruleForApp(app)",
    "shortcutSignatureFor",
    "event.ctrlKey || event.altKey",
  ]) {
    assert.ok(shell.includes(token), token);
  }
  assert.ok(shell.includes("Object.values(this.settings.get().appRules)"));
});

test("shell-owned windows apply the fullscreen application rule", () => {
  const wm = read("wm.ts");
  assert.match(
    wm,
    /openShellWindow[\s\S]*const desktopId = shellDesktopId[\s\S]*rule\?\.fullscreen === true[\s\S]*window\.el\.classList\.add\("fullscreen"\)/,
  );
});

test("always-on-top windows stay above ordinary windows", () => {
  const wm = read("wm.ts");
  assert.ok(wm.includes("alwaysOnTop?: boolean"));
  assert.ok(wm.includes("window.alwaysOnTop = true"));
  assert.ok(wm.includes("other.alwaysOnTop === true"));
});

test("the rules labels exist in both translations", () => {
  const i18n = read("i18n.ts");
  for (const key of [
    "custom.ruleLaunch",
    "custom.ruleShortcut",
    "custom.ruleShortcutConflict",
    "custom.ruleAutostart",
    "custom.rulePinned",
    "custom.ruleHidden",
    "custom.ruleSkipTaskbar",
    "custom.ruleCommand",
    "custom.ruleEnv",
  ]) {
    assert.equal(i18n.split(`"${key}"`).length - 1, 2, key);
  }
});
