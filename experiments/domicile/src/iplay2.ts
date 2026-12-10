/**
 * iPlay 2.0 (Infinity Play) is a separate web application served by the shell
 * backend.  The shell only owns its window and launch contract; the legacy
 * PortProtonApp remains the default `iplay` implementation.
 *
 * Contract with the page:
 *   GET /apps/iplay2.html?path=<absolute .exe path>&lang=<ru|en>
 * `game` is reserved for a future library identifier.  Both values are
 * optional: without either the page opens its own library.
 */

export type Iplay2Query = {
  /** Absolute path to a Windows executable to preselect. */
  path?: string;
  /** Optional game identifier from a future library hand-off. */
  game?: string;
  lang?: string;
};

/** Values an operator may put in INFINITY_IPLAY2. */
export const isIplay2FlagValue = (value: string | null | undefined): boolean => {
  const clean = (value ?? "").trim().toLowerCase();
  return clean === "1" || clean === "true" || clean === "yes" || clean === "on";
};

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
  return url.toString();
};
