import { defineConfig, type Plugin } from "vite";

/**
 * Domicile's document has no <link> for a stylesheet, so the CSS Vite
 * extracts goes into the module as a <style>. This is the plugin from
 * docs/SHELL-PACKAGING.md.
 */
const cssInTheModule = (): Plugin => ({
  enforce: "post",
  generateBundle(_options, bundle) {
    const css = Object.keys(bundle).filter((name) => name.endsWith(".css"));
    const entry = Object.values(bundle).find(
      (output) => output.type === "chunk" && output.isEntry,
    );
    if (entry?.type !== "chunk") {
      return;
    }
    for (const name of css) {
      const asset = bundle[name];
      if (asset?.type === "asset") {
        entry.code = `document.head.append(Object.assign(document.createElement("style"), { textContent: ${JSON.stringify(String(asset.source))} }));\n${entry.code}`;
        delete bundle[name];
      }
    }
  },
  name: "css-in-the-module",
});

export default defineConfig({
  base: "./",
  build: {
    outDir: "dist",
    rollupOptions: {
      input: "src/index.ts",
      output: { entryFileNames: "shell.js" },
      preserveEntrySignatures: "exports-only",
    },
  },
  plugins: [cssInTheModule()],
});
