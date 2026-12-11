/**
 * XDG Trash helpers shared by the file manager and the desktop icon layer.
 *
 * `gio trash` remains the preferred path because it also talks to the portal
 * on sandboxed systems.  These helpers implement the freedesktop Trash
 * specification for hosts without gio:
 *
 *   $XDG_DATA_HOME/Trash/files/<name>
 *   $XDG_DATA_HOME/Trash/info/<name>.trashinfo
 *
 * The `.trashinfo` file is what lets the desktop and `gio trash --restore`
 * restore an item to its original location, so writing it is not optional.
 */

export type TrashPaths = {
  root: string;
  files: string;
  info: string;
};

export const trashPaths = (home: string, dataHome = `${home}/.local/share`): TrashPaths => {
  const base = dataHome.replace(/\/+$/, "");
  return {
    root: `${base}/Trash`,
    files: `${base}/Trash/files`,
    info: `${base}/Trash/info`,
  };
};

export const trashBaseName = (path: string): string =>
  path.replace(/\/+$/, "").split("/").pop() ?? path;

const splitExtension = (name: string): { stem: string; extension: string } => {
  const dot = name.lastIndexOf(".");
  if (dot <= 0 || dot === name.length - 1) return { stem: name, extension: "" };
  return { stem: name.slice(0, dot), extension: name.slice(dot) };
};

/**
 * Pick the Trash file name for an item.  The original name is kept when it is
 * free; collisions get `name (2).ext`, matching the Nautilus convention.
 */
export const chooseTrashName = (
  source: string,
  taken: ReadonlySet<string> = new Set<string>(),
): string => {
  const name = trashBaseName(source);
  if (!taken.has(name)) return name;
  const { stem, extension } = splitExtension(name);
  for (let index = 2; index < 10_000; index += 1) {
    const candidate = `${stem} (${index})${extension}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `${stem} (${Date.now()})${extension}`;
};

/** Percent-encode an absolute path as required by the Trash specification. */
export const encodeTrashPath = (path: string): string =>
  path
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");

const two = (value: number): string => String(value).padStart(2, "0");

/** `YYYY-MM-DDTHH:mm:ss` in local time, the format used by DeletionDate. */
export const trashTimestamp = (date: Date = new Date()): string =>
  `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}` +
  `T${two(date.getHours())}:${two(date.getMinutes())}:${two(date.getSeconds())}`;

export const trashInfoText = (originalPath: string, date: Date = new Date()): string =>
  `[Trash Info]\nPath=${encodeTrashPath(originalPath)}\nDeletionDate=${trashTimestamp(date)}\n`;

export type TrashPlanEntry = {
  source: string;
  name: string;
  filesPath: string;
  infoPath: string;
  info: string;
};

/**
 * Build the destination paths for one item.  `taken` contains the names that
 * already exist in `Trash/files` and `Trash/info`; the app checks both so an
 * orphaned info file cannot be overwritten.
 */
export const planTrashEntry = (
  source: string,
  paths: TrashPaths,
  taken: ReadonlySet<string> = new Set<string>(),
  date: Date = new Date(),
): TrashPlanEntry => {
  const name = chooseTrashName(source, taken);
  return {
    source,
    name,
    filesPath: `${paths.files}/${name}`,
    infoPath: `${paths.info}/${name}.trashinfo`,
    info: trashInfoText(source, date),
  };
};
