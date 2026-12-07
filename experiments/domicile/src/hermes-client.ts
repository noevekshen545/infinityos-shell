/**
 * Small HTTP client for the local Hermes gateway.
 *
 * The gateway listens on 127.0.0.1:8642 and authenticates with the
 * API_SERVER_KEY from the InfinityOS Hermes profile. Everything here is
 * best-effort: the desktop keeps working when Hermes is not installed.
 */

export type HermesSession = {
  id: string;
  title: string;
  messageCount?: number;
  createdAt?: string;
  updatedAt?: string;
  pinned: boolean;
  archived: boolean;
};

export type HermesRole = "user" | "assistant" | "system" | "tool";

export type HermesMessage = {
  id?: string;
  role: HermesRole;
  content: string;
  createdAt?: string;
};

/** One part of an OpenAI-style multimodal message. Hermes accepts both. */
export type HermesContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

export type HermesContent = string | readonly HermesContentPart[];

export type HermesResult<T> =
  | { ok: true; value: T; status: number }
  | {
      ok: false;
      error: string;
      status: number;
      unauthorized?: boolean;
      offline?: boolean;
    };

export const HERMES_BASE_URL = "http://127.0.0.1:8642";
export const LAST_SESSION_KEY = "infinityos.domicile.agent.lastSession";

const SESSION_EVENT = "infinityos:domicile-agent-session";
const START_COMMAND =
  'PYTHONPATH=/usr/lib/infinityos nohup /opt/infinityos/hermes-venv/bin/python -c ' +
  '\'import sys; sys.path.insert(0, "/usr/lib/infinityos"); from shell import agent; agent.start_hermes()\'' +
  ' >/tmp/infinity-hermes-gateway.log 2>&1 &';
const KEY_SCRIPT = `
profile="$HOME/.local/share/infinityos/hermes/profile"
mkdir -p "$profile"
if [ -f "$profile/.env" ]; then
  key=$(sed -n 's/^API_SERVER_KEY=//p' "$profile/.env" | head -n 1 | tr -d '\\r')
  key=$(printf '%s' "$key" | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//")
fi
if [ -z "$key" ]; then
  hex=$(openssl rand -hex 18 2>/dev/null || python3 -c 'import secrets;print(secrets.token_hex(18))' 2>/dev/null || od -An -N18 -tx1 /dev/urandom 2>/dev/null | tr -d ' \\n')
  key="inf-$hex"
  touch "$profile/.env"
  chmod 600 "$profile/.env"
  if [ -s "$profile/.env" ]; then printf '\\n' >> "$profile/.env"; fi
  printf 'API_SERVER_KEY=%s\\n' "$key" >> "$profile/.env"
fi
chmod 600 "$profile/.env" 2>/dev/null || true
printf '%s\\n' "$key"
`;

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

const text = (value: unknown): string => (typeof value === "string" ? value : "");

const timestamp = (value: unknown): string | undefined => {
  if (typeof value === "string" && value.trim() !== "") return value;
  if (typeof value === "number" && Number.isFinite(value)) {
    return new Date(value < 1e12 ? value * 1000 : value).toISOString();
  }
  return undefined;
};

const contentText = (value: unknown): string => {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) {
    return value
      .map((part) => {
        if (typeof part === "string") return part;
        if (isRecord(part)) return text(part.text) || text(part.content);
        return "";
      })
      .join("");
  }
  if (isRecord(value)) {
    return text(value.text) || text(value.content) || text(value.value);
  }
  return "";
};

const roleOf = (value: unknown): HermesRole => {
  if (value === "user" || value === "assistant" || value === "system" || value === "tool") {
    return value;
  }
  return "system";
};

const parseJson = (value: string): unknown => {
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return undefined;
  }
};

const arrayFrom = (value: unknown, keys: readonly string[]): unknown[] => {
  if (Array.isArray(value)) return value;
  if (!isRecord(value)) return [];
  for (const key of keys) {
    const candidate = value[key];
    if (Array.isArray(candidate)) return candidate;
    if (isRecord(candidate)) {
      for (const nested of keys) {
        const inner = candidate[nested];
        if (Array.isArray(inner)) return inner;
      }
    }
  }
  return [];
};

