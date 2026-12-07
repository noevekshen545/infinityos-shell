// Domicile's SDK 2.2.0 npm build predates the numbered `shell_commands` /
// `answer_shell_command` protocol the 1.3 engine uses.  Patch the installed
// build so a shell can hear `{sent, words}` and answer it, without pulling a
// whole main-branch SDK into this workspace.  Idempotent; run before build.
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const sdkRoot = path.join(root, "node_modules", "@domicile-desktop", "sdk");
const sdkPackage = JSON.parse(readFileSync(path.join(sdkRoot, "package.json"), "utf8"));
const sdkMajor = Number.parseInt(String(sdkPackage.version).split(".")[0], 10);
if (sdkMajor >= 3) {
  console.log(
    `patch-domicile-sdk: SDK ${sdkPackage.version} already has shell commands, answers and display fields; nothing to patch`,
  );
  process.exit(0);
}

const desktop = path.join(sdkRoot, "dist", "desktop");

const replaceOnce = (file, from, to) => {
  const full = path.join(desktop, file);
  const text = readFileSync(full, "utf8");
  if (text.includes(to)) return false;
  if (!text.includes(from)) {
    throw new Error(`patch-domicile-sdk: expected snippet not found in ${file}`);
  }
  writeFileSync(full, text.replace(from, to));
  return true;
};

const system = "system-calls.js";
replaceOnce(
  system,
  'shellCommands: () => listening(calls, { call: "shell_commands" }, (event) => event.kind === "shell_command" ? event.command : unexpected(event)),',
  `shellCommands: (commands, bindings) => listening(calls, { call: "shell_commands", commands, bindings }, (event) => event.kind === "shell_command" ? { sent: event.sent, words: event.command } : unexpected(event)),
    answerShellCommand: (sent, ran) => oneShot(calls, { call: "answer_shell_command", ...ran.match({ Err: (refused) => ({ refused }), Ok: (done) => (done === "ran" ? {} : { output: done.output }) }), sent }, (reply) => (reply.kind === "set" ? "set" : unexpected(reply))),`,
);

replaceOnce(
  "shell.js",
  "commands: () => calls.shellCommands(),",
  `commands: (help, bindings) => calls.shellCommands(help, bindings),
        answer: (sent, ran) => calls.answerShellCommand(sent, ran),`,
);

// Domicile 1.3 added per-monitor HDR, adaptive sync and refresh data to the
// host's display list.  The 2.2.0 SDK wrapper predates those fields and drops
// them while mapping the raw list, so a shell cannot see whether HDR/VRR is
// supported.  Patch the wrapper but keep the old fields intact.
const displays = "displays.js";
replaceOnce(
  displays,
  `const displayOf = (display) => ({
    height: display.height,
    modeHeight: display.modeHeight,
    modeWidth: display.modeWidth,
    name: display.name,
    scale: display.scale,
    transform: asDisplayTransform(display.transform),
    width: display.width,
    x: display.x,
    y: display.y,
});`,
  `const asCapability = (state) => (state === "off" || state === "on" ? state : "unsupported");
const displayOf = (display) => ({
    adaptiveSync: asCapability(display.adaptiveSync),
    hdr: asCapability(display.hdr),
    height: display.height,
    modeHeight: display.modeHeight,
    modeWidth: display.modeWidth,
    name: display.name,
    peakLuminance: typeof display.peakLuminance === "number" ? display.peakLuminance : 0,
    refreshMhz: typeof display.refreshMhz === "number" ? display.refreshMhz : 0,
    scale: display.scale,
    sdrWhite: typeof display.sdrWhite === "number" ? display.sdrWhite : 203,
    transform: asDisplayTransform(display.transform),
    width: display.width,
    x: display.x,
    y: display.y,
});`,
);

const displayTypes = "displays.d.ts";
replaceOnce(
  displayTypes,
  `export type Display = Omit<DomicileDisplay, "transform"> & {
    readonly transform: DisplayTransform;
};`,
  `export type DisplayCapability = "unsupported" | "off" | "on";
export type Display = Omit<DomicileDisplay, "transform"> & {
    readonly adaptiveSync: DisplayCapability;
    readonly hdr: DisplayCapability;
    readonly peakLuminance: number;
    readonly refreshMhz: number;
    readonly sdrWhite: number;
    readonly transform: DisplayTransform;
};`,
);

console.log("patch-domicile-sdk: ok");
