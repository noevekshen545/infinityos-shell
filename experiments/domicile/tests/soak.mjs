/**
 * Dedicated soak runner.
 *
 * `npm test` runs the normal suite only. This runner builds the dedicated
 * soak file, adds `--expose-gc` and `SOAK_STRICT=1`, and turns the heap and
 * pending-timer checks into hard failures instead of diagnostics.
 */
import { build } from "esbuild";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const outDir = path.join(root, "tests", ".build");
await mkdir(outDir, { recursive: true });

const outfile = path.join(outDir, "soak-surfaces.test.mjs");
await build({
  entryPoints: [path.join(root, "tests", "soak-surfaces.soak.ts")],
  outfile,
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  loader: { ".css": "empty", ".jpg": "dataurl" },
  external: ["happy-dom"],
  logLevel: "info",
});

const child = spawn(
  process.execPath,
  ["--expose-gc", "--test", "--test-force-exit", outfile],
  {
    stdio: "inherit",
    env: { ...process.env, SOAK_STRICT: "1" },
  },
);
child.on("exit", (code) => process.exit(code ?? 1));