const normalizeSession = (value: unknown): HermesSession | undefined => {
  if (!isRecord(value)) return undefined;
  const id = String(value.id ?? value.session_id ?? "").trim();
  if (id === "") return undefined;
  const rawCount =
    value.message_count ?? value.messageCount ?? value.messages_count ?? value.messages;
  const messageCount =
    typeof rawCount === "number"
      ? rawCount
      : typeof rawCount === "string" && rawCount.trim() !== "" && Number.isFinite(Number(rawCount))
        ? Number(rawCount)
        : Array.isArray(rawCount)
          ? rawCount.length
          : undefined;
  return {
    id,
    title: text(value.title) || `Session ${id.slice(0, 8)}`,
    ...(messageCount === undefined ? {} : { messageCount }),
    ...(timestamp(value.created_at ?? value.createdAt ?? value.created) === undefined
      ? {}
      : {
          createdAt: timestamp(value.created_at ?? value.createdAt ?? value.created),
        }),
    ...(timestamp(value.updated_at ?? value.updatedAt ?? value.modified) === undefined
      ? {}
      : {
          updatedAt: timestamp(value.updated_at ?? value.updatedAt ?? value.modified),
        }),
    pinned: value.pinned === true || value.pinned === 1 || value.pinned === "1",
    archived: value.archived === true || value.archived === 1 || value.archived === "1",
  };
};

const normalizeMessage = (value: unknown): HermesMessage | undefined => {
  if (!isRecord(value)) return undefined;
  const content = contentText(value.content ?? value.text ?? value.message);
  if (content === "" && roleOf(value.role) === "system") return undefined;
  return {
    ...(value.id === undefined ? {} : { id: String(value.id) }),
    role: roleOf(value.role),
    content,
    ...(timestamp(value.created_at ?? value.createdAt ?? value.created) === undefined
      ? {}
      : { createdAt: timestamp(value.created_at ?? value.createdAt ?? value.created) }),
  };
};

/**
 * Read the last selected session. Both the main app and the mini palette use
 * this stable key so they follow each other.
 */
export const readLastSessionId = (): string => {
  try {
    return localStorage.getItem(LAST_SESSION_KEY) ?? "";
  } catch {
    return "";
  }
};

export const rememberLastSessionId = (id: string, source = "agent"): void => {
  if (id === "") return;
  try {
    localStorage.setItem(LAST_SESSION_KEY, id);
  } catch {
    // Storage may be disabled; the event still lets open windows follow.
  }
  try {
    window.dispatchEvent(
      new CustomEvent(SESSION_EVENT, { detail: { id, source } }),
    );
  } catch {
    // Old engines without CustomEvent are safe to ignore.
  }
};

export const forgetLastSessionId = (id: string, source = "agent"): void => {
  try {
    if ((localStorage.getItem(LAST_SESSION_KEY) ?? "") === id) {
      localStorage.removeItem(LAST_SESSION_KEY);
    }
  } catch {
    // Ignore disabled storage.
  }
  try {
    window.dispatchEvent(
      new CustomEvent(SESSION_EVENT, { detail: { id: "", source } }),
    );
  } catch {
    // Ignore.
  }
};

export const subscribeAgentSession = (
  listener: (id: string, source: string) => void,
): (() => void) => {
  const custom = (event: Event): void => {
    const detail = (event as CustomEvent<{ id?: string; source?: string }>).detail;
    if (detail === undefined) return;
    listener(text(detail.id), text(detail.source));
  };
  const storage = (event: StorageEvent): void => {
    if (event.key !== LAST_SESSION_KEY || event.newValue === null) return;
    listener(event.newValue, "storage");
  };
  window.addEventListener(SESSION_EVENT, custom);
  window.addEventListener("storage", storage);
  return () => {
    window.removeEventListener(SESSION_EVENT, custom);
    window.removeEventListener("storage", storage);
  };
};

type Options = {
  run: (argv: string[]) => Promise<string>;
  baseUrl?: string;
};

export class HermesClient {
  private readonly options: Options;
  private readonly baseUrl: string;
  private key = "";
  private ready = false;
  private ensuring: Promise<HermesResult<undefined>> | null = null;

