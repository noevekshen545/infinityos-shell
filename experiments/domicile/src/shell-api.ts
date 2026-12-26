/**
 * Token-authenticated client for the InfinityOS shell API on 127.0.0.1:8787.
 *
 * The shell is a local HTTP service. Every request carries the API token from
 * the runtime directory plus the local Origin header, and mutating requests
 * are rate-limited by the server. `run(argv)` is injected by the shell so this
 * module stays testable and never spawns processes on its own.
 *
 * All values that end up inside a `sh -c` command line are single-quoted with
 * `shq`; JSON bodies travel through stdin as base64 so no payload is ever
 * interpolated into the command line.
 */

export const SHELL_API_BASE_URL = "http://127.0.0.1:8787";

export type ShellApiResult<T = unknown> = {
  ok: boolean;
  status: number;
  value: T | null;
  error: string;
  unauthorized?: boolean;
  offline?: boolean;
};

export type ShellApiDownload = {
  ok: boolean;
  status: number;
  path: string;
  contentType: string;
  bytes: number;
  error: string;
  unauthorized?: boolean;
  offline?: boolean;
};

export type ShellApiFile = {
  /** Multipart field name, `file` by default. */
  field?: string;
  /** Path in the shell's filesystem. */
  path: string;
  filename?: string;
  contentType?: string;
};

export type ShellApiOptions = {
  run: (argv: string[]) => Promise<string>;
  baseUrl?: string;
  /** Default curl timeout in seconds. */
  timeoutSeconds?: number;
};

const DEFAULT_TIMEOUT = 30;

const shq = (value: string): string => `'${value.replace(/'/g, "'\\''")}'`;

const base64Utf8 = (value: string): string => {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const text = (value: unknown): string => (typeof value === "string" ? value : "");

/**
 * Same lookup order as NotesClient, with the home-directory token added:
 *   $XDG_RUNTIME_DIR/infinityos/api.token
 *   /run/user/<uid>/infinityos/api.token
 *   ~/.local/share/infinityos/api.token
 *
 * The script is constant; no user input is interpolated. Every path is quoted
 * and only readable files are considered.
 */
const TOKEN_SCRIPT = `
token=''
if [ -n "\${XDG_RUNTIME_DIR:-}" ] && [ -r "\$XDG_RUNTIME_DIR/infinityos/api.token" ]; then
  token=\$(cat "\$XDG_RUNTIME_DIR/infinityos/api.token" 2>/dev/null)
fi
if [ -z "\$token" ]; then
  uid=\$(id -u 2>/dev/null || printf 0)
  if [ -r "/run/user/\$uid/infinityos/api.token" ]; then
    token=\$(cat "/run/user/\$uid/infinityos/api.token" 2>/dev/null)
  fi
fi
if [ -z "\$token" ] && [ -n "\${HOME:-}" ] && [ -r "\$HOME/.local/share/infinityos/api.token" ]; then
  token=\$(cat "\$HOME/.local/share/infinityos/api.token" 2>/dev/null)
fi
printf '%s' "\$token"
`;

/**
 * Start the backend supervisor when the API is down.  The supervisor itself
 * restarts a crashed server; this command is the lazy first-run path used by
 * every app that talks to the API.  It is constant and never interpolates
 * user input.
 */
const BACKEND_START_COMMAND =
  "if [ -x /usr/local/bin/infinityos-backend-start ]; then " +
  "exec /usr/local/bin/infinityos-backend-start; fi; " +
  "if [ -f \"$HOME/.config/infinityos/server.autostart\" ]; then " +
  "if [ -r /usr/local/bin/infinityos-shell-server-supervisor ]; then " +
  "nohup sh /usr/local/bin/infinityos-shell-server-supervisor >/tmp/infinityos-shell-server.log 2>&1 & " +
  "elif [ -x /usr/local/bin/infinityos-shell-server ]; then " +
  "nohup /usr/local/bin/infinityos-shell-server >/tmp/infinityos-shell-server.log 2>&1 & " +
  "else cd /usr/lib/infinityos 2>/dev/null && " +
  "nohup /usr/bin/python3 -m shell.server >/tmp/infinityos-shell-server.log 2>&1 & fi; " +
  "sleep 1.5; fi";

/**
 * Token lookups are shared by every ShellApi instance in the page.  The shell
 * creates several clients (appearance, media, widgets, app catalog, ...) and
 * spawning one token-reading shell per client was a large part of the idle
 * `processes.run` traffic.  Empty lookups are negatively cached briefly so an
 * unavailable backend does not trigger a shell process for every request.
 */
type SharedTokenState = { token: string; failedAt: number };
const TOKEN_FAILURE_BACKOFF_MS = 3000;
const sharedTokens = new Map<string, SharedTokenState>();
const sharedTokenPromises = new Map<string, Promise<string>>();

const errorFromPayload = (raw: string): string => {
  const trimmed = raw.trim();
  if (trimmed === "") return "";
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (!isRecord(parsed)) return trimmed.slice(0, 400);
    if (isRecord(parsed.error)) return text(parsed.error.message).slice(0, 400);
    return (text(parsed.error) || text(parsed.message) || trimmed).slice(0, 400);
  } catch {
    return trimmed.slice(0, 400);
  }
};

