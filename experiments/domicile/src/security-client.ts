/**
 * HTTP client for the InfinityOS security centre backend.
 *
 * Everything goes through the local shell API (`/api/security/*`), which owns
 * the long-running scan/audit jobs and talks to the installed local tools.
 */
import { NOTES_BASE_URL, NOTES_START_COMMAND, NOTES_TOKEN_SCRIPT } from "./notes-client";

export type SecurityResult<T> =
  | { ok: true; value: T; status: number }
  | { ok: false; status: number; error: string; offline?: boolean; unauthorized?: boolean };

type Options = {
  run: (argv: string[]) => Promise<string>;
  write?: (path: string, data: string) => Promise<unknown>;
  baseUrl?: string;
};

const shq = (value: string): string => `'${value.replace(/'/g, "'\\''")}'`;

const base64Utf8 = (value: string): string => {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
};

const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => window.setTimeout(resolve, ms));

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const parseJson = (value: string): unknown => {
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return undefined;
  }
};

export class SecurityClient {
  private readonly options: Options;
  private readonly baseUrl: string;
  private token = "";
  private ready = false;
  private ensuring: Promise<SecurityResult<undefined>> | null = null;

  constructor(options: Options) {
    this.options = options;
    this.baseUrl = (options.baseUrl ?? NOTES_BASE_URL).replace(/\/+$/, "");
  }

  async ensure(waitMs = 8000): Promise<SecurityResult<undefined>> {
    if (this.ready && this.token !== "") {
      return { ok: true, value: undefined, status: 200 };
    }
    if (this.ensuring !== null) return this.ensuring;
    this.ensuring = this.doEnsure(waitMs).finally(() => {
      this.ensuring = null;
    });
    return this.ensuring;
  }

  private async doEnsure(waitMs: number): Promise<SecurityResult<undefined>> {
    let up = await this.probe();
    if (!up) {
      try {
        await this.options.run(["sh", "-c", NOTES_START_COMMAND]);
      } catch {
        // The wait loop is the source of truth.
      }
      const deadline = Date.now() + Math.max(1000, Math.min(waitMs, 15000));
      while (Date.now() < deadline) {
        await delay(350);
        up = await this.probe();
        if (up) break;
      }
    }
    if (!up) {
      return { ok: false, status: 0, offline: true, error: "The InfinityOS shell service is not reachable." };
    }
    let token = await this.readToken();
    for (let attempt = 0; token === "" && attempt < 6; attempt += 1) {
      await delay(180);
      token = await this.readToken();
    }
    if (token === "") {
      return { ok: false, status: 401, unauthorized: true, error: "The InfinityOS access token is not available." };
    }
    this.token = token;
    this.ready = true;
    return { ok: true, value: undefined, status: 200 };
  }

  private async readToken(): Promise<string> {
    try {
      const output = await this.options.run(["sh", "-c", NOTES_TOKEN_SCRIPT]);
      return output.split(/\r?\n/).map((line) => line.trim()).find((line) => line !== "") ?? "";
    } catch {
      return "";
    }
  }

  private async probe(): Promise<boolean> {
    try {
      const output = await this.options.run([
        "curl", "-sS", "--max-time", "2", "-o", "/dev/null", "-w", "%{http_code}",
        `${this.baseUrl}/`,
      ]);
      const code = output.trim();
      return /^\d{3}$/.test(code) && code !== "000";
    } catch {
      return false;
    }
  }