  constructor(options: Options) {
    this.options = options;
    this.baseUrl = (options.baseUrl ?? HERMES_BASE_URL).replace(/\/+$/, "");
  }

  /** Health check plus lazy key creation and gateway start. */
  async ensureGateway(waitMs = 15000): Promise<HermesResult<undefined>> {
    if (this.ready) return { ok: true, value: undefined, status: 200 };
    if (this.ensuring !== null) return this.ensuring;
    this.ensuring = this.doEnsureGateway(waitMs).finally(() => {
      this.ensuring = null;
    });
    return this.ensuring;
  }

  /** Forget the cached health state and try again (the Retry button). */
  async retryGateway(waitMs = 15000): Promise<HermesResult<undefined>> {
    this.ready = false;
    return this.ensureGateway(waitMs);
  }

  private async doEnsureGateway(waitMs: number): Promise<HermesResult<undefined>> {
    const key = await this.readOrCreateKey();
    if (!key.ok) return key;

    if (await this.probe()) {
      this.ready = true;
      return { ok: true, value: undefined, status: 200 };
    }

    try {
      await this.options.run(["sh", "-c", START_COMMAND]);
    } catch {
      // The wait loop below reports whether something came up anyway.
    }

    const deadline = Date.now() + Math.max(1000, Math.min(waitMs, 15000));
    while (Date.now() < deadline) {
      await delay(350);
      if (await this.probe()) {
        this.ready = true;
        return { ok: true, value: undefined, status: 200 };
      }
    }

    return {
      ok: false,
      status: 0,
      offline: true,
      error: "Hermes gateway is not reachable at 127.0.0.1:8642.",
    };
  }

  async listSessions(): Promise<HermesResult<HermesSession[]>> {
    const result = await this.request("GET", "/api/sessions?limit=50");
    if (!result.ok) return result;
    const payload = result.value;
    const sessions = arrayFrom(payload, ["sessions", "data", "items"])
      .map(normalizeSession)
      .filter((session): session is HermesSession => session !== undefined);
    return { ok: true, value: sessions, status: result.status };
  }

  async createSession(title: string): Promise<HermesResult<HermesSession>> {
    const result = await this.request("POST", "/api/sessions", { title });
    if (!result.ok) return result;
    const payload = result.value;
    const direct = isRecord(payload) ? payload.session ?? payload.data ?? payload : payload;
    const session = normalizeSession(direct);
    if (session === undefined) {
      return {
        ok: false,
        status: result.status,
        error: "Hermes returned a session without an id.",
      };
    }
    return { ok: true, value: session, status: result.status };
  }

  async deleteSession(id: string): Promise<HermesResult<undefined>> {
    const result = await this.request("DELETE", `/api/sessions/${encodeURIComponent(id)}`);
    if (!result.ok) return result;
    return { ok: true, value: undefined, status: result.status };
  }

  async patchSession(
    id: string,
    patch: { title?: string; pinned?: boolean; archived?: boolean },
  ): Promise<HermesResult<HermesSession>> {
    const body: Record<string, unknown> = {};
    if (patch.title !== undefined) body.title = patch.title;
    if (patch.pinned !== undefined) body.pinned = patch.pinned;
    if (patch.archived !== undefined) body.archived = patch.archived;
    const result = await this.request(
      "PATCH",
      `/api/sessions/${encodeURIComponent(id)}`,
      body,
    );
    if (!result.ok) return result;
    const payload = result.value;
    const direct = isRecord(payload) ? payload.session ?? payload.data ?? payload : payload;
    const session = normalizeSession(direct);
    if (session === undefined) {
      return {
        ok: true,
        value: {
          id,
          title: patch.title ?? "",
          pinned: patch.pinned === true,
          archived: patch.archived === true,
        },
        status: result.status,
      };
    }
    return { ok: true, value: session, status: result.status };
  }

  async messages(id: string): Promise<HermesResult<HermesMessage[]>> {
    const result = await this.request(
      "GET",
      `/api/sessions/${encodeURIComponent(id)}/messages?order=oldest&limit=100`,
    );
    if (!result.ok) return result;
    const messages = arrayFrom(result.value, ["data", "messages", "items"])
      .map(normalizeMessage)
      .filter((message): message is HermesMessage => message !== undefined);
    return { ok: true, value: messages, status: result.status };
  }

