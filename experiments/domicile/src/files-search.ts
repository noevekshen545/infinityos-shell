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
  grep: boolean;
  pdftotext: boolean;
};

export type SearchHit = {
  path: string;
  line: number;
  snippet: string;
  /** Nearby lines supplied by `rg --context`; absent for grep/PDF hits. */
  context?: string[];
};

export type ContentSearchCandidate = {
  tool: "rg" | "grep";
  argv: string[];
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
 * the "current folder" scope also searches every subfolder.  Hidden entries
 * are pruned unless the app's Hidden toggle is on.
 */
export const findArgs = (
  root: string,
  scope: SearchScope,
  selector: readonly string[],
  includeHidden = false,
): string[] => {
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
  const hiddenPrune = includeHidden ? [] : ["-path", "*/.*", "-prune", "-o"];
  return ["timeout", "30", "find", root, ...prune, ...hiddenPrune, ...selector, "-print0"];
};

export const filenameSearchArgs = (
  root: string,
  scope: SearchScope,
  includeHidden = false,
): string[] => findArgs(root, scope, ["-type", "f"], includeHidden);

export const pdfSearchArgs = (
  root: string,
  scope: SearchScope,
  includeHidden = false,
): string[] =>
  findArgs(root, scope, ["-type", "f", "-iname", "*.pdf"], includeHidden);

export const contentSearchArgs = (
  query: string,
  root: string,
  scope: SearchScope,
  includeHidden = false,
): string[] => [
  "timeout",
  "45",
  "rg",
  "--json",
  "--fixed-strings",
  "--ignore-case",
  "--no-messages",
  "--context",
  "2",
  "--max-count",
  "5",
  ...(includeHidden ? ["--hidden"] : []),
  ...(scope === "pc" ? ["--glob", "!proc/**", "--glob", "!sys/**", "--glob", "!dev/**"] : []),
  ...(scope === "pc" ? ["--glob", "!run/**", "--glob", "!tmp/**"] : []),
  ...RG_EXCLUDES.flatMap((glob) => ["--glob", glob]),
  "--glob",
  "!*.pdf",
  "--",
  query,
  root,
];

/**
 * GNU grep fallback. `-Z` puts a NUL after each path, so paths containing
 * spaces, colons and parentheses survive. `-I` skips binary files the same
 * way ripgrep does. Hidden entries are excluded only while the toggle is off.
 */
export const grepSearchArgs = (
  query: string,
  root: string,
  scope: SearchScope,
  includeHidden = false,
): string[] => {
  const excludes = includeHidden ? [] : ["--exclude=.*", "--exclude-dir=.*"];
  const pc =
    scope === "pc"
      ? PC_SEARCH_EXCLUDES.flatMap((path) => [
          "--exclude-dir",
          path.replace(/^\/+/, ""),
        ])
      : [];
  return [
    "timeout",
    "30",
    "grep",
    "-rInZ",
    "-F",
    "-i",
    "--binary-files=without-match",
    ...excludes,
    ...pc,
    "--exclude-dir=.git",
    "--exclude-dir=node_modules",
    "--exclude-dir=.cache",
    "--exclude-dir=__pycache__",
    "--exclude-dir=dist",
    "-e",
    query,
    "--",
    root,
  ];
};

export const contentSearchCandidates = (
  query: string,
  root: string,
  scope: SearchScope,
  tools: Pick<SearchTools, "rg" | "grep">,
  includeHidden = false,
): ContentSearchCandidate[] => {
  const candidates: ContentSearchCandidate[] = [];
  if (tools.rg) {
    candidates.push({
      tool: "rg",
      argv: contentSearchArgs(query, root, scope, includeHidden),
    });
  }
  if (tools.grep) {
    candidates.push({
      tool: "grep",
      argv: grepSearchArgs(query, root, scope, includeHidden),
    });
  }
  return candidates;
};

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

const normaliseSnippet = (line: string): string =>
  line.replace(/\s+/g, " ").trim().slice(0, 220);

/**
 * Parse `rg --json --context 2` output into one hit per file.  The first
 * matching line is the hit; nearby context lines are attached for the UI.
 * The JSON protocol keeps paths containing colons intact.
 */
export const parseRipgrepJson = (output: string, limit = 500): SearchHit[] => {
  const hits = new Map<string, SearchHit>();
  const context = new Map<string, string[]>();
  for (const line of output.split(/\r?\n/)) {
    if (line.trim() === "" || !line.startsWith("{")) continue;
    let message: RipgrepJson;
    try {
      message = JSON.parse(line) as RipgrepJson;
    } catch {
      continue;
    }
    if (message.type !== "match" && message.type !== "context") continue;
    const path = message.data?.path?.text ?? "";
    if (path === "") continue;
    const snippet = normaliseSnippet(message.data?.lines?.text ?? "");
    const lineNumber = message.data?.line_number ?? 0;
    if (message.type === "context") {
      const lines = context.get(path) ?? [];
      if (snippet !== "" && !lines.includes(`${lineNumber}: ${snippet}`)) {
        lines.push(`${lineNumber}: ${snippet}`);
        context.set(path, lines);
      }
      continue;
    }
    if (!hits.has(path)) {
      if (hits.size >= limit) break;
      hits.set(path, { path, line: lineNumber, snippet });
    }
  }
  return [...hits.values()].map((hit) => {
    const nearby = context.get(hit.path);
    if (nearby === undefined || nearby.length === 0) return hit;
    return { ...hit, context: nearby.slice(0, 4) };
  });
};

/**
 * Parse GNU grep `-rInZ` output.  Each record starts with the NUL-terminated
 * path followed by `line:text`.  Keeping only the first hit per file matches
 * the ripgrep path and keeps the results list readable.
 */
export const parseGrepOutput = (output: string, limit = 500): SearchHit[] => {
  const hits = new Map<string, SearchHit>();
  const pattern = /(?:^|[\n\0])([^\0\n]+)\0(\d+):([^\n]*)/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(output)) !== null) {
    if (hits.size >= limit) break;
    const path = match[1] ?? "";
    if (path === "" || hits.has(path)) continue;
    const lineNumber = Number.parseInt(match[2] ?? "0", 10);
    hits.set(path, {
      path,
      line: Number.isFinite(lineNumber) ? lineNumber : 0,
      snippet: normaliseSnippet(match[3] ?? ""),
    });
  }
  return [...hits.values()];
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
