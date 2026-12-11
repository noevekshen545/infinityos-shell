/**
 * Search plumbing for the file manager.
 *
 * Every command is an argv array: user paths, queries, spaces, quotes and
 * parentheses are never interpolated into a shell string.  The only shell
 * usage in this module is `timeout`, which takes the real command as argv.
 */

export type SearchScope = "folder" | "home" | "desktop" | "downloads" | "pc";

export type SearchTools = {
  find: boolean;
  rg: boolean;
  pdftotext: boolean;
};

export type SearchHit = {
  path: string;
  line: number;
  snippet: string;
};

export const SEARCH_SCOPES: readonly SearchScope[] = [
  "folder",
  "home",
  "desktop",
  "downloads",
  "pc",
];

/**
 * Directories that are unsafe or useless to scan.  `/run` also covers the
 * live ISO mount (`/run/archiso`) and removable media automounts.
 */
export const PC_SEARCH_EXCLUDES = [
  "/proc",
  "/sys",
  "/dev",
  "/run",
  "/run/archiso",
  "/tmp",
  "/var/tmp",
  "/var/cache",
  "/var/lib/docker",
  "/var/lib/containers",
  "/snap",
  "/lost+found",
] as const;

/** Glob exclusions for ripgrep, relative to the search root. */
export const RG_EXCLUDES = [
  "!**/.git/**",
  "!**/node_modules/**",
  "!**/.cache/**",
  "!**/.local/share/Trash/**",
  "!**/__pycache__/**",
  "!**/target/debug/**",
  "!**/dist/**",
] as const;

const join = (base: string, name: string): string =>
  base === "/" ? `/${name}` : `${base.replace(/\/+$/, "")}/${name}`;

export const searchScopeRoot = (
  scope: SearchScope,
  context: { current: string; home: string },
): string => {
  switch (scope) {
    case "folder":
      return context.current;
    case "desktop":
      return join(context.home, "Desktop");
    case "downloads":
      return join(context.home, "Downloads");
    case "pc":
      return "/";
    default:
      return context.home;
  }
};

/**
 * `find` is recursive by default; intentionally no `-maxdepth` is passed, so
 * the "current folder" scope also searches every subfolder.
 */
export const findArgs = (root: string, scope: SearchScope, selector: readonly string[]): string[] => {
  const prune =
    scope === "pc"
      ? [
          "(",
          ...PC_SEARCH_EXCLUDES.flatMap((path, index) =>
            index === 0 ? ["-path", path] : ["-o", "-path", path],
          ),
          ")",
          "-prune",
          "-o",
        ]
      : [];
  return ["timeout", "30", "find", root, ...prune, ...selector, "-print0"];
};

export const filenameSearchArgs = (root: string, scope: SearchScope): string[] =>
  findArgs(root, scope, ["-type", "f"]);

export const pdfSearchArgs = (root: string, scope: SearchScope): string[] =>
  findArgs(root, scope, ["-type", "f", "-iname", "*.pdf"]);

export const contentSearchArgs = (
  query: string,
  root: string,
  scope: SearchScope,
): string[] => [
  "timeout",
  "45",
  "rg",
  "--json",
  "--fixed-strings",
  "--ignore-case",
  "--no-messages",
  "--max-count",
  "5",
  ...(scope === "pc" ? ["--glob", "!proc/**", "--glob", "!sys/**", "--glob", "!dev/**"] : []),
  ...(scope === "pc" ? ["--glob", "!run/**", "--glob", "!tmp/**"] : []),
  ...RG_EXCLUDES.flatMap((glob) => ["--glob", glob]),
  "--glob",
  "!*.pdf",
  "--",
  query,
  root,
];

export const pdfTextArgs = (path: string): string[] => [
  "timeout",
  "20",
  "pdftotext",
  "-q",
  "-layout",
  path,
  "-",
];

/** Split NUL-delimited `find -print0` / `rg -0` output without losing spaces. */
export const parseNullList = (output: string, limit = 500): string[] =>
  output
    .split("\0")
    .filter((path) => path !== "")
    .slice(0, limit);

type RipgrepJson = {
  type?: string;
  data?: {
    path?: { text?: string };
    lines?: { text?: string };
    line_number?: number;
  };
};

/**
 * Parse `rg --json` output into one hit per file (the first matching line).
 * The JSON protocol keeps paths containing colons intact.
 */
export const parseRipgrepJson = (output: string, limit = 500): SearchHit[] => {
  const hits = new Map<string, SearchHit & { count?: number }>();
  for (const line of output.split(/\r?\n/)) {
    if (line.trim() === "" || !line.startsWith("{")) continue;
    let message: RipgrepJson;
    try {
      message = JSON.parse(line) as RipgrepJson;
    } catch {
      continue;
    }
    if (message.type !== "match") continue;
    const path = message.data?.path?.text ?? "";
    if (path === "") continue;
    const snippet = (message.data?.lines?.text ?? "").replace(/\s+/g, " ").trim().slice(0, 220);
    const lineNumber = message.data?.line_number ?? 0;
    const existing = hits.get(path);
    if (existing === undefined) {
      if (hits.size >= limit) break;
      hits.set(path, { path, line: lineNumber, snippet });
    } else {
      existing.count = (existing.count ?? 1) + 1;
    }
  }
  return [...hits.values()].map(({ path, line, snippet }) => ({ path, line, snippet }));
};

/** Locate the first line containing the query in pdftotext output. */
export const pdfMatch = (text: string, query: string): SearchHit | null => {
  const needle = query.toLocaleLowerCase();
  if (needle === "") return null;
  const lines = text.split(/\r?\n/);
  for (const [index, line] of lines.entries()) {
    if (line.toLocaleLowerCase().includes(needle)) {
      return {
        path: "",
        line: index + 1,
        snippet: line.replace(/\s+/g, " ").trim().slice(0, 220),
      };
    }
  }
  return null;
};

export const relativeSearchLabel = (path: string, root: string): string => {
  if (path === root) return path;
  const prefix = root === "/" ? "/" : `${root.replace(/\/+$/, "")}/`;
  return path.startsWith(prefix) ? path.slice(prefix.length) : path;
};
