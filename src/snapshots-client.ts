/**
 * HTTP client for the InfinityOS snapshot backend.
 *
 * The backend is `iso/airootfs/usr/lib/infinityos/shell/snapshots.py` and its
 * `/api/snapshots/*` routes. It can use Timeshift when installed, or the
 * built-in local configuration archive backend.
 */
import { NOTES_BASE_URL, NOTES_START_COMMAND, NOTES_TOKEN_SCRIPT } from "./notes-client";

export type SnapshotResult<T> =
  | { ok: true; value: T; status: number }
  | { ok: false; status: number; error: string; offline?: boolean; unauthorized?: boolean };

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

export class SnapshotsClient {
  private readonly options: Options;
  private readonly baseUrl: string;
  private token = "";
  private ready = false;
  private ensuring: Promise<SnapshotResult<undefined>> | null = null;

  constructor(options: Options) {
    this.options = options;
    this.baseUrl = (options.baseUrl ?? NOTES_BASE_URL).replace(/\/+$/, "");
  }

  async ensure(waitMs = 8000): Promise<SnapshotResult<undefined>> {
    if (this.ready && this.token !== "") {
      return { ok: true, value: undefined, status: 200 };
    }
    if (this.ensuring !== null) return this.ensuring;
    this.ensuring = this.doEnsure(waitMs).finally(() => {
      this.ensuring = null;
    });
    return this.ensuring;
  }

  private async doEnsure(waitMs: number): Promise<SnapshotResult<undefined>> {
    let up = await this.probe();
    if (!up) {
      try {
        await this.options.run(["sh", "-c", NOTES_START_COMMAND]);
      } catch {
        // The wait loop below is the source of truth.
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
        error: "The InfinityOS shell service is not reachable at 127.0.0.1:8787.",
      };
    }
    let token = await this.readToken();
    for (let attempt = 0; token === "" && attempt < 6; attempt += 1) {
      await delay(180);
      token = await this.readToken();
    }
    if (token === "") {
      return {
        ok: false,
        status: 401,
        unauthorized: true,
        error: "The InfinityOS access token is not available.",
      };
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

  status(): Promise<SnapshotResult<unknown>> {
    return this.request("GET", "/api/snapshots/status", undefined, 30);
  }

  devices(): Promise<SnapshotResult<unknown>> {
    return this.request("GET", "/api/snapshots/devices", undefined, 30);
  }

  list(): Promise<SnapshotResult<unknown>> {
    return this.request("GET", "/api/snapshots", undefined, 90);
  }

  log(limit = 120): Promise<SnapshotResult<unknown>> {
    return this.request("GET", `/api/snapshots/log?limit=${limit}`, undefined, 30);
  }

  job(): Promise<SnapshotResult<unknown>> {
    return this.request("GET", "/api/snapshots/job", undefined, 15);
  }

  create(comment: string, backend = "", tag = "O"): Promise<SnapshotResult<unknown>> {
    return this.request("POST", "/api/snapshots/create", {
      comment,
      ...(backend === "" ? {} : { backend }),
      tag,
      async: true,
    }, 30);
  }

  configure(payload: Record<string, unknown>): Promise<SnapshotResult<unknown>> {
    return this.request("POST", "/api/snapshots/configure", payload, 120);
  }

  check(id: string): Promise<SnapshotResult<unknown>> {
    return this.request("POST", "/api/snapshots/check", { id }, 120);
  }

  restore(id: string, dryRun = false): Promise<SnapshotResult<unknown>> {
    return this.request("POST", "/api/snapshots/restore", {
      id,
      dry_run: dryRun,
      async: !dryRun,
    }, dryRun ? 120 : 30);
  }

  delete(id: string): Promise<SnapshotResult<unknown>> {
    return this.request("POST", "/api/snapshots/delete", { id }, 300);
  }

  async request(
    method: "GET" | "POST",
    path: string,
    body?: unknown,
    timeout = 60,
  ): Promise<SnapshotResult<unknown>> {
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
      String(timeout),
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
      return { ok: false, status: 0, offline: true, error: "Snapshot service is not reachable." };
    }
    if (status === 401 || status === 403) {
      this.ready = false;
      this.token = "";
      return {
        ok: false,
        status,
        unauthorized: true,
        error: "The InfinityOS service rejected the access token.",
      };
    }
    const parsed = parseJson(raw.trim());
    if (status >= 400) {
      return {
        ok: false,
        status,
        error:
          isRecord(parsed) && typeof parsed.error === "string"
            ? parsed.error
            : `Snapshot API HTTP ${status}`,
      };
    }
    if (parsed === undefined) {
      return { ok: false, status, error: "Snapshot API returned invalid JSON." };
    }
    if (isRecord(parsed) && parsed.ok === false) {
      return {
        ok: false,
        status,
        error: typeof parsed.error === "string" ? parsed.error : "Snapshot operation failed.",
      };
    }
    return { ok: true, status, value: parsed };
  }
}
