/**
 * Health checks for shell-hosted app iframes.
 *
 * `checkedIframe` must not call a healthy app "failed" just because a heavy
 * page has not fired `load` yet, and it must not trust a browser error page.
 * These helpers keep that policy testable without booting the whole shell.
 */

export type FrameProbe =
  | { state: "ok"; status: number }
  | { state: "http"; status: number }
  | { state: "offline"; error: string }
  | { state: "unknown"; reason: string };

type ProbeOptions = {
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
  /** The shell origin. Defaults to `location.origin` in the browser. */
  origin?: string;
};

const errorPrefix =
  /^\s*(?:404\b|500\b|502\b|503\b|504\b|not found\b|page not found\b|internal server error\b|error response\b)/i;

/**
 * A short document whose title/body is an HTTP error page.  Long app bodies are
 * never matched: a real editor may legitimately contain the word "error".
 * Only markers at the very start count, and the body must be small enough to be
 * a generated error page rather than an application.
 */
export const looksLikeErrorDocument = (doc: Document | null): boolean => {
  if (doc === null) return false;
  const title = (doc.title ?? "").trim();
  if (errorPrefix.test(title)) return true;
  // A named application is authoritative: an empty result state such as
  // "Not found" inside a real editor must not be called a failed load.  Only
  // an untitled generated error document falls back to the body marker.
  if (title !== "") return false;
  const body = doc.body;
  if (body === null) return false;
  const text = (body.textContent ?? "").replace(/\s+/g, " ").trim();
  return text.length > 0 && text.length <= 600 && errorPrefix.test(text);
};

/** Whether the frame document has painted anything an error page would not. */
export const frameHasContent = (doc: Document | null): boolean => {
  if (doc === null) return false;
  const body = doc.body;
  if (body === null) return false;
  return body.childElementCount > 0 || (body.textContent ?? "").trim() !== "";
};

/**
 * Probe an app URL before/while the frame loads.  A HEAD request is not used:
 * the InfinityOS server serves HEAD through GET but older builds answer 501.
 * The response body is discarded, so a heavy HTML page costs one fetch but no
 * script execution.
 */
export const probeFrameSource = async (
  src: string,
  options: ProbeOptions = {},
): Promise<FrameProbe> => {
  let url: URL;
  try {
    url = new URL(src, globalThis.location?.href ?? "http://127.0.0.1/");
  } catch {
    return { state: "unknown", reason: "invalid-url" };
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    return { state: "unknown", reason: "scheme" };
  }
  const origin = options.origin ?? globalThis.location?.origin ?? "";
  if (origin !== "" && url.origin !== origin) {
    return { state: "unknown", reason: "cross-origin" };
  }
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  if (typeof fetchImpl !== "function") {
    return { state: "unknown", reason: "fetch-unavailable" };
  }
  const controller = new AbortController();
  const timeout = Math.max(1_000, options.timeoutMs ?? 6_000);
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetchImpl(url.toString(), {
      method: "GET",
      cache: "no-store",
      credentials: "same-origin",
      signal: controller.signal,
    });
    // A no-cors response cannot expose the status but does prove the service
    // answered.  In the shell the probe is same-origin, so this is just a
    // guard for unusual embedders.
    if (response.type === "opaque") return { state: "ok", status: 0 };
    if (response.ok) return { state: "ok", status: response.status };
    return { state: "http", status: response.status };
  } catch (error) {
    return {
      state: "offline",
      error: error instanceof Error ? error.message : String(error),
    };
  } finally {
    clearTimeout(timer);
  }
};
