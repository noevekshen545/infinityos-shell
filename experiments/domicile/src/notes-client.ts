/**
 * HTTP client for the InfinityOS notes service on 127.0.0.1:8787.
 *
 * The service is the real notes backend (SQLite + quick_notes.json), so this
 * module never invents a second store. The only direct-file fallback is the
 * documented quick-notes JSON used when the HTTP service is unreachable.
 */

export type NotesResult<T> =
  | { ok: true; value: T; status: number }
  | {
      ok: false;
      error: string;
      status: number;
      unauthorized?: boolean;
      offline?: boolean;
    };

export type Note = {
  id: string;
  title: string;
  content: string;
  folder: string;
  tags: string[];
  createdAt?: string;
  updatedAt?: string;
  trashed: boolean;
  favorite: boolean;
  pinned: boolean;
};

export type QuickNote = {
  id: string;
  text: string;
  pinned: boolean;
  created?: string;
  updated?: string;
};

export type NoteQuery = {
  folder?: string;
  sort?: string;
  view?: string;
  q?: string;
};

export type SaveNoteInput = {
  id?: string;
  title: string;
  content: string;
  folder?: string;
  tags?: string[];
};

export type SaveNoteResult = {
  id: string;
  note?: Note;
};

export const NOTES_BASE_URL = "http://127.0.0.1:8787";

export const NOTES_TOKEN_SCRIPT = `
python3 - <<'PY'
import os
xdg = os.environ.get("XDG_RUNTIME_DIR") or ""
paths = []
if xdg:
    paths.append(os.path.join(xdg, "infinityos", "api.token"))
try:
    paths.append(os.path.join("/run/user", str(os.getuid()), "infinityos", "api.token"))
except Exception:
    pass
home = os.environ.get("HOME") or ""
if home:
    paths.append(os.path.join(home, ".local", "share", "infinityos", "api.token"))
for path in paths:
    try:
        with open(path, "r", encoding="utf-8") as handle:
            value = handle.read().strip()
        if value:
            print(value)
            break
    except OSError:
        pass
PY
`;

export const NOTES_START_COMMAND =
  "if [ -x /usr/local/bin/infinityos-backend-start ]; then " +
  "exec /usr/local/bin/infinityos-backend-start; fi; " +
  "if [ -f \"$HOME/.config/infinityos/server.autostart\" ]; then " +
  "if [ -r /usr/local/bin/infinityos-shell-server-supervisor ]; then " +
  "nohup sh /usr/local/bin/infinityos-shell-server-supervisor >/tmp/infinity-notes.log 2>&1 & " +
  "elif [ -x /usr/local/bin/infinityos-shell-server ]; then " +
  "nohup /usr/local/bin/infinityos-shell-server >/tmp/infinity-notes.log 2>&1 & " +
  "else cd /usr/lib/infinityos 2>/dev/null && " +
  "nohup /usr/bin/python3 -m shell.server >/tmp/infinity-notes.log 2>&1 & fi; fi";

