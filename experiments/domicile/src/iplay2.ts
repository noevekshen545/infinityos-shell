/**
 * iPlay 2.0 (Infinity Play) is a separate web application served by the shell
 * backend.  The shell only owns its window and launch contract; the legacy
 * PortProtonApp remains available as the classic `iplay` implementation.
 *
 * Contract with the page:
 *   GET /apps/iplay2.html?path=<absolute .exe path>&lang=<ru|en>&launch=1
 * `game` is reserved for a future library identifier.  `launch` asks the page
 * to start the file once it has imported and prepared it; a plain menu launch
 * omits it, so the page only opens the item.  Both values are optional:
 * without either the page opens its own library.
 */

export type Iplay2Query = {
  /** Absolute path to a Windows executable to preselect. */
  path?: string;
  /** Optional game identifier from a future library hand-off. */
  game?: string;
  lang?: string;
  /** Start the file after importing it (a Files double-click). */
  launch?: boolean;
};

/**
 * Explicit INFINITY_IPLAY2 override.  `undefined` means the variable was not
 * set (or empty), so the stored setting/default decides.  Falsey values must
 * stay distinguishable from an unset variable: they force the feature off even
 * though Minimal builds enable it by default.
 */
export const iplay2FlagOverride = (
  value: string | null | undefined,
): boolean | undefined => {
  const clean = (value ?? "").trim().toLowerCase();
  if (clean === "1" || clean === "true" || clean === "yes" || clean === "on") {
    return true;
  }
  if (clean === "0" || clean === "false" || clean === "no" || clean === "off") {
    return false;
  }
  return undefined;
};

/** Values an operator may put in INFINITY_IPLAY2 to enable the feature. */
export const isIplay2FlagValue = (value: string | null | undefined): boolean =>
  iplay2FlagOverride(value) === true;

/** Windows files that the old silent launcher used to handle directly. */
export const isWindowsLaunchFile = (path: string): boolean =>
  /\.(exe|msi|lnk|bat|cmd|com|reg)$/i.test(path.trim());

/** Build the page URL without dropping an override that already has a query. */
export const iplay2Url = (page: string, query: Iplay2Query = {}): string => {
  const url = new URL(page, globalThis.location?.href ?? "http://127.0.0.1/");
  if (query.path !== undefined && query.path !== "") {
    url.searchParams.set("path", query.path);
  }
  if (query.game !== undefined && query.game !== "") {
    url.searchParams.set("game", query.game);
  }
  if (query.lang !== undefined && query.lang !== "") {
    url.searchParams.set("lang", query.lang);
  }
  if (query.launch === true) {
    url.searchParams.set("launch", "1");
  }
  return url.toString();
};