  status(): Promise<SecurityResult<unknown>> { return this.request("GET", "/api/security/status"); }
  job(): Promise<SecurityResult<unknown>> { return this.request("GET", "/api/security/job"); }
  log(limit = 160): Promise<SecurityResult<unknown>> { return this.request("GET", `/api/security/log?limit=${limit}`); }
  quarantine(): Promise<SecurityResult<unknown>> { return this.request("GET", "/api/security/quarantine"); }
  profiles(): Promise<SecurityResult<unknown>> { return this.request("GET", "/api/security/profiles"); }
  sessions(): Promise<SecurityResult<unknown>> { return this.request("GET", "/api/security/sessions"); }
  rules(): Promise<SecurityResult<unknown>> { return this.request("GET", "/api/security/rules"); }
  schedules(): Promise<SecurityResult<unknown>> { return this.request("GET", "/api/security/schedules"); }
  firewall(): Promise<SecurityResult<unknown>> { return this.request("GET", "/api/security/firewall"); }
  firewallApply(preset: string, rules: unknown[]): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/security/firewall/apply", { preset, rules });
  }
  firewallDisable(): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/security/firewall/disable");
  }
  crypto(): Promise<SecurityResult<unknown>> { return this.request("GET", "/api/security/crypto"); }
  cryptoOpen(path: string, password: string, mapper = ""): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/security/crypto/open", { path, password, mapper });
  }
  cryptoClose(mapper: string): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/security/crypto/close", { mapper });
  }
  cryptoMount(mapper: string): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/security/crypto/mount", { mapper });
  }
  cryptoCreate(path: string, sizeGb: number, password: string, filesystem: string): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/security/crypto/create", { path, size_gb: sizeGb, password, filesystem });
  }
  cryptoDelete(id: string): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/security/crypto/delete", { id });
  }

  scan(targets: string[], options: Record<string, unknown>): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/security/scan", { targets, options });
  }
  update(): Promise<SecurityResult<unknown>> { return this.request("POST", "/api/security/update"); }
  stop(): Promise<SecurityResult<unknown>> { return this.request("POST", "/api/security/job/stop"); }
  pause(paused: boolean): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/security/job/pause", { paused });
  }
  restoreQuarantine(id: string): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/security/quarantine/restore", { id });
  }
  deleteQuarantine(id: string): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/security/quarantine/delete", { id });
  }
  clearQuarantine(): Promise<SecurityResult<unknown>> { return this.request("POST", "/api/security/quarantine/clear"); }

  integrityBaseline(roots: string[], excludes: string[], algorithm: string): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/security/integrity/baseline", { roots, excludes, algorithm });
  }
  integrityScan(roots: string[], excludes: string[]): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/security/integrity/scan", { roots, excludes });
  }
  audit(): Promise<SecurityResult<unknown>> { return this.request("POST", "/api/security/audit"); }
  rulesScan(target: string): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/security/rules/scan", { target });
  }
  rulesSave(name: string, content: string): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/security/rules/save", { name, content });
  }
  rulesDelete(name: string): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/security/rules/delete", { name });
  }
  profileGet(name: string): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/security/profile", { name });
  }
  profileSave(name: string, content: string): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/security/profile/save", { name, content });
  }
  setDefaultProfile(name: string): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/security/default", { name });
  }
  profileDelete(name: string): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/security/profile/delete", { name });
  }
  profileTest(name: string): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/security/profile/test", { name });
  }
  launch(app: string, profile: string): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/security/launch", { app, profile });
  }
  stopSession(pid: number): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/security/session/stop", { pid });
  }
  accessMode(profile: string, mode: string): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/security/access/mode", { profile, mode });
  }
  accessReload(): Promise<SecurityResult<unknown>> { return this.request("POST", "/api/security/access/reload"); }
  rootkitsScan(): Promise<SecurityResult<unknown>> { return this.request("POST", "/api/security/rootkits/scan"); }
  rootkitsUpdate(): Promise<SecurityResult<unknown>> { return this.request("POST", "/api/security/rootkits/update"); }
  usbguardGenerate(): Promise<SecurityResult<unknown>> { return this.request("POST", "/api/security/usbguard/generate"); }
  usbguardService(action: string): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/security/usbguard/service", { action });
  }
  usbguardDevice(id: number, action: "allow" | "block"): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/security/usbguard/device", { id, action });
  }
  onaccess(action: "start" | "stop"): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/security/onaccess", { action });
  }

  onaccessConfig(key: "prevention" | "include_home", enabled: boolean): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/security/onaccess/config", { key, enabled });
  }

  cryptoHeader(path: string, target = ""): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/security/crypto/header", { path, target });
  }

  cryptoKey(path: string, password: string, newPassword: string, action: "change" | "add"): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/security/crypto/key", { path, password, new_password: newPassword, action });
  }

  cryptoTpm(path: string, password: string, action: "enroll" | "wipe"): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/security/crypto/tpm", { path, password, action });
  }

  cryptoInventory(path: string): Promise<SecurityResult<unknown>> {
    return this.request("GET", `/api/security/crypto/inventory?path=${encodeURIComponent(path)}`);
  }

  cryptoFido2(path: string, password: string, action: "enroll" | "wipe"): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/security/crypto/fido2", { path, password, action });
  }

  cryptoRemoveSlot(path: string, password: string, slot: number): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/security/crypto/slot/remove", { path, password, slot });
  }

  cryptoConvert(path: string): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/security/crypto/convert", { path });
  }

  cryptoReencrypt(path: string, password: string, slot = 0): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/security/crypto/reencrypt", { path, password, slot });
  }

  cryptoReencryptCancel(): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/security/crypto/reencrypt/cancel", {});
  }

  cryptoReencryptStatus(): Promise<SecurityResult<unknown>> {
    return this.request("GET", "/api/security/crypto/reencrypt/status");
  }
  vulnerabilities(): Promise<SecurityResult<unknown>> { return this.request("POST", "/api/security/vulnerabilities"); }
  storageStatus(): Promise<SecurityResult<unknown>> { return this.request("GET", "/api/storage/status"); }
  storageInfo(path: string): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/storage/info", { path });
  }
  storageCompressEnable(path: string, algorithm: string): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/storage/compress/enable", { path, algorithm });
  }
  storageCompressExisting(path: string, algorithm: string): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/storage/compress/existing", { path, algorithm });
  }

  btrfsStatus(path = "/"): Promise<SecurityResult<unknown>> {
    return this.request("GET", `/api/storage/btrfs/status?path=${encodeURIComponent(path)}`);
  }

  scrubStart(path = "/"): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/storage/scrub/start", { path });
  }

  scrubCancel(path = "/"): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/storage/scrub/cancel", { path });
  }

  balanceStart(path = "/", usage = 5): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/storage/balance/start", { path, usage });
  }

  balanceCancel(path = "/"): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/storage/balance/cancel", { path });
  }
  vaultInit(name: string, cipher: string, mount: string, password: string): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/storage/vault/init", { name, cipher, mount, password });
  }
  vaultMount(cipher: string, mount: string, password: string): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/storage/vault/mount", { cipher, mount, password });
  }
  vaultUnmount(mount: string): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/storage/vault/unmount", { mount });
  }
  vaultPasswd(cipher: string, oldPassword: string, newPassword: string): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/storage/vault/passwd", { cipher, old: oldPassword, new: newPassword });
  }
  scheduleSave(item: Record<string, unknown>): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/security/schedule/save", item);
  }
  scheduleDelete(id: string): Promise<SecurityResult<unknown>> {
    return this.request("POST", "/api/security/schedule/delete", { id });
  }
  logClear(): Promise<SecurityResult<unknown>> { return this.request("POST", "/api/security/log/clear"); }

  async request(method: "GET" | "POST", path: string, body?: unknown): Promise<SecurityResult<unknown>> {
    const ready = await this.ensure();
    if (!ready.ok) {
      return {
        ok: false,
        status: ready.status,
        error: ready.error,
        ...(ready.offline === true ? { offline: true } : {}),
        ...(ready.unauthorized === true ? { unauthorized: true } : {}),
      };
    }
    const encoded = body === undefined || this.options.write !== undefined
      ? ""
      : base64Utf8(JSON.stringify(body));
    const headers = [
      `-H ${shq(`X-Infinity-Token: ${this.token}`)}`,
      "-H 'Accept: application/json'",
    ];
    if (method !== "GET") headers.push("-H 'Origin: http://127.0.0.1:8787'");
    let tempPath = "";
    if (body !== undefined) {
      headers.push("-H 'Content-Type: application/json'");
      if (this.options.write !== undefined) {
        // LUKS/FIDO2/TPM passphrases must never reach the disk-backed cache.
        // /dev/shm is a tmpfs; the 0700 directory and 0600 file keep other
        // users out until the finally block removes the body.
        const tempDir = "/dev/shm/infinityos-security";
        tempPath = `${tempDir}/request-${Date.now()}-${Math.random().toString(36).slice(2)}.json`;
        try {
          await this.options.run([
            "sh",
            "-c",
            `umask 077; mkdir -p ${shq(tempDir)}; chmod 700 ${shq(tempDir)}`,
          ]);
          await this.options.write(tempPath, JSON.stringify(body));
          await this.options.run(["chmod", "600", tempPath]);
          headers.push(`--data-binary @${shq(tempPath)}`);
        } catch (error) {
          return {
            ok: false,
            status: 0,
            error: error instanceof Error ? error.message : "Could not prepare the request body.",
          };
        }
      } else {
        headers.push("--data-binary @-");
      }
    }
    const curl = [
      "curl", "-sS", "--max-time", "60", "-X", method, ...headers,
      "-w '\\n%{http_code}'", shq(`${this.baseUrl}${path}`),
    ].join(" ");
    const command = encoded === ""
      ? `${curl} 2>/dev/null || true`
      : `printf %s ${shq(encoded)} | base64 -d | ${curl} 2>/dev/null || true`;
    let output = "";
    try {
      output = await this.options.run(["sh", "-c", command]);
    } catch {
      output = "";
    } finally {
      if (tempPath !== "") {
        await this.options.run(["rm", "-f", tempPath]).catch(() => undefined);
      }
    }
    const match = /\n(\d{3})\s*$/.exec(output);
    const status = match === null ? 0 : Number(match[1]);
    const raw = match === null ? output : output.slice(0, match.index);
    if (status === 0) {
      this.ready = false;
      return { ok: false, status: 0, offline: true, error: "Security service is not reachable." };
    }
    if (status === 401 || status === 403) {
      this.ready = false;
      this.token = "";
      return { ok: false, status, unauthorized: true, error: "The InfinityOS service rejected the access token." };
    }
    const parsed = parseJson(raw.trim());
    if (status >= 400) {
      return {
        ok: false,
        status,
        error: isRecord(parsed) && typeof parsed.error === "string" ? parsed.error : `Security API HTTP ${status}`,
      };
    }
    if (parsed === undefined) {
      return { ok: false, status, error: "Security API returned invalid JSON." };
    }
    if (isRecord(parsed) && parsed.ok === false) {
      return {
        ok: false,
        status,
        error: typeof parsed.error === "string" ? parsed.error : "Security operation failed.",
      };
    }
    return { ok: true, status, value: parsed };
  }
}
