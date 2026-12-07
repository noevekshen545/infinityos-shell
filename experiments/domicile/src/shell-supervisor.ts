/**
 * A small supervisor around the shell bundle.
 *
 * A JavaScript failure used to leave a fatal card until someone pressed
 * Reload.  The supervisor reloads the page after an uncaught error, but only
 * a few times per session: a deterministic crash must end on the fatal card,
 * not in a reload loop.
 */

export const RECOVERY_WINDOW_MS = 5 * 60_000;
export const MAX_RECOVERIES = 3;
export const RECOVERY_DELAY_MS = 1_500;
const STORAGE_KEY = "infinityos.domicile.shell.recoveries";

/** Timestamps inside the current recovery window, oldest first. */
export const recoveriesInWindow = (
  events: readonly unknown[],
  now: number,
  windowMs = RECOVERY_WINDOW_MS,
): number[] =>
  events
    .filter((value): value is number => typeof value === "number" && Number.isFinite(value))
    .filter((at) => at <= now && now - at < windowMs)
    .sort((first, second) => first - second);

/** Whether another automatic reload is allowed. */
export const recoveryAllowed = (
  events: readonly unknown[],
  now: number,
  max = MAX_RECOVERIES,
  windowMs = RECOVERY_WINDOW_MS,
): boolean => recoveriesInWindow(events, now, windowMs).length < Math.max(1, max);

/** Record one recovery, keeping only the current window. */
export const rememberRecovery = (
  events: readonly unknown[],
  now: number,
  windowMs = RECOVERY_WINDOW_MS,
): number[] => [...recoveriesInWindow(events, now, windowMs), now];

/**
 * The cap must survive a reload.  Without working storage a reload could
 * loop forever, so an unreadable store disables automatic recovery and leaves
 * the ordinary fatal card in place.
 */
const readEvents = (): number[] | null => {
  try {
    const parsed = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? "[]") as unknown;
    return Array.isArray(parsed) ? recoveriesInWindow(parsed, Date.now()) : [];
  } catch {
    return null;
  }
};

const writeEvents = (events: readonly number[]): boolean => {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(events));
    return true;
  } catch {
    return false;
  }
};

const recoveryCard = (): void => {
  if (typeof document === "undefined") return;
  try {
    const host = document.documentElement;
    if (host === null) return;
    const card = document.createElement("div");
    card.setAttribute("role", "status");
    card.textContent = "Перезапуск shell… / Restarting the shell…";
    card.style.cssText = [
      "position:fixed",
      "left:50%",
      "bottom:32px",
      "transform:translateX(-50%)",
      "z-index:2147483647",
      "padding:10px 18px",
      "border-radius:999px",
      "background:rgba(18,22,34,.92)",
      "color:#e8ecff",
      "font:600 13px/1.4 system-ui,sans-serif",
      "box-shadow:0 8px 28px rgba(0,0,0,.45)",
      "pointer-events:none",
    ].join(";");
    host.append(card);
  } catch {
    // A half-built document must not stop recovery.
  }
};

let installed = false;
let scheduled = false;

/**
 * Schedule one reload.  Returns false when the budget is exhausted, so the
 * caller can leave a repair UI on screen instead.
 */
export const requestShellRecovery = (reason: string): boolean => {
  if (scheduled) return true;
  const now = Date.now();
  const events = readEvents();
  if (events === null) return false;
  if (!recoveryAllowed(events, now)) return false;
  if (!writeEvents(rememberRecovery(events, now))) return false;
  scheduled = true;
  try {
    console.error(`infinity-domicile: recovering shell (${reason})`);
  } catch {
    // Console can be absent.
  }
  recoveryCard();
  window.setTimeout(() => {
    try {
      location.reload();
    } catch {
      // Nothing else to do; the fatal card remains.
    }
  }, RECOVERY_DELAY_MS);
  return true;
};

/**
 * Install once, before the shell creates its DOM.  Errors from other pages
 * (apps and most extensions live in iframes) do not reach this window.
 */
export const installShellSupervisor = (): void => {
  if (installed) return;
  installed = true;
  window.addEventListener("error", (event) => {
    const filename = event.filename ?? "";
    // Inline scripts have an empty filename.  A named file must be the shell
    // bundle; a failed extension script must not restart the desktop.
    if (filename !== "" && !/shell\.js(?:[?#]|$)|domicile\/shell/.test(filename)) return;
    requestShellRecovery("uncaught error");
  });
  window.addEventListener("unhandledrejection", (event) => {
    const reason = event.reason as { name?: unknown; message?: unknown } | string | undefined;
    const name = typeof reason === "string" ? "" : String(reason?.name ?? "");
    const message = typeof reason === "string" ? reason : String(reason?.message ?? "");
    // Aborted fetches, deliberate cancellations and clipboard permission
    // denials are normal.  Reloading the desktop for a failed copy loses every
    // open window and is never the right recovery.
    if (
      /AbortError|NotAllowedError|SecurityError|The operation was aborted|cancelled|canceled|clipboard|writeText/i.test(
        `${name} ${message}`,
      )
    ) {
      return;
    }
    requestShellRecovery("unhandled rejection");
  });
};
