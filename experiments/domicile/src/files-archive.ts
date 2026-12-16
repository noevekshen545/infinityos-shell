/**
 * Archive commands for the file manager.
 *
 * Paths are always real argv elements.  The previous implementation joined
 * `7z`, `bsdtar`, `unzip` and `tar` with `||` inside `sh -c`, which broke on
 * names such as `Backup (2026).zip`.  Nothing here ever goes through a shell.
 */

export type ArchiveTool = "7z" | "bsdtar" | "unzip" | "tar" | "unrar" | "zip";

export type ArchiveTools = Partial<Record<ArchiveTool, boolean>> & {
  "file-roller"?: boolean;
  ark?: boolean;
};

export type ArchiveCommand = {
  tool: ArchiveTool;
  argv: string[];
  /** Working directory for tools that store names relative to it. */
  cwd?: string;
};

const extensionOf = (name: string): string => {
  const lower = name.toLowerCase();
  for (const compound of [".tar.gz", ".tar.xz", ".tar.zst", ".tar.bz2", ".tar.zstd"]) {
    if (lower.endsWith(compound)) return compound;
  }
  const dot = lower.lastIndexOf(".");
  return dot < 0 ? "" : lower.slice(dot);
};

export const ARCHIVE_PATTERN =
  /\.(zip|7z|rar|tar|tar\.gz|tgz|tar\.xz|txz|tar\.zst|tzst|tar\.bz2|tbz2|gz|xz|zst|bz2)$/i;

export const isArchiveName = (name: string): boolean => ARCHIVE_PATTERN.test(name);

export const archiveStem = (name: string): string => {
  const next = name.replace(ARCHIVE_PATTERN, "");
  return next === "" ? name : next;
};

/** Ensure a requested archive name has a format the builder understands. */
export const normaliseArchiveName = (name: string): string =>
  isArchiveName(name) ? name : `${name}.tar.gz`;

const compressWith = (
  tool: ArchiveTool,
  target: string,
  dir: string,
  names: readonly string[],
): ArchiveCommand => {
  switch (tool) {
    case "7z":
      return {
        tool,
        argv: ["7z", "a", `-t${target.toLowerCase().endsWith(".zip") ? "zip" : "7z"}`, target, "--", ...names],
        cwd: dir,
      };
    case "zip":
      return { tool, argv: ["zip", "-r", target, "--", ...names], cwd: dir };
    case "bsdtar": {
      const lower = target.toLowerCase();
      if (lower.endsWith(".tar.gz") || lower.endsWith(".tgz")) {
        return { tool, argv: ["bsdtar", "-czf", target, "-C", dir, "--", ...names] };
      }
      if (lower.endsWith(".tar.xz") || lower.endsWith(".txz")) {
        return { tool, argv: ["bsdtar", "-cJf", target, "-C", dir, "--", ...names] };
      }
      if (lower.endsWith(".tar.zst") || lower.endsWith(".tzst")) {
        return { tool, argv: ["bsdtar", "--zstd", "-cf", target, "-C", dir, "--", ...names] };
      }
      return { tool, argv: ["bsdtar", "-cf", target, "-C", dir, "--", ...names] };
    }
    case "tar": {
      const lower = target.toLowerCase();
      if (lower.endsWith(".tar.gz") || lower.endsWith(".tgz")) {
        return { tool, argv: ["tar", "-czf", target, "-C", dir, "--", ...names] };
      }
      if (lower.endsWith(".tar.xz") || lower.endsWith(".txz")) {
        return { tool, argv: ["tar", "-cJf", target, "-C", dir, "--", ...names] };
      }
      if (lower.endsWith(".tar.zst") || lower.endsWith(".tzst")) {
        return { tool, argv: ["tar", "--zstd", "-cf", target, "-C", dir, "--", ...names] };
      }
      return { tool, argv: ["tar", "-cf", target, "-C", dir, "--", ...names] };
    }
    default:
      return { tool, argv: [] };
  }
};