  async chat(id: string, message: HermesContent): Promise<HermesResult<string>> {
    const result = await this.request(
      "POST",
      `/api/sessions/${encodeURIComponent(id)}/chat`,
      { message },
      120000,
    );
    if (!result.ok) return result;
    const payload = result.value;
    let candidate: unknown = payload;
    if (isRecord(payload)) {
      candidate = payload.message ?? payload.data ?? payload;
      if (isRecord(candidate)) {
        candidate = candidate.content ?? candidate.text ?? candidate.message ?? candidate;
      } else if (Array.isArray(candidate)) {
        candidate = contentText(candidate);
      }
    }
    const answer = contentText(candidate).trim();
    if (answer === "") {
      return {
        ok: false,
        status: result.status,
        error: "Hermes returned an empty response.",
      };
    }
    return { ok: true, value: answer, status: result.status };
  }

  private async readOrCreateKey(): Promise<HermesResult<string>> {
    if (this.key !== "") {
      return { ok: true, value: this.key, status: 200 };
    }
    let output = "";
    try {
      output = await this.options.run(["sh", "-c", KEY_SCRIPT]);
    } catch {
      output = "";
    }
    const key =
      output
        .split(/\r?\n/)
        .map((line) => line.trim().replace(/^["']|["']$/g, ""))
        .filter((line) => line !== "")
        .pop() ?? "";
    if (key === "" || key === "inf-") {
      return {
        ok: false,
        status: 0,
        offline: true,
        error: "Could not read or create the Hermes API_SERVER_KEY.",
      };
    }
    this.key = key;
    return { ok: true, value: key, status: 200 };
  }

  private async probe(): Promise<boolean> {
    let output = "";
    try {
      output = await this.options.run([
        "curl",
        "-sS",
        "--max-time",
        "2",
        `${this.baseUrl}/health`,
      ]);
    } catch {
      return false;
    }
    const parsed = parseJson(output.trim());
    if (isRecord(parsed)) {
      return parsed.status === "ok" || parsed.ok === true || parsed.healthy === true;
    }
    return output.trim() !== "";
  }

  private async request(
    method: "GET" | "POST" | "PATCH" | "DELETE",
    path: string,
    body?: unknown,
    timeoutMs = 30000,
  ): Promise<HermesResult<unknown>> {
    const ready = await this.ensureGateway();
    if (!ready.ok) {
      return {
        ok: false,
        status: ready.status,
        error: ready.error,
        ...(ready.offline === true ? { offline: true } : {}),
        ...(ready.unauthorized === true ? { unauthorized: true } : {}),
      };
    }

    const encoded =
      body === undefined ? "" : base64Utf8(JSON.stringify(body));
    const headers = [
      `-H ${shq(`Authorization: Bearer ${this.key}`)}`,
      "-H 'Accept: application/json'",
    ];
    if (body !== undefined) {
      headers.push("-H 'Content-Type: application/json'");
      headers.push("--data-binary @-");
    }
    const curl = [
      "curl",
      "-sS",
      "--max-time",
      String(Math.max(2, Math.round(timeoutMs / 1000))),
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
      return {
        ok: false,
        status: 0,
        offline: true,
        error: "Hermes gateway is not reachable.",
      };
    }
    if (status === 401 || status === 403) {
      this.key = "";
      this.ready = false;
      return {
        ok: false,
        status,
        unauthorized: true,
        error: "Hermes gateway rejected the API key.",
      };
    }
    if (status >= 400) {
      const parsed = parseJson(raw.trim());
      const detail =
        isRecord(parsed) && isRecord(parsed.error)
          ? text(parsed.error.message)
          : isRecord(parsed)
            ? text(parsed.error) || text(parsed.message)
            : "";
      return {
        ok: false,
        status,
        error: detail === "" ? `Hermes request failed (${status}).` : detail,
      };
    }

    const trimmed = raw.trim();
    if (trimmed === "") return { ok: true, value: undefined, status };
    const parsed = parseJson(trimmed);
    return {
      ok: true,
      value: parsed === undefined ? trimmed : parsed,
      status,
    };
  }
}
