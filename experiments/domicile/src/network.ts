/**
 * Pure helpers for `nmcli -t` output.  `nmcli` escapes `:` and `\` with a
 * backslash, so splitting on `:` directly truncates SSIDs and connection names
 * that contain a colon.
 */

export type WifiNetwork = {
  ssid: string;
  signal: number;
  security: string;
  active: boolean;
};

/** Split one `nmcli -t` line on unescaped colons and unescape the fields. */
export const nmcliFields = (line: string): string[] => {
  const fields: string[] = [];
  let current = "";
  let escaped = false;
  for (const character of line) {
    if (escaped) {
      current += character;
      escaped = false;
      continue;
    }
    if (character === "\\") {
      escaped = true;
      continue;
    }
    if (character === ":") {
      fields.push(current);
      current = "";
      continue;
    }
    current += character;
  }
  if (escaped) current += "\\";
  fields.push(current);
  return fields;
};

/**
 * Parse `nmcli -t -f [IN-USE,]SSID,SIGNAL,SECURITY device wifi list`.
 * Duplicate SSIDs are collapsed to the strongest signal.
 */
export const parseWifiList = (raw: string, activeFirst = false): WifiNetwork[] => {
  const networks = new Map<string, WifiNetwork>();
  for (const line of raw.split("\n")) {
    if (line.trim() === "") continue;
    const fields = nmcliFields(line);
    const offset = activeFirst ? 1 : 0;
    const ssid = (fields[offset] ?? "").trim();
    if (ssid === "") continue;
    const signal = Number(fields[offset + 1] ?? 0) || 0;
    const security = (fields[offset + 2] ?? "").trim();
    const active = activeFirst
      ? (fields[0] ?? "").trim() === "yes" || (fields[0] ?? "").trim() === "*"
      : false;
    const previous = networks.get(ssid);
    if (previous === undefined || signal > previous.signal) {
      networks.set(ssid, {
        ssid,
        signal,
        security,
        active: active || previous?.active === true,
      });
    } else if (active) {
      previous.active = true;
    }
  }
  return [...networks.values()].sort((first, second) => second.signal - first.signal);
};

/** A security field of `--` or an empty value means an open network. */
export const wifiNeedsPassword = (security: string): boolean => {
  const value = security.trim();
  return value !== "" && value !== "--";
};

/** Check `nmcli -t -f ACTIVE,SSID device wifi` for a successful connection. */
export const wifiIsConnected = (raw: string, ssid: string): boolean => {
  for (const line of raw.split("\n")) {
    if (line.trim() === "") continue;
    const fields = nmcliFields(line);
    const active = (fields[0] ?? "").trim();
    const name = (fields[1] ?? "").trim();
    if ((active === "yes" || active === "*") && name === ssid) return true;
  }
  return false;
};