/**
 * Creation candidates in preference order.  `cwd` is used by 7z and zip so
 * they store names relative to the current folder rather than absolute paths.
 * Every path remains one argv element; no shell is involved.
 */
export const archiveCompressCandidates = (
  target: string,
  dir: string,
  names: readonly string[],
  tools: ArchiveTools,
): ArchiveCommand[] => {
  const lower = target.toLowerCase();
  const order: ArchiveTool[] = lower.endsWith(".zip")
    ? ["7z", "zip"]
    : lower.endsWith(".7z")
      ? ["7z"]
      : ["tar", "bsdtar"];
  return order
    .filter((tool) => tools[tool] === true)
    .map((tool) => compressWith(tool, target, dir, names))
    .filter((command) => command.argv.length > 0);
};

const timeout = (seconds: string, argv: string[]): string[] => [
  "timeout",
  seconds,
  ...argv,
];

const extractsWith = (tool: ArchiveTool, archive: string, target: string, password?: string): string[] => {
  switch (tool) {
    case "7z":
      return timeout("45", [
        "7z",
        "x",
        "-y",
        ...(password === undefined || password === "" ? [] : [`-p${password}`]),
        `-o${target}`,
        "--",
        archive,
      ]);
    case "bsdtar":
      return timeout("45", ["bsdtar", "-xf", archive, "-C", target]);
    case "unzip":
      return timeout("45", [
        "unzip",
        "-o",
        ...(password === undefined || password === "" ? [] : ["-P", password]),
        archive,
        "-d",
        target,
      ]);
    case "tar":
      return timeout("45", ["tar", "-xf", archive, "-C", target]);
    case "unrar":
      return timeout("45", [
        "unrar",
        "x",
        "-o+",
        ...(password === undefined || password === "" ? [] : [`-p${password}`]),
        archive,
        `${target.replace(/\/+$/, "")}/`,
      ]);
    case "zip":
      return timeout("45", ["unzip", "-o", archive, "-d", target]);
  }
};

/**
 * Commands to try in order.  A missing tool is simply skipped; the app shows
 * the last real diagnostic when every candidate fails.
 */
export const archiveExtractCandidates = (
  archive: string,
  target: string,
  tools: ArchiveTools,
  password?: string,
): ArchiveCommand[] => {
  const extension = extensionOf(archive);
  const order: ArchiveTool[] =
    extension === ".zip"
      ? ["7z", "bsdtar", "unzip"]
      : extension === ".rar"
        ? ["7z", "unrar", "bsdtar"]
        : extension === ".7z"
          ? ["7z", "bsdtar"]
          : extension === ".tar"
            ? ["tar", "bsdtar", "7z"]
            : extension.startsWith(".tar.")
              ? ["tar", "bsdtar", "7z"]
              : ["7z", "bsdtar", "unrar"];
  return order
    .filter((tool) => tools[tool] === true)
    .map((tool) => ({ tool, argv: extractsWith(tool, archive, target, password) }));
};

const listsWith = (tool: ArchiveTool, archive: string, password?: string): string[] => {
  switch (tool) {
    case "7z":
      return timeout("20", [
        "7z",
        "l",
        "-slt",
        "-ba",
        ...(password === undefined || password === "" ? [] : [`-p${password}`]),
        "--",
        archive,
      ]);
    case "bsdtar":
      return timeout("20", ["bsdtar", "-tf", archive]);
    case "unzip":
      return timeout("20", ["unzip", "-Z1", archive]);
    case "tar":
      return timeout("20", ["tar", "-tf", archive]);
    case "unrar":
      return timeout("20", [
        "unrar",
        "lb",
        ...(password === undefined || password === "" ? [] : [`-p${password}`]),
        archive,
      ]);
    case "zip":
      return [];
  }
};