const parseTrailingStatus = (output: string): { status: number; raw: string } => {
  const match = /\n(\d{3})\s*$/.exec(output);
  if (match === null) return { status: 0, raw: output };
  return {
    status: Number(match[1]),
    raw: output.slice(0, match.index),
  };
};

export class ShellApi {
  private readonly run: (argv: string[]) => Promise<string>;
  private readonly baseUrl: string;
  private readonly timeoutSeconds: number;
  private token = "";
  private tokenPromise: Promise<string> | null = null;

  constructor(options: ShellApiOptions) {
    this.run = options.run;
    this.baseUrl = (options.baseUrl ?? SHELL_API_BASE_URL).replace(/\/+$/, "");
    this.timeoutSeconds =
      options.timeoutSeconds !== undefined && Number.isFinite(options.timeoutSeconds)
        ? Math.max(1, Math.round(options.timeoutSeconds))
        : DEFAULT_TIMEOUT;
  }

  get base(): string {
    return this.baseUrl;
  }

  async get<T = unknown>(
    path: string,
    options: { timeoutSeconds?: number } = {},
  ): Promise<ShellApiResult<T>> {
    return this.request<T>("GET", path, undefined, options.timeoutSeconds);
  }

  async post<T = unknown>(
    path: string,
    body?: unknown,
    options: { timeoutSeconds?: number } = {},
  ): Promise<ShellApiResult<T>> {
    return this.request<T>("POST", path, body ?? {}, options.timeoutSeconds);
  }

  /**
   * Multipart POST through curl's `-F`. Used for speech uploads where the WAV
   * is already a file on disk; the file never enters a shell argument.
   */
  async postForm<T = unknown>(
    path: string,
    fields: Record<string, string> = {},
    file?: ShellApiFile,
    options: { timeoutSeconds?: number } = {},
  ): Promise<ShellApiResult<T>> {
    const token = await this.ensureToken();
    if (token === "") {
      return this.missingToken();
    }
    const timeout = this.timeout(options.timeoutSeconds);
    const parts: string[] = [
      "curl",
      "-sS",
      "--max-time",
      String(timeout),
      "-X",
      "POST",
      "-H",
      shq(`X-Infinity-Token: ${token}`),
      "-H",
      shq("Accept: application/json"),
      "-H",
      shq("Origin: http://127.0.0.1:8787"),
      "-H",
      shq("Expect:"),
    ];
    for (const [key, value] of Object.entries(fields)) {
      parts.push("-F", shq(`${key}=${value}`));
    }
    if (file !== undefined) {
      const field = file.field ?? "file";
      const filename = file.filename ?? file.path.split(/[\\/]/).pop() ?? "upload.bin";
      const contentType = file.contentType ?? "application/octet-stream";
      parts.push(
        "-F",
        shq(`${field}=@${file.path};filename=${filename};type=${contentType}`),
      );
    }
    parts.push("-w", shq("\\n%{http_code}"), shq(`${this.baseUrl}${path}`));
    let output = "";
    try {
      output = await this.run(["sh", "-c", `${parts.join(" ")} 2>/dev/null || true`]);
    } catch {
      output = "";
    }
    return this.interpret<T>(output);
  }

