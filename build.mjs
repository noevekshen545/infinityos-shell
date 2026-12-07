import { build } from "esbuild";
import { mkdir, rm, writeFile } from "node:fs/promises";

/**
 * Local build for the experiment. Domicile's own builder (Vite) is the
 * supported path on a real desktop; this produces a single `dist/shell.js`
 * with the stylesheet inlined, which is also what `domicile load-shell`
 * accepts. Esbuild is used here because Vite 8's native rolldown binding is
 * not available on every development machine.
 */
await rm("dist", { recursive: true, force: true });
await mkdir("dist", { recursive: true });

const result = await build({
  assetNames: "[name]",
  bundle: true,
  define: { "process.env.NODE_ENV": '"production"' },
  entryNames: "shell",
  entryPoints: ["src/index.ts"],
  format: "esm",
  legalComments: "none",
  loader: { ".css": "css", ".jpg": "dataurl" },
  // The shell is a 5 MB parse before first paint; minifying cuts that roughly
  // in half without changing behaviour.  Keep the target conservative because
  // the same bundle is also loaded by older Domicile test images.
  minify: true,
  outdir: "dist",
  platform: "browser",
  target: ["chrome120"],
  write: false,
});

const javascript = result.outputFiles.find((file) => file.path.endsWith(".js"));
const stylesheet = result.outputFiles.find((file) => file.path.endsWith(".css"));
if (javascript === undefined) {
  throw new Error("esbuild produced no JavaScript");
}
const css = stylesheet === undefined ? "" : stylesheet.text;
const injected =
  css === ""
    ? ""
    : `document.head.append(Object.assign(document.createElement("style"), { textContent: ${JSON.stringify(css)} }));\n`;
await writeFile("dist/shell.js", injected + javascript.text, "utf8");
console.log(`built dist/shell.js (${(injected.length + javascript.text.length) / 1024 | 0} KiB)`);
