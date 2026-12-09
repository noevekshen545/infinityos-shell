/**
 * HTTP client for the torrent API in the InfinityOS compatibility host.
 *
 * The backend is the existing `shell/torrent.py`: it talks to aria2 over its
 * JSON-RPC socket and exposes /api/torrent/* on 127.0.0.1:8787. This client
 * only speaks that HTTP API, so the media module keeps working unchanged.
 */
import { NOTES_BASE_URL, NOTES_START_COMMAND, NOTES_TOKEN_SCRIPT } from "./notes-client";

export type TorrentFile = {
  index: number;
  name: string;
  path: string;
  length: number;
  completedLength: number;
  progress: number;
  selected: boolean;
  media: string;
};

export type TorrentItem = {
  infoHash: string;
  gid?: string;
  name: string;
  status: string;
  progress: number;
  downloadSpeed: number;
  uploadSpeed: number;
  downloaded: number;
  uploaded: number;
  ratio: number;
  totalLength: number;
  numPeers: number;
  numSeeders: number;
  connections: number;
  seeder: boolean;
  timeRemaining: number;
  pieceLength: number;
  numPieces: number;
  verifiedLength: number;
  dir: string;
  complete: boolean;
  paused: boolean;
  error: string;
  type: string;
  created: boolean;
  createdAt: number;
  torrentPath: string;
  magnetUri: string;
  announceList: string[][];
  comment: string;
  creationDate: number;
  files: TorrentFile[];
};

export type TorrentPeer = {
  ip: string;
  port: number;
  downloadSpeed: number;
  uploadSpeed: number;
  seeder: boolean;
  amChoking: boolean;
  peerChoking: boolean;
};

export type TorrentServer = {
  index: number;
  uri: string;
  currentUri: string;
  downloadSpeed: number;
};

export type TorrentDetails = {
  torrent: TorrentItem;
  peers: TorrentPeer[];
  servers: TorrentServer[];
  trackers: string[][];
};

export type TorrentCreateStatus = {
  taskId: string;
  percent: number;
  done: boolean;
  name: string;
  displayName: string;
  infoHash: string;
  magnetUri: string;
  path: string;
  seeded: boolean;
  seedError: string;
  seedDir: string;
  error: string;
};

export type TorrentSettings = {
  download_dir: string;
  auto_sort: boolean;
  max_down_kbs: number;
  max_up_kbs: number;
  seed_ratio: number;
  remove_data: boolean;
};

export type TorrentResult<T> =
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

const num = (value: unknown): number => {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const text = (value: unknown): string => (typeof value === "string" ? value : "");

const parseJson = (value: string): unknown => {
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return undefined;
  }
};

/**
 * Torrent endpoints report failures as HTTP 200 with `{error}` or
 * `{ok:false}`.  `ok:true` may still contain a harmless `error` field, and
 * list/settings payloads omit `ok` entirely, so only a false envelope or a
 * non-empty error without `ok:true` is a failure.
 */
const failureMessage = (value: Record<string, unknown>, fallback: string): string | undefined => {
  if (value.ok === true) return undefined;
  const detail = typeof value.error === "string" ? value.error.trim() : "";
  if (value.ok === false) return detail === "" ? fallback : detail;
  return detail === "" ? undefined : detail;
};

const normalizeItem = (value: unknown): TorrentItem | undefined => {
  if (!isRecord(value)) return undefined;
  const infoHash = text(value.infoHash).trim();
  if (infoHash === "") return undefined;
  const files: TorrentFile[] = Array.isArray(value.files)
    ? value.files
        .filter(isRecord)
        .map((file) => ({
          index: num(file.index),
          name: text(file.name),
          path: text(file.path),
          length: num(file.length),
          completedLength: num(file.completedLength),
          progress: num(file.progress),
          selected: file.selected !== false,
          media: text(file.media),
        }))
    : [];
  const announceList: string[][] = Array.isArray(value.announceList)
    ? value.announceList
        .map((tier) =>
          Array.isArray(tier)
            ? tier.map(text).filter((url) => url !== "")
            : [text(tier)].filter((url) => url !== ""),
        )
        .filter((tier) => tier.length > 0)
    : [];
  return {
    infoHash,
    gid: text(value.gid),
    name: text(value.name) || infoHash.slice(0, 12),
    status: text(value.status),
    progress: Math.max(0, Math.min(1, num(value.progress))),
    downloadSpeed: num(value.downloadSpeed),
    uploadSpeed: num(value.uploadSpeed),
    downloaded: num(value.downloaded),
    uploaded: num(value.uploaded),
    ratio: num(value.ratio),
    totalLength: num(value.totalLength),
    numPeers: num(value.numPeers),
    numSeeders: num(value.numSeeders),
    connections: num(value.connections),
    seeder: value.seeder === true,
    timeRemaining: num(value.timeRemaining),
    pieceLength: num(value.pieceLength),
    numPieces: num(value.numPieces),
    verifiedLength: num(value.verifiedLength),
    dir: text(value.dir),
    complete: value.complete === true,
    paused: value.paused === true,
    error: text(value.error),
    type: text(value.type) || "other",
    created: value.created === true,
    createdAt: num(value.createdAt),
    torrentPath: text(value.torrentPath),
    magnetUri: text(value.magnetUri),
    announceList,
    comment: text(value.comment),
    creationDate: num(value.creationDate),
    files,
  };
};