  /**
   * GET a binary endpoint into `outputPath` (used for /api/tts). The trailing
   * curl format reports status, content type and byte count in one call.
   */
  async download(
    path: string,
    outputPath: string,
    options: { timeoutSeconds?: number } = {},
  ): Promise<ShellApiDownload> {
    const token = await this.ensureToken();
    if (token === "") {
      return {
        ok: false,
        status: 401,
        path: outputPath,
        contentType: "",
        bytes: 0,
        error:
          "The InfinityOS API token is not available. Is the shell server running?",
        unauthorized: true,
      };
    }
    const timeout = this.timeout(options.timeoutSeconds);
    const command = [
      "curl",
      "-sS",
      "--max-time",
      String(timeout),
      "-H",
      shq(`X-Infinity-Token: ${token}`),
      "-H",
      shq("Origin: http://127.0.0.1:8787"),
      "-o",
      shq(outputPath),
      "-w",
      shq("\\n%{http_code}|%{content_type}|%{size_download}"),
      shq(`${this.baseUrl}${path}`),
    ].join(" ");
    let output = "";
    try {
      output = await this.run(["sh", "-c", `${command} 2>/dev/null || true`]);
    } catch {
      output = "";
    }
    const match = /\n(\d{3})\|([^\n]*)\|(\d+)\s*$/.exec(output);
    if (match === null) {
      return {
        ok: false,
        status: 0,
        path: outputPath,
        contentType: "",
        bytes: 0,
        error: "Shell API is not reachable at 127.0.0.1:8787.",
        offline: true,
      };
    }
    const status = Number(match[1]);
    const contentType = (match[2] ?? "").trim();
    const bytes = Number(match[3] ?? "0");
    if (status === 401 || status === 403) {
      this.resetToken();
      return {
        ok: false,
        status,
        path: outputPath,
        contentType,
        bytes,
        error: "Shell API rejected the access token.",
        unauthorized: true,
      };
    }
    if (status >= 400 || bytes === 0) {
      let snippet = "";
      try {
        snippet = (await this.run(["sh", "-c", `head -c 600 ${shq(outputPath)} 2>/dev/null || true`])).trim();
      } catch {
        snippet = "";
      }
      void this.run(["sh", "-c", `rm -f ${shq(outputPath)}`]).catch(() => undefined);
      return {
        ok: false,
        status,
        path: outputPath,
        contentType,
        bytes,
        error:
          errorFromPayload(snippet) ||
          `Request failed (HTTP ${status})${bytes === 0 ? " with an empty body" : ""}.`,
      };
    }
    return { ok: true, status, path: outputPath, contentType, bytes, error: "" };
  }

  /** Drop the cached token; the next request re-reads it from disk. */
  resetToken(): void {
    this.token = "";
    this.tokenPromise = null;
    sharedTokens.delete(this.baseUrl);
    sharedTokenPromises.delete(this.baseUrl);
  }

  /**
   * Start the local backend before opening a server-hosted app.  The helper
   * waits for the new runtime token and health endpoint, so a stale token in
   * the user's home directory cannot short-circuit the warm-up.
   */
  async warmBackend(): Promise<void> {
    await this.startBackend();
    this.resetToken();
    const token = await this.ensureToken();
    if (token === "") {
      await new Promise((resolve) => setTimeout(resolve, 300));
      this.resetToken();
      await this.ensureToken();
    }
  }

  /**
   * Start the backend explicitly.  Background requests never call this:
   * the session no longer starts Python from login, and polling must not turn
   * every tick into a shell process.
   */
  private async startBackend(): Promise<void> {
    try {
      await this.run(["sh", "-c", BACKEND_START_COMMAND]);
    } catch {
      // The caller re-reads the token after the wait.
    }
  }

  private request<T>(
    method: "GET" | "POST",
    path: string,
    body: unknown,
    timeoutSeconds: number | undefined,
    retry = true,
  ): Promise<ShellApiResult<T>> {
    return this.performRequest<T>(method, path, body, timeoutSeconds, retry);
  }

  private async performRequest<T>(
    method: "GET" | "POST",
    path: string,
    body: unknown,
    timeoutSeconds: number | undefined,
    retry: boolean,
  ): Promise<ShellApiResult<T>> {
    const token = await this.ensureToken();
    if (token === "") {
      return this.missingToken();
    }
    const timeout = this.timeout(timeoutSeconds);
    const encoded = method === "POST" ? base64Utf8(JSON.stringify(body ?? {})) : "";
    const headers = [
      "-H",
      shq(`X-Infinity-Token: ${token}`),
      "-H",
      shq("Accept: application/json"),
      "-H",
      shq("Origin: http://127.0.0.1:8787"),
    ];
    if (method === "POST") {
      headers.push("-H", shq("Content-Type: application/json"), "--data-binary", "@-");
    }
    const curl = [
      "curl",
      "-sS",
      "--max-time",
      String(timeout),
      "-X",
      method,
      ...headers,
      "-w",
      shq("\\n%{http_code}"),
      shq(`${this.baseUrl}${path}`),
    ].join(" ");
    const command =
      encoded === ""
        ? `${curl} 2>/dev/null || true`
        : `printf %s ${shq(encoded)} | base64 -d | ${curl} 2>/dev/null || true`;
    let output = "";
    try {
      output = await this.run(["sh", "-c", command]);
    } catch {
      output = "";
    }
    const result = this.interpret<T>(output);
    if (retry && result.unauthorized === true) {
      return this.performRequest<T>(method, path, body, timeoutSeconds, false);
    }
    return result;
  }