export const archiveListCandidates = (
  archive: string,
  tools: ArchiveTools,
  password?: string,
): ArchiveCommand[] => {
  const extension = extensionOf(archive);
  const order: ArchiveTool[] =
    extension === ".zip"
      ? ["unzip", "7z", "bsdtar"]
      : extension === ".rar"
        ? ["unrar", "7z", "bsdtar"]
        : extension === ".7z"
          ? ["7z", "bsdtar"]
          : extension === ".tar" || extension.startsWith(".tar.")
            ? ["tar", "bsdtar", "7z"]
            : ["7z", "bsdtar", "unrar"];
  return order
    .filter((tool) => tools[tool] === true)
    .map((tool) => ({ tool, argv: listsWith(tool, archive, password) }));
};

/** GUI archive managers are preferred for double-click, when installed. */
export const archiveManagerArgv = (
  archive: string,
  tools: ArchiveTools,
): string[] | null => {
  if (tools["file-roller"] === true) return ["file-roller", archive];
  if (tools.ark === true) return ["ark", archive];
  return null;
};

export const archiveLooksEncrypted = (output: string): boolean =>
  /(?:^|\n)\s*Encrypted\s*=\s*\+|wrong password|incorrect password|enter password|password (?:is )?(?:required|incorrect)|passphrase|(?:can not|cannot) open encrypted|archive is encrypted/i.test(
    output,
  );

const firstDataLine = (line: string): boolean => /^[-d][rwx-]{9}/.test(line) || /\s+\d+\s+\d{4}-\d{2}-\d{2}/.test(line);

/** Keep a readable preview of a listing regardless of the tool used. */
export const archiveListingPreview = (output: string, limit = 200): string[] => {
  const lines = output
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+$/, ""))
    .filter((line) => line.trim() !== "");
  if (lines.length <= limit) return lines;
  return [...lines.slice(0, limit), "…"];
};

export const archiveListingHasFiles = (output: string): boolean =>
  output.split(/\r?\n/).some((line) => line.trim() !== "" && firstDataLine(line));

/**
 * Extract member names from a listing produced by `archiveListCandidates`.
 * 7z uses `-slt`; the first `Path =` is the archive itself and is dropped.
 */
export const archiveListPaths = (
  tool: ArchiveTool,
  output: string,
  archive?: string,
): string[] => {
  if (tool === "7z") {
    const all = [...output.matchAll(/^Path = (.+)$/gm)].map((match) => match[1] ?? "");
    const paths = all.map((path) => path.replace(/\r$/, ""));
    const first = paths[0];
    if (
      first === undefined ||
      archive === undefined ||
      first === archive ||
      first.replace(/\/+$/, "").split("/").pop() === archive.replace(/\/+$/, "").split("/").pop()
    ) {
      return paths.slice(1);
    }
    return paths;
  }
  return output
    .split(/\r?\n/)
    .map((line) => line.replace(/\r$/, ""))
    .filter((line) => line.trim() !== "");
};

/**
 * A member may not escape the extraction directory. Absolute paths, Windows
 * drive paths, UNC paths and any `..` segment are rejected. Symlink/hardlink
 * members are reported separately below because they can bypass the check at
 * extraction time on some tools.
 */
export const archivePathIsUnsafe = (name: string): boolean => {
  if (name === "" || name.includes("\0")) return true;
  const normalised = name.replace(/\\/g, "/");
  if (normalised.startsWith("/")) return true;
  if (/^[A-Za-z]:/.test(normalised)) return true;
  return normalised.split("/").some((segment) => segment === "..");
};

export const archiveListingUnsafePaths = (
  tool: ArchiveTool,
  output: string,
  archive?: string,
): string[] =>
  archiveListPaths(tool, output, archive).filter((path) => archivePathIsUnsafe(path));

/** 7z `-slt` reports link targets; refuse those archives as well. */
export const archiveListingHasLinks = (output: string): boolean =>
  /^(Symbolic Link|Hard Link|Link) = .+$/m.test(output);