export class TorrentClient {
  private readonly options: Options;
  private readonly baseUrl: string;
  private token = "";
  private ready = false;
  private ensuring: Promise<TorrentResult<undefined>> | null = null;

  constructor(options: Options) {
    this.options = options;
    this.baseUrl = (options.baseUrl ?? NOTES_BASE_URL).replace(/\/+$/, "");
  }

  async ensure(waitMs = 8000): Promise<TorrentResult<undefined>> {
    if (this.ready && this.token !== "") {
      return { ok: true, value: undefined, status: 200 };
    }
    if (this.ensuring !== null) return this.ensuring;
    this.ensuring = this.doEnsure(waitMs).finally(() => {
      this.ensuring = null;
    });
    return this.ensuring;
  }

  private async doEnsure(waitMs: number): Promise<TorrentResult<undefined>> {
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
        error: "Torrent service is not reachable at 127.0.0.1:8787.",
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

  async list(): Promise<TorrentResult<TorrentItem[]>> {
    const result = await this.request("GET", "/api/torrent/list");
    if (!result.ok) return result;
    const payload = isRecord(result.value) ? result.value : {};
    if (payload.ok !== true && typeof payload.error === "string" && payload.error !== "") {
      return { ok: false, status: result.status, error: payload.error };
    }
    const items = Array.isArray(payload.torrents)
      ? payload.torrents
          .map(normalizeItem)
          .filter((item): item is TorrentItem => item !== undefined)
      : [];
    return { ok: true, value: items, status: result.status };
  }

  async add(payload: { magnet?: string; url?: string; file_base64?: string; name?: string }): Promise<TorrentResult<unknown>> {
    return this.request("POST", "/api/torrent/add", payload);
  }

  async pause(infoHash: string): Promise<TorrentResult<unknown>> {
    return this.request("POST", "/api/torrent/pause", { infoHash });
  }

  async resume(infoHash: string): Promise<TorrentResult<unknown>> {
    return this.request("POST", "/api/torrent/resume", { infoHash });
  }

  async remove(infoHash: string, deleteFiles = false): Promise<TorrentResult<unknown>> {
    return this.request("POST", "/api/torrent/remove", { infoHash, delete_files: deleteFiles });
  }

  async settings(): Promise<TorrentResult<TorrentSettings>> {
    const result = await this.request("GET", "/api/torrent/settings");
    if (!result.ok) return result;
    const value = isRecord(result.value) ? result.value : {};
    return {
      ok: true,
      status: result.status,
      value: {
        download_dir: text(value.download_dir),
        auto_sort: value.auto_sort === true,
        max_down_kbs: num(value.max_down_kbs),
        max_up_kbs: num(value.max_up_kbs),
        seed_ratio: num(value.seed_ratio),
        remove_data: value.remove_data === true,
      },
    };
  }

  async saveSettings(payload: Partial<TorrentSettings>): Promise<TorrentResult<unknown>> {
    return this.request("POST", "/api/torrent/settings/save", payload);
  }

  async details(infoHash: string): Promise<TorrentResult<TorrentDetails>> {
    const result = await this.request("GET", `/api/torrent/details?hash=${encodeURIComponent(infoHash)}`);
    if (!result.ok) return result;
    const payload = isRecord(result.value) ? result.value : {};
    const error = text(payload.error);
    if (payload.ok !== true && error !== "") return { ok: false, status: result.status, error };
    const torrent = normalizeItem(payload.torrent);
    if (torrent === undefined) {
      return { ok: false, status: result.status, error: "Torrent details are unavailable." };
    }
    const peers: TorrentPeer[] = Array.isArray(payload.peers)
      ? payload.peers.filter(isRecord).map((peer) => ({
          ip: text(peer.ip),
          port: num(peer.port),
          downloadSpeed: num(peer.downloadSpeed),
          uploadSpeed: num(peer.uploadSpeed),
          seeder: peer.seeder === true,
          amChoking: peer.amChoking === true,
          peerChoking: peer.peerChoking === true,
        }))
      : [];
    const servers: TorrentServer[] = [];
    if (Array.isArray(payload.servers)) {
      for (const file of payload.servers.filter(isRecord)) {
        const index = num(file.index);
        if (!Array.isArray(file.servers)) continue;
        for (const server of file.servers.filter(isRecord)) {
          servers.push({
            index,
            uri: text(server.uri),
            currentUri: text(server.currentUri),
            downloadSpeed: num(server.downloadSpeed),
          });
        }
      }
    }
    const trackers: string[][] = Array.isArray(payload.trackers)
      ? payload.trackers
          .map((tier) =>
            Array.isArray(tier)
              ? tier.map(text).filter((url) => url !== "")
              : [text(tier)].filter((url) => url !== ""),
          )
          .filter((tier) => tier.length > 0)
      : [];
    return { ok: true, status: result.status, value: { torrent, peers, servers, trackers } };
  }

  async create(payload: {
    files: string[];
    name?: string;
    tracker?: string;
    seed?: boolean;
  }): Promise<TorrentResult<{ taskId: string }>> {
    const result = await this.request("POST", "/api/torrent/create", payload);
    if (!result.ok) return result;
    const value = isRecord(result.value) ? result.value : {};
    const taskId = text(value.taskId);
    if (taskId === "") {
      return {
        ok: false,
        status: result.status,
        error: text(value.error) || "Could not start torrent creation.",
      };
    }
    return { ok: true, status: result.status, value: { taskId } };
  }

  async createStatus(taskId: string): Promise<TorrentResult<TorrentCreateStatus>> {
    const result = await this.request(
      "GET",
      `/api/torrent/create/status?taskId=${encodeURIComponent(taskId)}`,
    );
    if (!result.ok) return result;
    const value = isRecord(result.value) ? result.value : {};
    const error = text(value.error);
    if (value.ok !== true && error !== "") return { ok: false, status: result.status, error };
    return {
      ok: true,
      status: result.status,
      value: {
        taskId: text(value.taskId) || taskId,
        percent: num(value.percent),
        done: value.done === true,
        name: text(value.name),
        displayName: text(value.displayName),
        infoHash: text(value.infoHash),
        magnetUri: text(value.magnetUri),
        path: text(value.path),
        seeded: value.seeded === true,
        seedError: text(value.seedError),
        seedDir: text(value.seedDir),
        error: "",
      },
    };
  }

  async seedCreated(infoHash: string): Promise<TorrentResult<unknown>> {
    return this.request("POST", "/api/torrent/seed", { infoHash });
  }

  /**
   * HTTP stream URL for a media file; the caller passes the token header.
   * `index` is the zero-based position in aria2's file list (`shell/torrent.py`
   * indexes `tellStatus.files` directly), while `TorrentFile.index` is aria2's
   * one-based index.
   */
  async stream(
    infoHash: string,
    index: number,
  ): Promise<TorrentResult<{ url: string; token: string }>> {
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
    const url = `${this.baseUrl}/api/torrent/stream?hash=${encodeURIComponent(infoHash)}&file=${encodeURIComponent(String(index))}`;
    return { ok: true, status: 200, value: { url, token: this.token } };
  }

  private async request(
    method: "GET" | "POST",
    path: string,
    body?: unknown,
  ): Promise<TorrentResult<unknown>> {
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

    const match = /\n(\d{3})\s*$/.exec(output);
    const status = match === null ? 0 : Number(match[1]);
    const raw = match === null ? output : output.slice(0, match.index);
    if (status === 0) {
      this.ready = false;
      return { ok: false, status: 0, offline: true, error: "Torrent service is not reachable." };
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
      const detail = isRecord(parsed) && typeof parsed.error === "string"
        ? parsed.error.trim()
        : "";
      return {
        ok: false,
        status,
        error: detail === "" ? `Torrent API HTTP ${status}` : detail,
      };
    }
    if (parsed === undefined) {
      return { ok: false, status, error: "Torrent API returned invalid JSON." };
    }
    if (isRecord(parsed)) {
      const failure = failureMessage(parsed, "Torrent API request failed.");
      if (failure !== undefined) return { ok: false, status, error: failure };
    }
    return { ok: true, status, value: parsed };
  }
}
