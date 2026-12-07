import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const repo = path.resolve(process.cwd(), "..", "..");
const iso = path.join(repo, "iso", "airootfs");
const themeRoot = path.join(iso, "usr", "share", "plymouth", "themes");
const registryPath = path.join(iso, "usr", "share", "infinityos", "splash", "themes.json");
const previewRoot = path.join(iso, "usr", "share", "infinityos", "bootsplash", "preview");
const helperPath = path.join(iso, "usr", "local", "bin", "infinityos-splash");
const serverPath = path.join(iso, "usr", "lib", "infinityos", "shell", "server.py");
const uiPath = path.join(repo, "experiments", "domicile", "src", "system-settings.ts");

function pngSize(file: string): { width: number; height: number } {
  const data = readFileSync(file);
  assert.equal(data.subarray(1, 4).toString("ascii"), "PNG", `${file} is not a PNG`);
  return { width: data.readUInt32BE(16), height: data.readUInt32BE(20) };
}

function registry(): { themes: Array<Record<string, unknown>> } {
  return JSON.parse(readFileSync(registryPath, "utf8")) as { themes: Array<Record<string, unknown>> };
}

test("the boot splash registry lists three wired-in themes", () => {
  const items = registry().themes;
  assert.equal(items.length, 3);
  const ids = items.map((item) => String(item.id));
  assert.equal(new Set(ids).size, ids.length);
  assert.deepEqual(ids, ["infinityos", "infinityos-minimal", "infinityos-aurora"]);
  assert.equal(items.filter((item) => item.default === true).length, 1);
  assert.equal(items.find((item) => item.default === true)?.id, "infinityos");
  for (const item of items) {
    assert.equal(item.preview, `/bootsplash-preview/${item.id}.png`);
    assert.ok(String(item.name ?? "").trim().length > 0);
    assert.ok(String(item.description ?? "").trim().length > 0);
  }
});

test("every boot splash theme has metadata, artwork and a preview", () => {
  for (const item of registry().themes) {
    const id = String(item.id);
    const dir = path.join(themeRoot, id);
    assert.ok(existsSync(dir), `${id} directory is missing`);
    assert.ok(statSync(path.join(dir, `${id}.plymouth`)).isFile(), `${id}.plymouth is missing`);
    const script = readFileSync(path.join(dir, `${id}.script`), "utf8");
    assert.match(script, /dot_sprites/);
    const refs = new Set([...script.matchAll(/Image\("([^"]+)"\)/g)].map((match) => match[1]));
    assert.ok(refs.size >= 4, `${id} has too few images`);
    for (const ref of refs) {
      assert.doesNotMatch(ref, /(^|[\\/])\.\.([\\/]|$)/, `${id} references a parent path`);
      assert.ok(existsSync(path.join(dir, ref)), `${id} is missing ${ref}`);
    }
    const background = pngSize(path.join(dir, "background@3x.png"));
    assert.deepEqual(background, { width: 3840, height: 2160 });
    const preview = pngSize(path.join(previewRoot, `${id}.png`));
    assert.deepEqual(preview, { width: 1280, height: 720 });
  }
});

test("the privileged splash helper only accepts built-in ids", () => {
  const helper = readFileSync(helperPath, "utf8");
  assert.match(helper, /REGISTRY = Path\("\/usr\/share\/infinityos\/splash\/themes\.json"\)/);
  assert.match(helper, /ID_RE = re\.compile/);
  assert.match(helper, /theme is not built in/);
  assert.match(helper, /--confirm/);
  assert.match(helper, /available after installation/);
  assert.match(helper, /mkinitcpio", "-P"/);
  assert.doesNotMatch(helper, /shell\s*=\s*True/);
  assert.doesNotMatch(helper, /os\.system\(/);
});

test("the preview route and System Settings card are wired", () => {
  const server = readFileSync(serverPath, "utf8");
  assert.match(server, /_serve_bootsplash_preview/);
  assert.match(server, /Content-Type", "image\/png"/);
  assert.match(server, /bootsplash-preview/);
  const ui = readFileSync(uiPath, "utf8");
  assert.match(ui, /infinityos-splash/);
  assert.match(ui, /bootsplash-preview/);
  assert.match(ui, /can_apply/);
});