  private interpret<T>(output: string): ShellApiResult<T> {
    const { status, raw } = parseTrailingStatus(output);
    if (status === 0) {
      return {
        ok: false,
        status: 0,
        value: null,
        error: "Shell API is not reachable at 127.0.0.1:8787.",
        offline: true,
      };
    }
    if (status === 401 || status === 403) {
      this.resetToken();
      return {
        ok: false,
        status,
        value: null,
        error: "Shell API rejected the access token.",
        unauthorized: true,
      };
    }
    if (status >= 400) {
      return {
        ok: false,
        status,
        value: null,
        error: errorFromPayload(raw) || `Request failed (HTTP ${status}).`,
      };
    }
    const trimmed = raw.trim();
    if (trimmed === "") {
      return { ok: true, status, value: null, error: "" };
    }
    try {
      const parsed = JSON.parse(trimmed) as T;
      if (
        parsed !== null &&
        typeof parsed === "object" &&
        (parsed as { ok?: unknown }).ok === false
      ) {
        return {
          ok: false,
          status,
          value: parsed,
          error: errorFromPayload(trimmed) || `Request failed (HTTP ${status}).`,
        };
      }
      return { ok: true, status, value: parsed, error: "" };
    } catch {
      return { ok: true, status, value: trimmed as T, error: "" };
    }
  }

  private missingToken(): ShellApiResult<never> {
    return {
      ok: false,
      status: 401,
      value: null,
      error:
        "The InfinityOS API token is not available. Is the shell server running?",
      unauthorized: true,
    };
  }

  private async ensureToken(): Promise<string> {
    if (this.token !== "") return this.token;
    if (this.tokenPromise !== null) return this.tokenPromise;
    const shared = sharedTokens.get(this.baseUrl);
    if (shared !== undefined) {
      if (shared.token !== "") {
        this.token = shared.token;
        return shared.token;
      }
      if (Date.now() - shared.failedAt < TOKEN_FAILURE_BACKOFF_MS) return "";
    }
    const pending = sharedTokenPromises.get(this.baseUrl);
    if (pending !== undefined) {
      this.tokenPromise = pending;
      try {
        const token = await pending;
        if (token !== "") this.token = token;
        return token;
      } finally {
        if (this.tokenPromise === pending) this.tokenPromise = null;
      }
    }
    const raw = this.readToken();
    let promise: Promise<string>;
    promise = raw
      .then((token) => {
        if (token !== "") sharedTokens.set(this.baseUrl, { token, failedAt: 0 });
        else sharedTokens.set(this.baseUrl, { token: "", failedAt: Date.now() });
        return token;
      })
      .catch(() => {
        sharedTokens.set(this.baseUrl, { token: "", failedAt: Date.now() });
        return "";
      })
      .finally(() => {
        if (sharedTokenPromises.get(this.baseUrl) === promise) {
          sharedTokenPromises.delete(this.baseUrl);
        }
      });
    sharedTokenPromises.set(this.baseUrl, promise);
    this.tokenPromise = promise;
    try {
      const token = await promise;
      if (token !== "") this.token = token;
      return token;
    } finally {
      if (this.tokenPromise === promise) this.tokenPromise = null;
    }
  }

  private async readToken(): Promise<string> {
    let output = "";
    try {
      output = await this.run(["sh", "-c", TOKEN_SCRIPT]);
    } catch {
      output = "";
    }
    return (
      output
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find((line) => line !== "") ?? ""
    );
  }

  private timeout(value: number | undefined): number {
    if (value === undefined || !Number.isFinite(value)) return this.timeoutSeconds;
    return Math.max(1, Math.round(value));
  }
}
