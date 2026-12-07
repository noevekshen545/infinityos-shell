import { build } from "esbuild";
import { spawn } from "node:child_process";
import { mkdir, readdir, rm } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const sourceDir = path.join(root, "tests");
const outDir = path.join(root, "tests", ".build");

await rm(outDir, { recursive: true, force: true });
await mkdir(outDir, { recursive: true });

const files = (await readdir(sourceDir))
  .filter((name) => name.endsWith(".test.ts"))
  .sort();

for (const file of files) {
  await build({
    entryPoints: [path.join(sourceDir, file)],
    outfile: path.join(outDir, file.replace(/\.ts$/, ".mjs")),
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node22",
    loader: { ".css": "empty" },
    external: ["happy-dom"],
    logLevel: "silent",
  });
}

const child = spawn(
  process.execPath,
  ["--test", ...files.map((file) => path.join(outDir, file.replace(/\.ts$/, ".mjs")))],
  { stdio: "inherit" },
);
child.on("exit", (code) => process.exit(code ?? 1));
