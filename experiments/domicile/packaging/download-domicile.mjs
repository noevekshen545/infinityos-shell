#!/usr/bin/env node
/**
 * Parallel range downloader for the Domicile package.
 *
 * The package host is slow per connection; several ranged requests make the
 * 312 MB download practical. Written for the test build, not shipped.
 */
import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, open, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const URL =
  process.env.DOMICILE_PKG_URL ??
  "https://packages.domicile-desktop.com/arch/x86_64/domicile-1.2.0-1-x86_64.pkg.tar.zst";
const EXPECTED_SHA256 =
  "8249b1ff3a4c862b1fc2ebf48eb7bd50b3743a8728c30935bf67b5cf55a01d17";
const OUT =
  process.env.DOMICILE_PKG_OUT ??
  "E:/infinityos-build/pacman-cache/domicile-1.2.0-1-x86_64.pkg.tar.zst";
const PARTS = Number(process.env.DOMICILE_PARTS ?? 32);
const RETRIES = Number(process.env.DOMICILE_RETRIES ?? 20);

const head = await (async () => {
  for (let attempt = 1; attempt <= 30; attempt += 1) {
    try {
      const response = await fetch(URL, { method: "HEAD" });
      if (response.ok) return response;
      console.warn(`HEAD HTTP ${response.status}, attempt ${attempt}`);
    } catch (error) {
      console.warn(`HEAD attempt ${attempt}: ${error.message}`);
    }
    await new Promise((resolve) => setTimeout(resolve, Math.min(15000, 2000 * attempt)));
  }
  throw new Error("HEAD failed after 30 attempts");
})();
const total = Number(head.headers.get("content-length"));
if (!Number.isFinite(total) || total <= 0) throw new Error("no Content-Length");
console.log(`total ${total} bytes, ${PARTS} parts`);

const dir = `${OUT}.parts`;
await rm(dir, { recursive: true, force: true });
await mkdir(dir, { recursive: true });

const chunk = Math.ceil(total / PARTS);

const download = async (index) => {
  const start = index * chunk;
  const end = Math.min(total - 1, start + chunk - 1);
  const file = `${dir}/part-${String(index).padStart(3, "0")}`;
  for (let attempt = 1; attempt <= RETRIES; attempt += 1) {
    try {
      const response = await fetch(URL, {
        headers: { Range: `bytes=${start}-${end}` },
      });
      if (response.status !== 206) {
        throw new Error(`part ${index}: HTTP ${response.status}`);
      }
      const data = Buffer.from(await response.arrayBuffer());
      if (data.length !== end - start + 1) {
        throw new Error(`part ${index}: ${data.length} of ${end - start + 1}`);
      }
      await writeFile(file, data);
      console.log(`part ${index + 1}/${PARTS} ok (${data.length} bytes)`);
      return file;
    } catch (error) {
      console.warn(`part ${index + 1} attempt ${attempt}: ${error.message}`);
      if (attempt === RETRIES) throw error;
      await new Promise((resolve) => setTimeout(resolve, 2000 * attempt));
    }
  }
  throw new Error(`part ${index} failed`);
};

const files = await Promise.all(Array.from({ length: PARTS }, (_, index) => download(index)));

const temp = `${OUT}.tmp`;
const sink = createWriteStream(temp);
for (const file of files) {
  await pipeline(Readable.from(await readFile(file)), sink, { end: false });
}
await new Promise((resolve, reject) => {
  sink.end(resolve);
  sink.on("error", reject);
});

const hash = createHash("sha256");
for (const file of files) hash.update(await readFile(file));
const digest = hash.digest("hex");
if (digest !== EXPECTED_SHA256) {
  throw new Error(`sha256 mismatch: ${digest} != ${EXPECTED_SHA256}`);
}
await rename(temp, OUT);
const info = await stat(OUT);
console.log(`saved ${OUT} (${info.size} bytes), sha256 ${digest}`);
