import { createHash } from "node:crypto";
import { readFile, writeFile, stat } from "node:fs/promises";
import { join } from "node:path";

const root = process.cwd();
const dist = join(root, "dist");
const shellPath = join(dist, "shell.js");
const versionPath = join(root, "version.json");

const versionInfo = JSON.parse(await readFile(versionPath, "utf8"));
const shell = await readFile(shellPath);
const info = await stat(shellPath);
const sha256 = createHash("sha256").update(shell).digest("hex");

const tag = process.env.TAG ?? process.env.GITHUB_REF_NAME ?? `v${versionInfo.version}`;
const repository = process.env.REPO ?? process.env.GITHUB_REPOSITORY ?? "REPLACE_ME/infinityos-shell";
const server = process.env.GITHUB_SERVER_URL ?? "https://github.com";
const release = `${server}/${repository}/releases/download/${tag}`;
const notes = `${server}/${repository}/releases/tag/${tag}`;
const channel =
  process.env.CHANNEL ??
  versionInfo.channel ??
  (tag.includes("beta") ? "beta" : tag.includes("nightly") ? "nightly" : "stable");

const manifest = {
  schema: 1,
  channel,
  version: versionInfo.version,
  build: String(info.size),
  published_at: new Date().toISOString(),
  min_engine: versionInfo.min_engine ?? "",
  notes_url: notes,
  signature_url: `${release}/manifest.json.sig`,
  shell: {
    url: `${release}/shell.js`,
    sha256,
    size: info.size,
  },
};

await writeFile(join(dist, "shell.js.sha256"), `${sha256}  shell.js\n`, "utf8");
await writeFile(join(dist, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
console.log(`manifest ${manifest.version} ${manifest.shell.sha256}`);
