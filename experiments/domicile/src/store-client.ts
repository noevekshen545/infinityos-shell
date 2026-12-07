/**
 * HTTP client for the InfinityOS application store.
 *
 * The backend is the existing `shell/apps_store.py` and its /api/store/*
 * routes. This client only talks HTTP, so the old store page and the new
 * Domicile store share the same catalogs, jobs and package operations.
 */
import { NOTES_BASE_URL, NOTES_START_COMMAND, NOTES_TOKEN_SCRIPT } from "./notes-client";

export type StoreResult<T> =
  | { ok: true; value: T; status: number }
  | {
      ok: false;
      status: number;
      error: string;
      /** Parsed body of a 200 error envelope; some failures carry review data. */
      payload?: unknown;
      offline?: boolean;
      unauthorized?: boolean;
    };

type Options = {
  run: (argv: string[]) => Promise<string>;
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

/**
 * The store backend reports most failures as HTTP 200 with `{ok:false}` or
 * with an `error` key and no `ok`.  `ok:true` payloads may still carry an
 * informational `error` field (arch/aur search returns an empty string), so
 * they must stay successful.
 */
const failureMessage = (value: Record<string, unknown>, fallback: string): string | undefined => {
  if (value.ok === true) return undefined;
  const detail = typeof value.error === "string" ? value.error.trim() : "";
  if (value.ok === false) return detail === "" ? fallback : detail;
  return detail === "" ? undefined : detail;
};

export class StoreClient {
  private readonly options: Options;
  private readonly baseUrl: string;
  private token = "";
  private ready = false;
  private ensuring: Promise<StoreResult<undefined>> | null = null;

  constructor(options: Options) {
    this.options = options;
    this.baseUrl = (options.baseUrl ?? NOTES_BASE_URL).replace(/\/+$/, "");
  }

  async ensure(waitMs = 8000): Promise<StoreResult<undefined>> {
    if (this.ready && this.token !== "") {
      return { ok: true, value: undefined, status: 200 };
    }
    if (this.ensuring !== null) return this.ensuring;
    this.ensuring = this.doEnsure(waitMs).finally(() => {
      this.ensuring = null;
    });
    return this.ensuring;
  }

  private async doEnsure(waitMs: number): Promise<StoreResult<undefined>> {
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
      return {
        ok: false,
        status: 0,
        offline: true,
        error: "Store service is not reachable at 127.0.0.1:8787.",
      };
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
    let output = "";
    try {
      output = await this.options.run(["sh", "-c", NOTES_TOKEN_SCRIPT]);
    } catch {
      return "";
    }
    return output.split(/\r?\n/).map((line) => line.trim()).find((line) => line !== "") ?? "";
  }

  private async probe(): Promise<boolean> {
    let output = "";
    try {
      output = await this.options.run([
        "curl",
        "-sS",
        "--max-time",
        "2",
        "-o",
        "/dev/null",
        "-w",
        "%{http_code}",
        `${this.baseUrl}/`,
      ]);
    } catch {
      return false;
    }
    const code = output.trim();
    return /^\d{3}$/.test(code) && code !== "000";
  }

  summary(): Promise<StoreResult<unknown>> {
    return this.request("GET", "/api/store/summary");
  }

  health(): Promise<StoreResult<unknown>> {
    return this.request("GET", "/api/store/health");
  }

  apps(): Promise<StoreResult<unknown>> {
    return this.request("GET", "/api/store/apps");
  }

  updates(): Promise<StoreResult<unknown>> {
    return this.request("GET", "/api/store/updates");
  }

  arch(query: string): Promise<StoreResult<unknown>> {
    return this.request("GET", `/api/store/arch?q=${encodeURIComponent(query)}`);
  }

  aur(query: string): Promise<StoreResult<unknown>> {
    return this.request("GET", `/api/store/aur?q=${encodeURIComponent(query)}`);
  }

  aurReview(name: string): Promise<StoreResult<unknown>> {
    return this.request("GET", `/api/store/aur/review?name=${encodeURIComponent(name)}`);
  }

  packagePolicy(): Promise<StoreResult<unknown>> {
    return this.request("GET", "/api/store/package/policy");
  }

  setPackagePolicy(name: string, mode: "hold" | "ignore" | "pin" | "none"): Promise<StoreResult<unknown>> {
    return this.request("POST", "/api/store/package/policy/set", { name, mode });
  }

  clearPackagePolicy(name: string): Promise<StoreResult<unknown>> {
    return this.request("POST", "/api/store/package/policy/clear", { name });
  }

  flatpakStatus(): Promise<StoreResult<unknown>> {
    return this.request("GET", "/api/system/flatpak");
  }

  flatpakOverrides(id: string): Promise<StoreResult<unknown>> {
    return this.request("POST", "/api/system/flatpak", { action: "overrides", app: id });
  }

  flatpakSetOverrides(id: string, permissions: Record<string, string[]>): Promise<StoreResult<unknown>> {
    return this.request("POST", "/api/system/flatpak", {
      action: "set_overrides",
      app: id,
      permissions,
    });
  }

  flatpakResetOverrides(id: string): Promise<StoreResult<unknown>> {
    return this.request("POST", "/api/system/flatpak", { action: "reset_overrides", app: id });
  }

  installed(query = ""): Promise<StoreResult<unknown>> {
    return this.request("GET", `/api/store/installed?q=${encodeURIComponent(query)}`);
  }

  jobs(): Promise<StoreResult<unknown>> {
    return this.request("GET", "/api/store/jobs");
  }

  job(id: string): Promise<StoreResult<unknown>> {
    return this.request("GET", `/api/store/jobs?id=${encodeURIComponent(id)}`);
  }

  installPackage(name: string, source: string, reviewToken = ""): Promise<StoreResult<unknown>> {
    return this.request("POST", "/api/store/pkg/install", {
      name,
      source,
      review_token: reviewToken,
    });
  }

  removePackage(name: string, source: string): Promise<StoreResult<unknown>> {
    return this.request("POST", "/api/store/pkg/remove", { name, source });
  }

  installFlatpak(id: string): Promise<StoreResult<unknown>> {
    return this.request("POST", "/api/store/flatpak/install", { id });
  }

  removeFlatpak(id: string): Promise<StoreResult<unknown>> {
    return this.request("POST", "/api/store/flatpak/remove", { id });
  }

  launchFlatpak(id: string): Promise<StoreResult<unknown>> {
    return this.request("POST", "/api/store/flatpak/launch", { id });
  }

  startWebapp(id: string): Promise<StoreResult<unknown>> {
    return this.request("GET", `/api/store/webapp?id=${encodeURIComponent(id)}`);
  }

  installUpdate(file: string): Promise<StoreResult<unknown>> {
    return this.request("POST", "/api/store/update", { file });
  }

  removeApp(id: string, force = false): Promise<StoreResult<unknown>> {
    return this.request("POST", "/api/store/remove", { id, force });
  }

  async request(method: "GET" | "POST", path: string, body?: unknown): Promise<StoreResult<unknown>> {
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

    const encoded = body === undefined ? "" : base64Utf8(JSON.stringify(body));
    const headers = [
      `-H ${shq(`X-Infinity-Token: ${this.token}`)}`,
      "-H 'Accept: application/json'",
    ];
    if (method !== "GET") headers.push("-H 'Origin: http://127.0.0.1:8787'");
    if (body !== undefined) {
      headers.push("-H 'Content-Type: application/json'");
      headers.push("--data-binary @-");
    }
    const curl = [
      "curl",
      "-sS",
      "--max-time",
      "45",
      "-X",
      method,
      ...headers,
      "-w '\\n%{http_code}'",
      shq(`${this.baseUrl}${path}`),
    ].join(" ");
    const command =
      encoded === ""
        ? `${curl} 2>/dev/null || true`
        : `printf %s ${shq(encoded)} | base64 -d | ${curl} 2>/dev/null || true`;

    let output = "";
    try {
      output = await this.options.run(["sh", "-c", command]);
    } catch {
      output = "";
    }

    const match = /\n(\d{3})\s*$/.exec(output);
    const status = match === null ? 0 : Number(match[1]);
    const raw = match === null ? output : output.slice(0, match.index);
    if (status === 0) {
      this.ready = false;
      return { ok: false, status: 0, offline: true, error: "Store service is not reachable." };
    }
    if (status === 401 || status === 403) {
      this.ready = false;
      this.token = "";
      return { ok: false, status, unauthorized: true, error: "The InfinityOS service rejected the access token." };
    }
    const parsed = parseJson(raw.trim());
    if (status >= 400) {
      const detail = isRecord(parsed) && typeof parsed.error === "string"
        ? parsed.error.trim()
        : "";
      return {
        ok: false,
        status,
        error: detail === "" ? `Store API HTTP ${status}` : detail,
      };
    }
    if (parsed === undefined) {
      return { ok: false, status, error: "Store API returned invalid JSON." };
    }
    if (isRecord(parsed)) {
      const failure = failureMessage(parsed, "Store API request failed.");
      if (failure !== undefined) {
        return parsed.needs_review === true
          ? { ok: false, status, error: failure, payload: parsed }
          : { ok: false, status, error: failure };
      }
    }
    return { ok: true, status, value: parsed };
  }
}
