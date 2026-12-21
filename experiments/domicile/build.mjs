import { build } from "esbuild";
import { mkdir, rm, writeFile } from "node:fs/promises";

/**
 * Local build for the experiment. Domicile's own builder (Vite) is the
 * supported path on a real desktop; this produces a single `dist/*.js`
 * with the stylesheet inlined, which is also what `domicile load-shell`
 * accepts. Esbuild is used here because Vite 8's native rolldown binding is
 * not available on every development machine.
 *
 * Two independent entries are emitted:
 *   src/index.ts        -> dist/shell.js        (full v1 shell)
 *   src/clean/index.tsx -> dist/shell-clean.js  (clean macOS-style v2 shell)
 *
 * Pass `--clean-only` to rebuild only v2 while iterating on it.
 */

const targets = [
  {
    entry: "src/index.ts",
    outfile: "dist/shell.js",
    label: "shell.js",
    cleanOnly: false,
  },
  {
    entry: "src/clean/index.tsx",
    outfile: "dist/shell-clean.js",
    label: "shell-clean.js",
    cleanOnly: true,
  },
];

const cleanOnly = process.argv.includes("--clean-only");

await mkdir("dist", { recursive: true });
if (!cleanOnly) await rm("dist", { recursive: true, force: true });
await mkdir("dist", { recursive: true });

for (const target of targets) {
  if (cleanOnly && !target.cleanOnly) continue;

  const result = await build({
    assetNames: "[name]",
    bundle: true,
    define: { "process.env.NODE_ENV": '"production"' },
    entryNames: "shell",
    entryPoints: [target.entry],
    format: "esm",
    legalComments: "none",
    loader: { ".css": "css", ".jpg": "dataurl" },
    // The shell is a large parse before first paint; minifying cuts that
    // roughly in half without changing behaviour. Keep the target
    // conservative because the same bundle is also loaded by older Domicile
    // test images.
    minify: true,
    outdir: "dist",
    platform: "browser",
    target: ["chrome120"],
    write: false,
  });

  const javascript = result.outputFiles.find((file) => file.path.endsWith(".js"));
  const stylesheet = result.outputFiles.find((file) => file.path.endsWith(".css"));
  if (javascript === undefined) {
    throw new Error(`esbuild produced no JavaScript for ${target.entry}`);
  }
  const css = stylesheet === undefined ? "" : stylesheet.text;
  const injected =
    css === ""
      ? ""
      : `document.head.append(Object.assign(document.createElement("style"), { textContent: ${JSON.stringify(css)} }));\n`;
  await writeFile(target.outfile, injected + javascript.text, "utf8");
  const size = injected.length + javascript.text.length;
  console.log(`built ${target.outfile} (${(size / 1024) | 0} KiB)`);
}
