/**
 * HTTP client for the yt-dlp media queue in the InfinityOS backend.
 *
 * The backend owns the `yt-dlp` subprocess and exposes /api/ytdlp/* on
 * 127.0.0.1:8787.  This client only speaks that API, the same way the Torrent
 * client speaks /api/torrent/*.
 */
import { NOTES_BASE_URL, NOTES_START_COMMAND, NOTES_TOKEN_SCRIPT } from "./notes-client";

export type YtDlpMode = "best" | "1080" | "720" | "audio";

export type YtDlpJob = {
  id: string;
  url: string;
  mode: YtDlpMode;
  playlist: boolean;
  title: string;
  status: string;
  progress: number;
  speed: number;
  eta: number;
  downloaded: number;
  total: number;
  path: string;
  folder: string;
  error: string;
  created: number;
  updated: number;
};

export type YtDlpStatus = {
  available: boolean;
  version: string;
  settings: { folder: string };
  modes: { id: YtDlpMode; label: string }[];
  jobs: YtDlpJob[];
};

export type YtDlpResult<T> =
  | { ok: true; value: T; status: number }
  | {
      ok: false;
      status: number;
      error: string;
      offline?: boolean;
      unauthorized?: boolean;
    };

type Options = {
  run: (argv: string[]) => Promise<string>;
  baseUrl?: string;
};

const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => window.setTimeout(resolve, ms));

const shq = (value: string): string => `'${value.replace(/'/g, "'\\''")}'`;

const base64Utf8 = (value: string): string => {
  const bytes = new TextEncoder().encode(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const num = (value: unknown): number => {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const text = (value: unknown): string => (typeof value === "string" ? value : "");

const normalizeJob = (value: unknown): YtDlpJob | undefined => {
  if (!isRecord(value)) return undefined;
  const id = text(value.id).trim();
  if (id === "") return undefined;
  const modeRaw = text(value.mode);
  const mode: YtDlpMode =
    modeRaw === "1080" || modeRaw === "720" || modeRaw === "audio" ? modeRaw : "best";
  return {
    id,
    url: text(value.url),
    mode,
    playlist: value.playlist === true,
    title: text(value.title),
    status: text(value.status),
    progress: Math.max(0, Math.min(1, num(value.progress))),
    speed: num(value.speed),
    eta: num(value.eta),
    downloaded: num(value.downloaded),
    total: num(value.total),
    path: text(value.path),
    folder: text(value.folder),
    error: text(value.error),
    created: num(value.created),
    updated: num(value.updated),
  };
};

export class YtDlpClient {
  private readonly options: Options;
  private readonly baseUrl: string;
  private token = "";
  private ready = false;
  private ensuring: Promise<YtDlpResult<undefined>> | null = null;

  constructor(options: Options) {
    this.options = options;
    this.baseUrl = (options.baseUrl ?? NOTES_BASE_URL).replace(/\/+$/, "");
  }

  async ensure(waitMs = 8000): Promise<YtDlpResult<undefined>> {
    if (this.ready && this.token !== "") {
      return { ok: true, value: undefined, status: 200 };
    }
    if (this.ensuring !== null) return this.ensuring;
    this.ensuring = this.doEnsure(waitMs).finally(() => {
      this.ensuring = null;
    });
    return this.ensuring;
  }

  private async doEnsure(waitMs: number): Promise<YtDlpResult<undefined>> {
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
        error: "InfinityOS shell API is not reachable at 127.0.0.1:8787.",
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
    return (
      output
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find((line) => line !== "") ?? ""
    );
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

  async status(): Promise<YtDlpResult<YtDlpStatus>> {
    const result = await this.request("GET", "/api/ytdlp/status");
    if (!result.ok) return result;
    const payload = isRecord(result.value) ? result.value : {};
    const modes: { id: YtDlpMode; label: string }[] = [];
    if (Array.isArray(payload.modes)) {
      for (const mode of payload.modes.filter(isRecord)) {
        const id = text(mode.id);
        if (id === "best" || id === "1080" || id === "720" || id === "audio") {
          modes.push({ id, label: text(mode.label) || id });
        }
      }
    }
    const settings = isRecord(payload.settings) ? payload.settings : {};
    const jobs = Array.isArray(payload.jobs)
      ? payload.jobs.map(normalizeJob).filter((job): job is YtDlpJob => job !== undefined)
      : [];
    return {
      ok: true,
      status: result.status,
      value: {
        available: payload.available === true,
        version: text(payload.version),
        settings: { folder: text(settings.folder) },
        modes: modes.length > 0
          ? modes
          : [
              { id: "best", label: "Лучшее качество" },
              { id: "1080", label: "1080p" },
              { id: "720", label: "720p" },
              { id: "audio", label: "Только звук (MP3)" },
            ],
        jobs,
      },
    };
  }

  async start(payload: {
    url: string;
    mode: YtDlpMode;
    playlist: boolean;
    folder: string;
  }): Promise<YtDlpResult<YtDlpJob>> {
    const result = await this.request("POST", "/api/ytdlp/start", payload);
    if (!result.ok) return result;
    const value = isRecord(result.value) ? result.value : {};
    const job = normalizeJob(value.job);
    if (job === undefined) {
      return { ok: false, status: result.status, error: text(value.error) || "Не удалось запустить загрузку." };
    }
    return { ok: true, status: result.status, value: job };
  }

  async cancel(id: string): Promise<YtDlpResult<unknown>> {
    return this.request("POST", "/api/ytdlp/cancel", { id });
  }

  async open(id: string): Promise<YtDlpResult<unknown>> {
    return this.request("POST", "/api/ytdlp/open", { id });
  }

  async saveSettings(folder: string): Promise<YtDlpResult<YtDlpStatus>> {
    const result = await this.request("POST", "/api/ytdlp/settings/save", { folder });
    if (!result.ok) return result;
    return this.status();
  }

  private async request(
    method: "GET" | "POST",
    path: string,
    body?: unknown,
  ): Promise<YtDlpResult<unknown>> {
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
      "20",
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
    const marker = output.lastIndexOf("\n");
    const bodyText = marker >= 0 ? output.slice(0, marker) : "";
    const codeText = marker >= 0 ? output.slice(marker + 1).trim() : output.trim();
    const status = /^\d{3}$/.test(codeText) ? Number(codeText) : 0;
    if (status === 0) {
      return {
        ok: false,
        status: 0,
        offline: true,
        error: "InfinityOS shell API is not reachable at 127.0.0.1:8787.",
      };
    }
    let parsed: unknown = undefined;
    try {
      parsed = bodyText === "" ? undefined : JSON.parse(bodyText);
    } catch {
      parsed = undefined;
    }
    if (status < 200 || status >= 300) {
      const error =
        isRecord(parsed) && typeof parsed.error === "string"
          ? parsed.error
          : `HTTP ${status}`;
      return { ok: false, status, error };
    }
    return { ok: true, status, value: parsed };
  }
}