const QUICK_FALLBACK = `
import base64, datetime, json, os, secrets, sys
payload = json.loads(base64.b64decode(sys.argv[1]).decode("utf-8"))
base = os.environ.get("INFINITY_DATA_DIR") or os.path.expanduser("~/.local/share/infinityos")
path = os.path.join(base, "quick_notes.json")
def load():
    try:
        with open(path, "r", encoding="utf-8") as handle:
            data = json.load(handle)
    except Exception:
        data = {}
    if not isinstance(data, dict):
        data = {}
    notes = data.get("notes")
    if not isinstance(notes, list):
        notes = []
    data["version"] = 1
    data["notes"] = notes
    return data
def save(data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    temp = path + ".%d.tmp" % os.getpid()
    with open(temp, "w", encoding="utf-8") as handle:
        json.dump(data, handle, ensure_ascii=False, indent=2)
    os.replace(temp, path)
    try:
        os.chmod(path, 0o600)
    except Exception:
        pass
def now():
    return datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
op = payload.get("op")
data = load()
notes = data["notes"]
if op == "save":
    note_id = str(payload.get("id") or "")
    body = str(payload.get("text") or "")
    found = None
    for note in notes:
        if isinstance(note, dict) and str(note.get("id") or "") == note_id:
            found = note
            break
    if found is None:
        found = {"id": "qn-" + secrets.token_hex(8), "text": "", "pinned": False, "created": now(), "updated": now()}
        notes.append(found)
    found["text"] = body
    found["updated"] = now()
elif op == "pin":
    note_id = str(payload.get("id") or "")
    pinned = bool(payload.get("pinned"))
    for note in notes:
        if isinstance(note, dict) and str(note.get("id") or "") == note_id:
            note["pinned"] = pinned
            note["updated"] = now()
elif op == "delete":
    note_id = str(payload.get("id") or "")
    data["notes"] = [note for note in notes if not (isinstance(note, dict) and str(note.get("id") or "") == note_id)]
    notes = data["notes"]
elif op != "list":
    raise SystemExit(2)
if op in ("save", "pin", "delete"):
    save(data)
notes = sorted(notes, key=lambda note: (1 if isinstance(note, dict) and note.get("pinned") else 0, str(note.get("updated") or "") if isinstance(note, dict) else ""), reverse=True)
print(json.dumps({"version": 1, "notes": notes}, ensure_ascii=False))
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

const text = (value: unknown): string => (typeof value === "string" ? value : "");

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

const parseJson = (value: string): unknown => {
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return undefined;
  }
};

const stringList = (value: unknown): string[] => {
  if (Array.isArray(value)) {
    return value
      .map((item) => {
        if (typeof item === "string") return item.trim();
        if (isRecord(item)) return text(item.name) || text(item.title) || text(item.tag);
        return "";
      })
      .filter((item) => item !== "");
  }
  if (typeof value === "string") {
    return value
      .split(",")
      .map((item) => item.trim())
      .filter((item) => item !== "");
  }
  return [];
};

const collections = (value: unknown, keys: readonly string[]): unknown[] => {
  if (Array.isArray(value)) return value;
  if (!isRecord(value)) return [];
  for (const key of keys) {
    const candidate = value[key];
    if (Array.isArray(candidate)) return candidate;
  }
  return [];
};

const timestamp = (value: unknown): string | undefined => {
  if (typeof value === "string" && value.trim() !== "") return value;
  if (typeof value === "number" && Number.isFinite(value)) {
    return new Date(value < 1e12 ? value * 1000 : value).toISOString();
  }
  return undefined;
};

const normalizeNote = (value: unknown): Note | undefined => {
  if (!isRecord(value)) return undefined;
  const id = String(value.id ?? value.note_id ?? "").trim();
  if (id === "") return undefined;
  const content = text(value.content) || text(value.body);
  const tags = stringList(value.tags ?? value.tag_list);
  const title =
    text(value.title) ||
    content
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line !== "") ||
    "Untitled";
  const createdAt = timestamp(value.created_at ?? value.createdAt ?? value.created);
  const updatedAt = timestamp(
    value.updated_at ?? value.updatedAt ?? value.modified ?? value.updated,
  );
  return {
    id,
    title,
    content,
    folder: text(value.folder) || text(value.notebook) || "",
    tags,
    ...(createdAt === undefined ? {} : { createdAt }),
    ...(updatedAt === undefined ? {} : { updatedAt }),
    trashed:
      value.trashed === true ||
      value.trashed === 1 ||
      value.deleted === true ||
      value.deleted_at !== undefined ||
      value.in_trash === true,
    favorite:
      value.favorite === true ||
      value.favorite === 1 ||
      value.favourite === true ||
      tags.includes("favorite"),
    pinned: value.pinned === true || value.pinned === 1 || tags.includes("pinned"),
  };
};

const normalizeQuickNote = (value: unknown): QuickNote | undefined => {
  if (!isRecord(value)) return undefined;
  const id = String(value.id ?? "").trim();
  if (id === "") return undefined;
  const created = timestamp(value.created ?? value.created_at);
  const updated = timestamp(value.updated ?? value.updated_at);
  return {
    id,
    text: text(value.text) || text(value.content),
    pinned: value.pinned === true || value.pinned === 1 || value.pinned === "1",
    ...(created === undefined ? {} : { created }),
    ...(updated === undefined ? {} : { updated }),
  };
};

type Options = {
  run: (argv: string[]) => Promise<string>;
  baseUrl?: string;
};

export class NotesClient {
  private readonly options: Options;
  private readonly baseUrl: string;
  private token = "";
  private ready = false;
  private ensuring: Promise<NotesResult<undefined>> | null = null;

  constructor(options: Options) {
    this.options = options;
    this.baseUrl = (options.baseUrl ?? NOTES_BASE_URL).replace(/\/+$/, "");
  }

  async ensureNotesServer(waitMs = 8000): Promise<NotesResult<undefined>> {
    if (this.ready && this.token !== "") {
      return { ok: true, value: undefined, status: 200 };
    }
    if (this.ensuring !== null) return this.ensuring;
    this.ensuring = this.doEnsure(waitMs).finally(() => {
      this.ensuring = null;
    });
    return this.ensuring;
  }

  async retryNotesServer(waitMs = 8000): Promise<NotesResult<undefined>> {
    this.ready = false;
    this.token = "";
    return this.ensureNotesServer(waitMs);
  }

  private async doEnsure(waitMs: number): Promise<NotesResult<undefined>> {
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
        error: "Notes service is not reachable at 127.0.0.1:8787.",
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
        error: "The notes access token is not available.",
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
    return output
      .split(/\r?\n/)
      .map((line) => line.trim())
      .find((line) => line !== "") ?? "";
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

  async listNotes(query: NoteQuery = {}): Promise<NotesResult<Note[]>> {
    const params = new URLSearchParams();
    if (query.folder !== undefined && query.folder !== "") params.set("folder", query.folder);
    if (query.sort !== undefined && query.sort !== "") params.set("sort", query.sort);
    if (query.view !== undefined && query.view !== "") params.set("view", query.view);
    if (query.q !== undefined && query.q !== "") params.set("q", query.q);
    const suffix = params.toString() === "" ? "" : `?${params.toString()}`;
    const result = await this.request("GET", `/api/notes/view${suffix}`);
    if (!result.ok) return result;
    const notes = collections(result.value, ["articles", "notes", "data", "items"])
      .map(normalizeNote)
      .filter((note): note is Note => note !== undefined);
    return { ok: true, value: notes, status: result.status };
  }

  async getNote(id: string): Promise<NotesResult<Note>> {
    const result = await this.request(
      "GET",
      `/api/notes/get?id=${encodeURIComponent(id)}`,
    );
    if (!result.ok) return result;
    const payload = isRecord(result.value) ? result.value.note ?? result.value.data ?? result.value : result.value;
    const note = normalizeNote(payload);
    if (note === undefined) {
      return { ok: false, status: result.status, error: "Notes service returned no note." };
    }
    return { ok: true, value: note, status: result.status };
  }

  async saveNote(input: SaveNoteInput): Promise<NotesResult<SaveNoteResult>> {
    const body: Record<string, unknown> = {
      title: input.title,
      content: input.content,
    };
    if (input.id !== undefined && input.id !== "") body.id = input.id;
    if (input.folder !== undefined) body.folder = input.folder;
    if (input.tags !== undefined) body.tags = input.tags;
    const result = await this.request("POST", "/api/notes/save", body);
    if (!result.ok) return result;
    const payload = isRecord(result.value) ? result.value : {};
    const rawNote = isRecord(payload.note) ? payload.note : payload;
    const note = normalizeNote(rawNote);
    const id = note?.id ?? String(payload.id ?? input.id ?? "");
    if (id === "") {
      return { ok: false, status: result.status, error: "Notes service did not return a note id." };
    }
    return {
      ok: true,
      value: note === undefined ? { id } : { id, note },
      status: result.status,
    };
  }

  async patchNote(
    id: string,
    patch: { title?: string; content?: string; folder?: string; tags?: string[] },
  ): Promise<NotesResult<SaveNoteResult>> {
    const body: Record<string, unknown> = { id };
    if (patch.title !== undefined) body.title = patch.title;
    if (patch.content !== undefined) body.content = patch.content;
    if (patch.folder !== undefined) body.folder = patch.folder;
    if (patch.tags !== undefined) body.tags = patch.tags;
    const result = await this.request("POST", "/api/notes/patch", body);
    if (!result.ok) return result;
    const payload = isRecord(result.value) ? result.value : {};
    const rawNote = isRecord(payload.note) ? payload.note : payload;
    const note = normalizeNote(rawNote);
    return {
      ok: true,
      value: note === undefined ? { id } : { id: note.id, note },
      status: result.status,
    };
  }

  async trashNote(id: string): Promise<NotesResult<undefined>> {
    const result = await this.request("POST", "/api/notes/trash", { id });
    if (!result.ok) return result;
    return { ok: true, value: undefined, status: result.status };
  }

  async restoreNote(id: string): Promise<NotesResult<undefined>> {
    const result = await this.request("POST", "/api/notes/restore", { id });
    if (!result.ok) return result;
    return { ok: true, value: undefined, status: result.status };
  }

  async deleteNote(id: string): Promise<NotesResult<undefined>> {
    const result = await this.request("POST", "/api/notes/delete", { id });
    if (!result.ok) return result;
    return { ok: true, value: undefined, status: result.status };
  }

  async folders(): Promise<NotesResult<string[]>> {
    const result = await this.request("GET", "/api/notes/folders");
    if (!result.ok) return result;
    return {
      ok: true,
      value: [...new Set(stringList(collections(result.value, ["folders", "data"])))],
      status: result.status,
    };
  }

  async tags(): Promise<NotesResult<string[]>> {
    const result = await this.request("GET", "/api/notes/tags");
    if (!result.ok) return result;
    return {
      ok: true,
      value: [...new Set(stringList(collections(result.value, ["tags", "data"])))],
      status: result.status,
    };
  }

  async quickNotes(): Promise<NotesResult<QuickNote[]>> {
    const result = await this.request("GET", "/api/quick-notes");
    if (!result.ok) {
      if (result.offline !== true) return result;
      return this.quickFallback({ op: "list" });
    }
    const notes = collections(result.value, ["notes", "data"])
      .map(normalizeQuickNote)
      .filter((note): note is QuickNote => note !== undefined);
    return { ok: true, value: notes, status: result.status };
  }

  async saveQuickNote(textValue: string, id?: string): Promise<NotesResult<QuickNote>> {
    const body: Record<string, unknown> = { text: textValue };
    if (id !== undefined && id !== "") body.id = id;
    const result = await this.request("POST", "/api/quick-notes/save", body);
    if (!result.ok) {
      if (result.offline !== true) return result;
      const fallback = await this.quickFallback({ op: "save", text: textValue, id: id ?? "" });
      if (!fallback.ok) return fallback;
      const notes = fallback.value;
      const found =
        notes.find((note) => note.id === id) ??
        [...notes].sort(
          (left, right) => (right.updated ?? "").localeCompare(left.updated ?? ""),
        )[0];
      if (found === undefined) {
        return { ok: false, status: 0, error: "Could not save the quick note." };
      }
      return { ok: true, value: found, status: 200 };
    }
    const payload = result.value;
    const direct = isRecord(payload) ? payload.note ?? payload.data ?? payload : payload;
    const note = normalizeQuickNote(direct);
    if (note === undefined) {
      return { ok: false, status: result.status, error: "Quick notes service returned no note." };
    }
    return { ok: true, value: note, status: result.status };
  }

  async pinQuickNote(id: string, pinned: boolean): Promise<NotesResult<undefined>> {
    const result = await this.request("POST", "/api/quick-notes/pin", { id, pinned });
    if (!result.ok) {
      if (result.offline !== true) return result;
      const fallback = await this.quickFallback({ op: "pin", id, pinned });
      if (!fallback.ok) return fallback;
      return { ok: true, value: undefined, status: 200 };
    }
    return { ok: true, value: undefined, status: result.status };
  }

  async deleteQuickNote(id: string): Promise<NotesResult<undefined>> {
    const result = await this.request("POST", "/api/quick-notes/delete", { id });
    if (!result.ok) {
      if (result.offline !== true) return result;
      const fallback = await this.quickFallback({ op: "delete", id });
      if (!fallback.ok) return fallback;
      return { ok: true, value: undefined, status: 200 };
    }
    return { ok: true, value: undefined, status: result.status };
  }

  async quickNoteToNote(id: string): Promise<NotesResult<string>> {
    const result = await this.request("POST", "/api/quick-notes/to-note", { id });
    if (!result.ok) return result;
    const payload = isRecord(result.value) ? result.value : {};
    const noteId = String(payload.note_id ?? payload.id ?? "");
    if (noteId === "") {
      return { ok: false, status: result.status, error: "Notes service returned no note id." };
    }
    return { ok: true, value: noteId, status: result.status };
  }

  /**
   * Drive the shell's global speech state machine:
   * `read` speaks the primary selection, `dictate` toggles native
   * record/transcribe/paste, `stop` halts playback or recording.
   */
  async globalSpeech(
    action: "read" | "dictate" | "stop",
    text?: string,
  ): Promise<NotesResult<Record<string, unknown>>> {
    const body: Record<string, unknown> = { action };
    if (text !== undefined && text.trim() !== "") body.text = text;
    const result = await this.request("POST", "/api/speech/global", body);
    if (!result.ok) return result;
    return {
      ok: true,
      value: isRecord(result.value) ? result.value : {},
      status: result.status,
    };
  }

  /** Current global speech state, availability flags and elapsed time. */
  async speechStatus(): Promise<NotesResult<Record<string, unknown>>> {
    const result = await this.request("GET", "/api/speech/global");
    if (!result.ok) return result;
    return {
      ok: true,
      value: isRecord(result.value) ? result.value : {},
      status: result.status,
    };
  }

  /** Master switch for global read-selection / dictation. */
  async setGlobalSpeechEnabled(
    enabled: boolean,
  ): Promise<NotesResult<Record<string, unknown>>> {
    const result = await this.request("POST", "/api/speech/global/enabled", {
      enabled,
    });
    if (!result.ok) return result;
    return {
      ok: true,
      value: isRecord(result.value) ? result.value : {},
      status: result.status,
    };
  }

  /** Transcribe a browser recording through the real shell speech endpoint. */
  async transcribe(audioBase64: string, mime = "audio/webm"): Promise<NotesResult<string>> {
    const ready = await this.ensureNotesServer();
    if (!ready.ok) {
      return {
        ok: false,
        status: ready.status,
        error: ready.error,
        ...(ready.offline === true ? { offline: true } : {}),
        ...(ready.unauthorized === true ? { unauthorized: true } : {}),
      };
    }
    const id = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const encodedPath = `/tmp/infinity-stt-${id}.b64`;
    const audioPath = `/tmp/infinity-stt-${id}.audio`;
    const chunks: string[] = [];
    for (let offset = 0; offset < audioBase64.length; offset += 500_000) {
      chunks.push(audioBase64.slice(offset, offset + 500_000));
    }
    try {
      await this.options.run(["sh", "-c", `rm -f ${shq(encodedPath)} ${shq(audioPath)}`]);
      for (const chunk of chunks) {
        await this.options.run(["sh", "-c", `printf %s ${shq(chunk)} >> ${shq(encodedPath)}`]);
      }
      const curl = [
        "curl",
        "-sS",
        "--max-time",
        "120",
        "-X",
        "POST",
        `-H ${shq(`X-Infinity-Token: ${this.token}`)}`,
        "-H 'Accept: application/json'",
        "-H 'Origin: http://127.0.0.1:8787'",
        `-H ${shq(`Content-Type: ${mime}`)}`,
        `--data-binary @${shq(audioPath)}`,
        "-w '\\n%{http_code}'",
        shq(`${this.baseUrl}/api/audio/transcribe`),
      ].join(" ");
      const output = await this.options.run([
        "sh",
        "-c",
        `base64 -d ${shq(encodedPath)} > ${shq(audioPath)} && ${curl} 2>/dev/null || true`,
      ]);
      const match = /\n(\d{3})\s*$/.exec(output);
      const status = match === null ? 0 : Number(match[1]);
      const raw = match === null ? output : output.slice(0, match.index);
      if (status === 0) {
        return { ok: false, status: 0, offline: true, error: "Speech service is not reachable." };
      }
      if (status === 401 || status === 403) {
        this.ready = false;
        this.token = "";
        return {
          ok: false,
          status,
          unauthorized: true,
          error: "Speech service rejected the access token.",
        };
      }
      const parsed = parseJson(raw.trim());
      if (status >= 400 || !isRecord(parsed) || parsed.ok === false) {
        const detail = isRecord(parsed) ? text(parsed.error) || text(parsed.message) : "";
        return {
          ok: false,
          status,
          error: detail || `Speech recognition failed (HTTP ${status}).`,
        };
      }
      const transcript = text(parsed.text) || text(parsed.transcript);
      if (transcript === "") {
        return { ok: false, status, error: "Speech recognition returned no text." };
      }
      return { ok: true, value: transcript, status };
    } catch {
      return { ok: false, status: 0, error: "Speech recognition failed." };
    } finally {
      void this.options
        .run(["sh", "-c", `rm -f ${shq(encodedPath)} ${shq(audioPath)}`])
        .catch(() => undefined);
    }
  }

  private async quickFallback(
    payload: Record<string, unknown>,
  ): Promise<NotesResult<QuickNote[]>> {
    const encoded = base64Utf8(JSON.stringify(payload));
    let output = "";
    try {
      output = await this.options.run([
        "sh",
        "-c",
        `python3 -c ${shq(QUICK_FALLBACK)} ${shq(encoded)}`,
      ]);
    } catch {
      output = "";
    }
    const parsed = parseJson(output.trim());
    if (!isRecord(parsed)) {
      return {
        ok: false,
        status: 0,
        offline: true,
        error: "Could not read the local quick notes file.",
      };
    }
    const notes = collections(parsed, ["notes", "data"])
      .map(normalizeQuickNote)
      .filter((note): note is QuickNote => note !== undefined);
    return { ok: true, value: notes, status: 200 };
  }

  private async request(
    method: "GET" | "POST",
    path: string,
    body?: unknown,
  ): Promise<NotesResult<unknown>> {
    const ready = await this.ensureNotesServer();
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
      return {
        ok: false,
        status: 0,
        offline: true,
        error: "Notes service is not reachable.",
      };
    }
    if (status === 401 || status === 403) {
      this.ready = false;
      this.token = "";
      return {
        ok: false,
        status,
        unauthorized: true,
        error: "Notes service rejected the access token.",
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
        error: detail === "" ? `Notes request failed (${status}).` : detail,
      };
    }

    const trimmed = raw.trim();
    if (trimmed === "") return { ok: true, value: undefined, status };
    const parsed = parseJson(trimmed);
    if (isRecord(parsed) && parsed.ok === false) {
      const detail = isRecord(parsed.error)
        ? text(parsed.error.message)
        : text(parsed.error) || text(parsed.message);
      return {
        ok: false,
        status,
        error: detail === "" ? `Notes request failed (${status}).` : detail,
      };
    }
    return {
      ok: true,
      value: parsed === undefined ? trimmed : parsed,
      status,
    };
  }
}
