/**
 * Pure helpers for the Infinity Browser.
 *
 * Kept apart from `browser-app.ts` so URL handling, vault matching, path
 * picking and relative times can be unit tested without a DOM or a running
 * compositor.
 */

export type BrowserLang = "ru" | "en";

/** The hostname a page belongs to, without `www.`, or "" when unparsable. */
export const browserHost = (url: string): string => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};

/** True when typed text looks like an address rather than a search query. */
export const browserIsUrl = (value: string): boolean =>
  /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value) ||
  /^localhost(:\d+)?(\/|$)/.test(value) ||
  /^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/|$)/.test(value) ||
  (/^[^\s]+\.[^\s]+$/.test(value) && !/\s/.test(value));

/** The scheme of an address, lowercased, or "". */
export const browserScheme = (value: string): string => {
  const match = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(value.trim());
  return (match?.[1] ?? "").toLowerCase();
};

const KNOWN_SCHEMES = new Set([
  "http",
  "https",
  "file",
  "ftp",
  "about",
  "chrome-extension",
  "mailto",
  "tel",
  "sms",
  "view-source",
]);

/**
 * Turn address-bar text into something to load. Bare hosts get `https://`,
 * anything else becomes a DuckDuckGo search. Known schemes are preserved;
 * an unknown `foo:bar` query stays a search instead of asking the desktop to
 * launch an application for it.
 */
export const browserNormaliseInput = (value: string): string => {
  const text = value.trim();
  if (text === "") return "";
  if (text.startsWith("//")) return `https:${text}`;
  if (browserIsUrl(text)) {
    const scheme = browserScheme(text);
    if (scheme === "") return `https://${text}`;
    if (KNOWN_SCHEMES.has(scheme)) return text;
    const rest = text.slice(scheme.length + 1);
    const hostLike =
      /^[a-zA-Z0-9.-]+$/.test(scheme) &&
      (scheme.includes(".") || scheme === "localhost" || /^\d+$/.test(scheme));
    const portLike = /^\d+(\/|$)/.test(rest);
    // `localhost:3000` and `example.com:8080` are hosts, not schemes.
    if (hostLike && portLike) return `https://${text}`;
    // An unknown `foo:bar` is a search, not an application launch.
    return `https://duckduckgo.com/?q=${encodeURIComponent(text)}`;
  }
  return `https://duckduckgo.com/?q=${encodeURIComponent(text)}`;
};

/** Compact "time ago" text used by history and the new tab. */
export const browserRelativeTime = (
  at: number,
  lang: BrowserLang,
  now = Date.now(),
): string => {
  const seconds = Math.max(1, Math.round((now - at) / 1000));
  if (seconds < 60) return lang === "ru" ? "сейчас" : "now";
  if (seconds < 3600) {
    const minutes = Math.floor(seconds / 60);
    return lang === "ru" ? `${minutes} мин` : `${minutes} min`;
  }
  if (seconds < 86400) {
    const hours = Math.floor(seconds / 3600);
    return lang === "ru" ? `${hours} ч` : `${hours} h`;
  }
  const days = Math.floor(seconds / 86400);
  return lang === "ru" ? `${days} д` : `${days} d`;
};

/** Greeting for the new tab, from the real local hour. */
export const browserGreeting = (lang: BrowserLang, hour: number): string => {
  const h = Math.max(0, Math.min(23, Math.trunc(hour)));
  if (lang === "ru") {
    if (h < 5) return "Доброй ночи";
    if (h < 12) return "Доброе утро";
    if (h < 18) return "Добрый день";
    return "Добрый вечер";
  }
  if (h < 5) return "Good night";
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
};

/** Chrome's zoom range, rounded so repeated steps stay readable. */
export const browserClampZoom = (value: number): number =>
  Math.min(5, Math.max(0.25, Math.round(value * 100) / 100));

/** Join a folder and a name without ever leaving the folder. */
export const browserJoinPath = (folder: string, name: string): string => {
  const trimmed = name.trim();
  if (trimmed === "") return folder.replace(/\/+$/, "") || "/";
  if (trimmed.startsWith("/")) return trimmed;
  if (trimmed.split("/").includes("..")) return folder.replace(/\/+$/, "") || "/";
  const base = folder.replace(/\/+$/, "");
  return base === "" ? `/${trimmed}` : `${base}/${trimmed}`;
};

/** The folder above `path`; `/` is its own parent. */
export const browserParentFolder = (path: string): string => {
  const clean = path.replace(/\/+$/, "");
  if (clean === "" || clean === "/") return "/";
  const index = clean.lastIndexOf("/");
  return index <= 0 ? "/" : clean.slice(0, index);
};

/** Whether a file name passes a chooser's accepted extension list. */
export const browserFileAccepted = (name: string, accept: readonly string[]): boolean => {
  if (accept.length === 0) return true;
  const lower = name.toLowerCase();
  return accept.some((extension) => {
    const clean = extension.toLowerCase().replace(/^\./, "");
    return clean !== "" && lower.endsWith(`.${clean}`);
  });
};

export type VaultEntryLike = {
  title: string;
  username: string;
  url: string;
};

const vaultHost = (url: string): string => {
  const text = url.trim();
  if (text === "") return "";
  return browserHost(/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(text) ? text : `https://${text}`);
};

/**
 * Entries whose site matches `url`: an exact host first, then the page's
 * parent domain (an entry for `example.com` matches `login.example.com`).
 *
 * A plain suffix test is deliberately avoided: `notexample.com` must not
 * match `example.com`.
 */
export const browserVaultEntriesFor = <T extends VaultEntryLike>(
  entries: readonly T[],
  url: string,
): T[] => {
  const host = browserHost(url);
  if (host === "") return [];
  const exact: T[] = [];
  const parent: T[] = [];
  for (const entry of entries) {
    const entryHost = vaultHost(entry.url);
    if (entryHost === "") continue;
    if (entryHost === host) exact.push(entry);
    else if (host.endsWith(`.${entryHost}`)) parent.push(entry);
  }
  return [...exact, ...parent];
};

/** The best entry for HTTP authentication, or undefined. */
export const browserBestVaultEntry = <T extends VaultEntryLike>(
  entries: readonly T[],
  url: string,
): T | undefined => browserVaultEntriesFor(entries, url)[0];

/** Search text for the "Search or enter address" field. */
export const browserSearchUrl = (query: string): string =>
  `https://duckduckgo.com/?q=${encodeURIComponent(query.trim())}`;
