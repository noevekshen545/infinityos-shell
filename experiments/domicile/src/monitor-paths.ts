/**
 * Per-user paths of the Rust resource monitor.
 *
 * The daemon writes to `%t/infinity-monitor.json`, i.e. the caller's
 * `$XDG_RUNTIME_DIR`. The shell must not assume that the first human account is
 * UID 1000: an installed system can give the first user another id, and the
 * panel would silently fall back to spawning `pactl`/`nmcli` on every poll.
 */

export type MonitorPaths = {
  /** Panel fragment first, the full monitor as a fallback. */
  panel: string[];
  /** Full process/monitor payload only. */
  full: string[];
};

const uidText = (uid: string | number): string => {
  const text = String(uid).trim();
  return /^\d+$/.test(text) ? text : "";
};

/** Pure path builder, used by the shell, widgets, tasks and tests. */
export const monitorPathsForUid = (uid: string | number): MonitorPaths => {
  const id = uidText(uid);
  const full = id === "" ? [] : [`/run/user/${id}/infinity-monitor.json`];
  full.push("/run/infinity-monitor.json");
  const panel = id === "" ? [] : [`/run/user/${id}/infinity-panel.json`];
  panel.push(...full);
  return { panel, full };
};

/**
 * Resolve the current UID once. `id -u` is a single short process per consumer;
 * callers cache the result for the lifetime of the shell/app window.
 */
export const resolveMonitorUid = async (
  run: (argv: string[]) => Promise<string>,
): Promise<string> => {
  try {
    return (await run(["id", "-u"])).trim();
  } catch {
    return "";
  }
};
