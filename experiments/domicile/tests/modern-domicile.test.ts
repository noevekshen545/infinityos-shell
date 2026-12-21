import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { AppCatalog } from "../src/apps";

const read = (name: string): string =>
  readFileSync(path.join(process.cwd(), "src", name), "utf8");

test("the full shell is mounted through React and the local SDK-React bridge", () => {
  const index = read("index.ts");
  const desktop = read(path.join("react", "Desktop.tsx"));
  const bridge = read(path.join("react", "sdk-react.tsx"));
  const pkg = JSON.parse(readFileSync(path.join(process.cwd(), "package.json"), "utf8")) as {
    dependencies: Record<string, string>;
  };
  assert.match(index, /from "\.\/react\/Desktop"/);
  assert.match(index, /from "\.\/react\/sdk-react"/);
  assert.match(index, /mount\(Desktop\)/);
  assert.match(desktop, /new InfinityShell\(domicile, host\)/);
  assert.match(desktop, /shell\.destroy\(\)/);
  assert.match(bridge, /createRoot\(element\)/);
  assert.match(bridge, /flushSync/);
  assert.match(bridge, /DomicileProvider/);
  assert.ok(pkg.dependencies.react, "react dependency missing");
  assert.ok(pkg.dependencies["react-dom"], "react-dom dependency missing");
});

test("the app catalog prefers domicile.apps and resolves icons through it", async () => {
  const installed = [
    {
      id: "foot.desktop",
      name: "Foot",
      genericName: "Terminal",
      keywords: ["shell", "terminal"],
      comment: "A wayland native terminal emulator",
      icon: "foot",
      preview: undefined,
      windowClass: "foot",
      mimeTypes: [],
      terminal: false,
      noDisplay: false,
      command: ["foot"],
    },
    {
      id: "hidden.desktop",
      name: "Hidden",
      genericName: undefined,
      keywords: [],
      comment: undefined,
      icon: undefined,
      preview: undefined,
      windowClass: undefined,
      mimeTypes: [],
      terminal: false,
      noDisplay: true,
      command: ["hidden"],
    },
  ];
  const calls: string[] = [];
  const domicile = {
    apps: {
      installed: async () => {
        calls.push("installed");
        return { isOk: () => true, unwrap: () => installed };
      },
      icons: async (names: readonly string[], query: unknown) => {
        calls.push(`icons:${names.join(",")}:${JSON.stringify(query)}`);
        return {
          isOk: () => true,
          unwrap: () =>
            names.map((name) => ({
              name,
              url: `data:image/png;base64,${name}`,
              symbolic: false,
            })),
        };
      },
    },
  };
  const catalog = new AppCatalog(domicile as never, async () => "");
  await catalog.load();
  const foot = catalog.get("foot");
  assert.ok(foot, "installed app from domicile.apps missing");
  assert.equal(foot.name, "Foot");
  assert.deepEqual(foot.command, ["foot"]);
  assert.equal(foot.icon, "foot");
  assert.equal(catalog.get("hidden"), undefined, "NoDisplay app should be excluded");
  assert.ok(catalog.get("infinity-files"), "shell fallback apps must still merge");
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.equal(catalog.get("foot")?.iconUrl, "data:image/png;base64,foot");
  assert.ok(calls.includes("installed"));
  assert.ok(calls.some((call) => call.startsWith("icons:foot:")));
  assert.ok(calls.some((call) => call.includes('"theme":"Adwaita"')));
  catalog.destroy();
});
