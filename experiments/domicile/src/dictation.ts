/**
 * Domicile global speech: a compact dictation pill and the TTS controller.
 *
 * The pill records through the browser's MediaRecorder and hands the audio to
 * the shell-owned transcription engine (injected as `transcribe`), so no
 * second STT stack lives here. Reading a selection goes through the real
 * `/api/speech/global` state machine on the notes service, which owns the
 * configured local/cloud TTS engine.
 */

import { h, icon } from "./dom";
import type { NotesResult } from "./notes-client";
import "./dictation.css";

type Lang = "ru" | "en";
type DictationState = "idle" | "recording" | "transcribing";
type PillState = "recording" | "transcribing" | "error";

export type DictationResult = { ok: boolean; text?: string; error?: string };

export type DictationOptions = {
  host: HTMLElement;
  lang: "ru" | "en";
  transcribe: (audioBase64: string, mime: string) => Promise<DictationResult>;
  insertText: (text: string) => void;
  notify: (message: string) => void;
  onState?: (state: "idle" | "recording" | "transcribing") => void;
};

type DictationText = {
  pillLabel: string;
  listening: string;
  transcribing: string;
  stop: string;
  empty: string;
  micDenied: string;
  micMissing: string;
  micBusy: string;
  micUnsupported: string;
  micFailed: string;
  recorderFailed: string;
  transcribeFailed: string;
  insertFailed: string;
  speechReading: string;
  speechStopped: string;
  speechReadFailed: string;
  speechEnableFailed: string;
  speechDisableFailed: string;
  speechStopFailed: string;
  speechEnabled: string;
  speechDisabled: string;
  speechGeneric: string;
};

const TEXT: Record<Lang, DictationText> = {
  ru: {
    pillLabel: "Голосовой ввод",
    listening: "Слушаю… Нажмите ещё раз, Enter или Esc, чтобы остановить",
    transcribing: "Распознаю…",
    stop: "Остановить запись",
    empty: "Пустая запись — ничего не распознано.",
    micDenied: "Нет доступа к микрофону. Разрешите его в настройках.",
    micMissing: "Микрофон не найден.",
    micBusy: "Микрофон занят другой программой.",
    micUnsupported: "Запись с микрофона недоступна в этом окружении.",
    micFailed: "Не удалось открыть микрофон.",
    recorderFailed: "Не удалось начать запись.",
    transcribeFailed: "Не удалось распознать речь.",
    insertFailed: "Не удалось вставить текст.",
    speechReading: "Читаю выделенное…",
    speechStopped: "Чтение остановлено.",
    speechReadFailed: "Не удалось прочитать выделенное",
    speechEnableFailed: "Не удалось включить глобальную речь",
    speechDisableFailed: "Не удалось выключить глобальную речь",
    speechStopFailed: "Не удалось остановить речь",
    speechEnabled: "Глобальная речь включена.",
    speechDisabled: "Глобальная речь выключена.",
    speechGeneric: "Ошибка глобальной речи",
  },
  en: {
    pillLabel: "Voice input",
    listening: "Listening… Press the hotkey again, Enter or Esc to stop",
    transcribing: "Transcribing…",
    stop: "Stop recording",
    empty: "Empty recording — nothing was recognized.",
    micDenied: "Microphone access was denied. Allow it in settings.",
    micMissing: "No microphone was found.",
    micBusy: "The microphone is busy in another app.",
    micUnsupported: "Microphone recording is unavailable in this environment.",
    micFailed: "Could not open the microphone.",
    recorderFailed: "Could not start recording.",
    transcribeFailed: "Speech recognition failed.",
    insertFailed: "Could not insert the text.",
    speechReading: "Reading the selection…",
    speechStopped: "Reading stopped.",
    speechReadFailed: "Could not read the selection",
    speechEnableFailed: "Could not enable global speech",
    speechDisableFailed: "Could not disable global speech",
    speechStopFailed: "Could not stop speech",
    speechEnabled: "Global speech enabled.",
    speechDisabled: "Global speech disabled.",
    speechGeneric: "Global speech error",
  },
};

const MAX_RECORDING_MS = 120_000;
const EMPTY_BLOB_BYTES = 512;
const EMPTY_RECORDING_MS = 300;
const MIME_CANDIDATES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/ogg;codecs=opus",
  "audio/ogg",
] as const;

const formatDuration = (totalSeconds: number): string => {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
};

const stopTracks = (stream: MediaStream): void => {
  for (const track of stream.getTracks()) {
    try {
      track.stop();
    } catch {
      // A track may already be ended; nothing else to release.
    }
  }
};

const preferredMime = (): string => {
  if (typeof MediaRecorder === "undefined") return "";
  for (const mime of MIME_CANDIDATES) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch {
      // Older engines throw instead of returning false.
    }
  }
  return "";
};

const blobToBase64 = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const comma = result.indexOf(",");
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    });
    reader.addEventListener("error", () => {
      reject(reader.error ?? new Error("Could not read the recording."));
    });
    reader.readAsDataURL(blob);
  });

const describeMicError = (error: unknown, text: DictationText): string => {
  const name =
    error !== null && typeof error === "object" && "name" in error
      ? String((error as { name?: unknown }).name ?? "")
      : "";
  switch (name) {
    case "NotAllowedError":
    case "PermissionDeniedError":
    case "SecurityError":
      return text.micDenied;
    case "NotFoundError":
    case "DevicesNotFoundError":
      return text.micMissing;
    case "NotReadableError":
    case "TrackStartError":
    case "AbortError":
      return text.micBusy;
    case "NotSupportedError":
    case "OverconstrainedError":
    case "TypeError":
      return text.micUnsupported;
    default:
      return text.micFailed;
  }
};

const normalizeSpeechError = (message: string): string =>
  message
    .trim()
    .toLocaleLowerCase("ru")
    .replace(/[.!?…]+$/u, "")
    .trim();

const SPEECH_ERRORS: Record<string, { ru: string; en: string }> = {
  "глобальная речь выключена": {
    ru: "Глобальная речь выключена.",
    en: "Global speech is disabled.",
  },
  "global speech is disabled": {
    ru: "Глобальная речь выключена.",
    en: "Global speech is disabled.",
  },
  "нет выделенного текста": {
    ru: "Нет выделенного текста — выделите текст и повторите.",
    en: "No text is selected — select some text and try again.",
  },
  "уже идёт запись или распознавание": {
    ru: "Уже идёт запись или распознавание.",
    en: "Recording or transcription is already in progress.",
  },
  "сейчас идёт другое действие": {
    ru: "Сейчас идёт другое действие.",
    en: "Another speech action is in progress.",
  },
  "запись пустая": {
    ru: "Запись пустая.",
    en: "The recording is empty.",
  },
  "пустой текст": {
    ru: "Пустой текст.",
    en: "The text is empty.",
  },
  "в системе нет wtype": {
    ru: "В системе нет wtype — вставка текста недоступна.",
    en: "wtype is missing, so text cannot be inserted.",
  },
  "в системе нет pw-record": {
    ru: "В системе нет pw-record — запись недоступна.",
    en: "pw-record is missing, so recording is unavailable.",
  },
};

const withDetail = (prefix: string, detail: string): string => {
  const clean = detail.trim();
  return clean === "" ? prefix : `${prefix}: ${clean}`;
};

const localizeSpeechError = (
  message: string,
  lang: Lang,
  fallback: string,
): string => {
  const known = SPEECH_ERRORS[normalizeSpeechError(message)];
  return known === undefined ? withDetail(fallback, message) : known[lang];
};

const isSpeechDisabledError = (message: string): boolean => {
  const normalized = normalizeSpeechError(message);
  return (
    normalized === "глобальная речь выключена" ||
    normalized === "global speech is disabled"
  );
};

const speechValueError = (value: Record<string, unknown>): string => {
  const error = value.error;
  if (typeof error === "string") return error.trim();
  if (error !== null && typeof error === "object") {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string") return message.trim();
  }
  return "";
};

export type SpeechClient = {
  globalSpeech: (
    action: "read" | "dictate" | "stop",
    text?: string,
  ) => Promise<NotesResult<Record<string, unknown>>>;
  setGlobalSpeechEnabled: (
    enabled: boolean,
  ) => Promise<NotesResult<Record<string, unknown>>>;
  speechStatus?: () => Promise<NotesResult<Record<string, unknown>>>;
};

export type SpeechControllerOptions = {
  client: SpeechClient;
  lang: "ru" | "en";
  notify: (message: string) => void;
  isEnabled?: () => boolean;
};

/**
 * TTS controls for the shell. It never plays audio itself: the backend's
 * `read_selection` synthesizes with the configured engine and plays it, and
 * `stop` kills that playback.
 */
export class SpeechController {
  private readonly options: SpeechControllerOptions;
  private readonly text: DictationText;
  private busy = false;

  constructor(options: SpeechControllerOptions) {
    this.options = options;
    this.text = TEXT[options.lang];
  }

  async speakSelection(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      const client = this.options.client;
      const isEnabled = this.options.isEnabled;
      const selected = this.selectedText();
      const read = (): ReturnType<SpeechClient["globalSpeech"]> =>
        client.globalSpeech("read", selected === "" ? undefined : selected);
      let enabledAttempted = false;
      if (isEnabled !== undefined && !isEnabled()) {
        enabledAttempted = true;
        if (!(await this.enable())) return;
      }

      let result = await read();
      if (
        !enabledAttempted &&
        ((!result.ok && isSpeechDisabledError(result.error)) ||
          (result.ok && isSpeechDisabledError(speechValueError(result.value))))
      ) {
        enabledAttempted = true;
        if (!(await this.enable())) return;
        result = await read();
      }

      if (!result.ok) {
        this.notify(
          localizeSpeechError(
            result.error,
            this.options.lang,
            this.text.speechReadFailed,
          ),
        );
        return;
      }

      const value = result.value;
      const error = speechValueError(value);
      if (error !== "" || value.ok === false) {
        this.notify(
          localizeSpeechError(
            error,
            this.options.lang,
            this.text.speechReadFailed,
          ),
        );
        return;
      }
      if (
        value.stopped === true ||
        (typeof value.stopped === "string" && value.stopped !== "")
      ) {
        this.notify(this.text.speechStopped);
        return;
      }
      this.notify(this.text.speechReading);
    } finally {
      this.busy = false;
    }
  }

  /**
   * Read the text the user selected in the shell itself. DOM selections are
   * not mirrored into the Wayland primary selection, so without this an
   * in-shell "read selection" hotkey would speak stale clipboard text.
   */
  private selectedText(): string {
    if (typeof document === "undefined" || typeof window === "undefined") {
      return "";
    }
    const active = document.activeElement;
    if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement) {
      if (active.type !== "password") {
        const start = active.selectionStart ?? 0;
        const end = active.selectionEnd ?? 0;
        if (end > start) {
          return active.value.slice(start, end).trim().slice(0, 20_000);
        }
      }
    }
    try {
      return (window.getSelection()?.toString() ?? "").trim().slice(0, 20_000);
    } catch {
      return "";
    }
  }

  async stop(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      const result = await this.options.client.globalSpeech("stop");
      if (!result.ok) {
        this.notify(
          localizeSpeechError(
            result.error,
            this.options.lang,
            this.text.speechStopFailed,
          ),
        );
        return;
      }
      const value = result.value;
      const error = speechValueError(value);
      if (error !== "") {
        this.notify(
          localizeSpeechError(
            error,
            this.options.lang,
            this.text.speechStopFailed,
          ),
        );
        return;
      }
      if (
        value.stopped === true ||
        (typeof value.stopped === "string" && value.stopped !== "")
      ) {
        this.notify(this.text.speechStopped);
      }
    } finally {
      this.busy = false;
    }
  }

  /** Persist the master switch and report it; returns false on failure. */
  async toggleGlobal(enabled: boolean): Promise<boolean> {
    if (this.busy) return false;
    this.busy = true;
    try {
      const result = await this.options.client.setGlobalSpeechEnabled(enabled);
      if (!result.ok) {
        this.notify(
          localizeSpeechError(
            result.error,
            this.options.lang,
            enabled ? this.text.speechEnableFailed : this.text.speechDisableFailed,
          ),
        );
        return false;
      }
      const value = result.value;
      const error = speechValueError(value);
      if (error !== "") {
        this.notify(
          localizeSpeechError(
            error,
            this.options.lang,
            enabled ? this.text.speechEnableFailed : this.text.speechDisableFailed,
          ),
        );
        return false;
      }
      if (typeof value.enabled === "boolean" && value.enabled !== enabled) {
        this.notify(
          enabled ? this.text.speechEnableFailed : this.text.speechDisableFailed,
        );
        return false;
      }
      this.notify(enabled ? this.text.speechEnabled : this.text.speechDisabled);
      return true;
    } finally {
      this.busy = false;
    }
  }

  private async enable(): Promise<boolean> {
    const result = await this.options.client.setGlobalSpeechEnabled(true);
    if (!result.ok) {
      this.notify(
        localizeSpeechError(
          result.error,
          this.options.lang,
          this.text.speechEnableFailed,
        ),
      );
      return false;
    }
    const error = speechValueError(result.value);
    if (error !== "") {
      this.notify(
        localizeSpeechError(
          error,
          this.options.lang,
          this.text.speechEnableFailed,
        ),
      );
      return false;
    }
    if (result.value.enabled === false) {
      this.notify(this.text.speechEnableFailed);
      return false;
    }
    return true;
  }

  private notify(message: string): void {
    try {
      this.options.notify(message);
    } catch {
      // A broken notifier must not break the speech state machine.
    }
  }
}

/**
 * Bottom-centre dictation pill. It deliberately never moves focus: the target
 * input keeps its caret while the overlay records and inserts the result.
 */
export class DictationOverlay {
  private readonly options: DictationOptions;
  private readonly text: DictationText;
  private readonly root: HTMLElement;
  private readonly hintEl: HTMLElement;
  private readonly timerEl: HTMLElement;
  private readonly limitEl: HTMLElement;
  private readonly spinnerEl: HTMLElement;
  private readonly stopButton: HTMLButtonElement;
  private phase: DictationState = "idle";
  private starting = false;
  private stopRequested = false;
  private destroyed = false;
  private failed = false;
  private stream: MediaStream | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private recordMime = "";
  private startedAt = 0;
  private timerId: number | null = null;
  private limitId: number | null = null;
  private flashId: number | null = null;

  constructor(options: DictationOptions) {
    this.options = options;
    this.text = TEXT[options.lang];

    this.hintEl = h("span", { class: "dictation-hint" });
    this.timerEl = h("span", {
      class: "dictation-timer",
      text: "00:00",
      attrs: { "aria-hidden": "true" },
    });
    this.limitEl = h("span", {
      class: "dictation-limit",
      text: `/ ${formatDuration(MAX_RECORDING_MS / 1000)}`,
      attrs: { "aria-hidden": "true" },
    });
    this.spinnerEl = h("span", {
      class: "dictation-spinner",
      attrs: { "aria-hidden": "true" },
    });
    this.stopButton = h(
      "button",
      {
        class: "dictation-stop",
        attrs: {
          type: "button",
          title: this.text.stop,
          "aria-label": this.text.stop,
        },
        on: {
          mousedown: (event) => event.preventDefault(),
          click: (event) => {
            event.preventDefault();
            this.stop();
          },
        },
      },
      icon("stop", 14),
    ) as HTMLButtonElement;

    const bars = h("span", {
      class: "dictation-bars",
      attrs: { "aria-hidden": "true" },
    });
    for (let index = 0; index < 5; index += 1) bars.append(h("i"));

    const pill = h(
      "div",
      {
        class: "dictation-pill",
        attrs: {
          role: "status",
          "aria-live": "polite",
          "aria-atomic": "false",
          "aria-label": this.text.pillLabel,
        },
        on: {
          mousedown: (event) => event.preventDefault(),
        },
      },
      h(
        "span",
        {
          class: "dictation-mic",
          attrs: { "aria-hidden": "true", title: this.text.pillLabel },
        },
        icon("mic", 17),
      ),
      bars,
      this.hintEl,
      h("span", { class: "dictation-time" }, this.timerEl, this.limitEl),
      this.spinnerEl,
      this.stopButton,
    );

    this.root = h("div", { class: "dictation-overlay" }, pill);
    this.root.hidden = true;
    options.host.append(this.root);
    window.addEventListener("keydown", this.handleKeyDown, true);
  }

  get state(): DictationState {
    return this.phase;
  }

  toggle(): void {
    if (this.destroyed) return;
    if (this.starting) {
      this.stopRequested = true;
      return;
    }
    if (this.phase === "recording") {
      this.stop();
      return;
    }
    if (this.phase === "transcribing") return;
    void this.start();
  }

  async start(): Promise<void> {
    if (
      this.destroyed ||
      this.starting ||
      this.phase !== "idle"
    ) {
      return;
    }

    const media = navigator.mediaDevices;
    if (typeof MediaRecorder === "undefined" || media === undefined) {
      this.fail(this.text.micUnsupported);
      return;
    }

    this.starting = true;
    this.stopRequested = false;
    this.failed = false;
    this.recordMime = "";
    this.chunks = [];
    this.clearTimers();
    this.hidePill();

    let stream: MediaStream;
    try {
      stream = await media.getUserMedia({ audio: true });
    } catch (error) {
      this.starting = false;
      if (this.destroyed) return;
      this.fail(describeMicError(error, this.text));
      return;
    }

    if (this.destroyed || this.stopRequested) {
      stopTracks(stream);
      this.starting = false;
      this.stopRequested = false;
      if (!this.destroyed) {
        this.setState("idle");
        this.hidePill();
      }
      return;
    }

    this.stream = stream;
    const mime = preferredMime();
    let recorder: MediaRecorder | null = null;
    try {
      recorder =
        mime === ""
          ? new MediaRecorder(stream)
          : new MediaRecorder(stream, { mimeType: mime });
    } catch {
      try {
        recorder = new MediaRecorder(stream);
      } catch {
        recorder = null;
      }
    }
    if (recorder === null) {
      this.starting = false;
      this.stopStream();
      this.fail(this.text.recorderFailed);
      return;
    }

    this.recorder = recorder;
    this.recordMime = recorder.mimeType || mime || "audio/webm";
    recorder.addEventListener("dataavailable", this.handleData);
    recorder.addEventListener("stop", this.handleRecorderStop);
    recorder.addEventListener("error", this.handleRecorderError);
    try {
      recorder.start(250);
    } catch {
      this.removeRecorderListeners(recorder);
      this.recorder = null;
      this.starting = false;
      this.stopStream();
      this.fail(this.text.recorderFailed);
      return;
    }

    this.startedAt = Date.now();
    this.starting = false;
    this.setState("recording");
    this.showRecording();
    this.updateTimer();
    this.timerId = window.setInterval(() => this.updateTimer(), 250);
    this.limitId = window.setTimeout(() => {
      this.limitId = null;
      if (this.phase === "recording") this.stop();
    }, MAX_RECORDING_MS);
  }

  stop(): void {
    if (this.destroyed) return;
    if (this.starting) {
      this.stopRequested = true;
      return;
    }
    if (this.phase !== "recording") return;
    this.stopRecording();
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.clearTimers();
    window.removeEventListener("keydown", this.handleKeyDown, true);
    this.discardRecorder();
    this.root.remove();
    this.starting = false;
    this.stopRequested = false;
    if (this.phase !== "idle") {
      this.phase = "idle";
      this.emitState();
    }
  }

  private stopRecording(): void {
    if (this.phase !== "recording") return;
    const recorder = this.recorder;
    this.clearTimers();
    this.setState("transcribing");
    this.showTranscribing();
    if (recorder === null || recorder.state === "inactive") {
      this.fail(this.text.empty);
      return;
    }
    try {
      recorder.stop();
    } catch {
      this.fail(this.text.transcribeFailed);
    }
  }

  private readonly handleData = (event: BlobEvent): void => {
    if (event.data.size > 0) this.chunks.push(event.data);
  };

  private readonly handleRecorderError = (): void => {
    if (this.destroyed || this.failed) return;
    this.fail(this.text.recorderFailed);
  };

  private readonly handleRecorderStop = (): void => {
    if (this.destroyed || this.failed) {
      this.stopStream();
      return;
    }
    const recorder = this.recorder;
    this.recorder = null;
    if (recorder !== null) this.removeRecorderListeners(recorder);
    const mime = recorder?.mimeType || this.recordMime || "audio/webm";
    const parts = this.chunks;
    this.chunks = [];
    const elapsed = this.startedAt === 0 ? 0 : Date.now() - this.startedAt;
    this.startedAt = 0;
    this.stopStream();

    const baseMime = mime.split(";")[0]?.trim() ?? "audio/webm";
    const blob = new Blob(parts, {
      type: baseMime === "" ? "audio/webm" : baseMime,
    });
    if (blob.size < EMPTY_BLOB_BYTES || elapsed < EMPTY_RECORDING_MS) {
      this.fail(this.text.empty);
      return;
    }
    void this.transcribe(blob, mime);
  };

  private async transcribe(blob: Blob, mime: string): Promise<void> {
    let base64 = "";
    try {
      base64 = await blobToBase64(blob);
    } catch {
      if (!this.destroyed) this.fail(this.text.transcribeFailed);
      return;
    }
    if (this.destroyed) return;
    if (base64 === "") {
      this.fail(this.text.transcribeFailed);
      return;
    }

    let result: DictationResult;
    try {
      result = await this.options.transcribe(base64, mime);
    } catch (error) {
      if (this.destroyed) return;
      const detail = error instanceof Error ? error.message.trim() : "";
      this.fail(withDetail(this.text.transcribeFailed, detail));
      return;
    }
    if (this.destroyed) return;

    const recognized =
      typeof result.text === "string" ? result.text.trim() : "";
    if (!result.ok || recognized === "") {
      const detail =
        typeof result.error === "string" ? result.error.trim() : "";
      this.fail(detail === "" ? this.text.transcribeFailed : detail);
      return;
    }

    try {
      this.options.insertText(recognized);
    } catch {
      this.fail(this.text.insertFailed);
      return;
    }
    this.finish();
  }

  private finish(): void {
    this.failed = false;
    this.clearTimers();
    this.stopStream();
    this.recorder = null;
    this.chunks = [];
    this.startedAt = 0;
    this.setState("idle");
    this.hidePill();
  }

  private fail(message: string): void {
    this.failed = true;
    this.starting = false;
    this.stopRequested = false;
    this.clearTimers();
    this.discardRecorder();
    this.startedAt = 0;
    this.setState("idle");
    this.flashError(message);
    this.notify(message);
  }

  private readonly handleKeyDown = (event: KeyboardEvent): void => {
    if (this.phase !== "recording") return;
    if (event.defaultPrevented || event.isComposing || event.repeat) return;
    if (event.key !== "Enter" && event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    this.stop();
  };

  private updateTimer(): void {
    if (this.phase !== "recording" || this.startedAt === 0) return;
    const elapsed = Math.min(MAX_RECORDING_MS, Date.now() - this.startedAt);
    this.timerEl.textContent = formatDuration(elapsed / 1000);
  }

  private showRecording(): void {
    this.showPill("recording", this.text.listening);
  }

  private showTranscribing(): void {
    this.timerEl.textContent = formatDuration(
      this.startedAt === 0 ? 0 : (Date.now() - this.startedAt) / 1000,
    );
    this.showPill("transcribing", this.text.transcribing);
  }

  private flashError(message: string): void {
    this.showPill("error", message);
    this.flashId = window.setTimeout(() => {
      this.flashId = null;
      if (this.phase === "idle") this.hidePill();
    }, 2400);
  }

  private showPill(state: PillState, message: string): void {
    this.root.dataset.state = state;
    this.root.hidden = false;
    if (this.hintEl.textContent !== message) {
      this.hintEl.textContent = message;
    }
  }

  private hidePill(): void {
    this.root.hidden = true;
    this.root.dataset.state = "idle";
  }

  private setState(state: DictationState): void {
    if (this.phase === state) return;
    this.phase = state;
    this.emitState();
  }

  private emitState(): void {
    try {
      this.options.onState?.(this.phase);
    } catch {
      // Rendering the shell indicator must never break dictation.
    }
  }

  private clearTimers(): void {
    if (this.timerId !== null) {
      window.clearInterval(this.timerId);
      this.timerId = null;
    }
    if (this.limitId !== null) {
      window.clearTimeout(this.limitId);
      this.limitId = null;
    }
    if (this.flashId !== null) {
      window.clearTimeout(this.flashId);
      this.flashId = null;
    }
  }

  private stopStream(): void {
    const stream = this.stream;
    this.stream = null;
    if (stream !== null) stopTracks(stream);
  }

  private discardRecorder(): void {
    const recorder = this.recorder;
    this.recorder = null;
    this.chunks = [];
    if (recorder !== null) {
      this.removeRecorderListeners(recorder);
      try {
        if (recorder.state !== "inactive") recorder.stop();
      } catch {
        // The recorder may already have failed; release the microphone below.
      }
    }
    this.stopStream();
  }

  private removeRecorderListeners(recorder: MediaRecorder): void {
    recorder.removeEventListener("dataavailable", this.handleData);
    recorder.removeEventListener("stop", this.handleRecorderStop);
    recorder.removeEventListener("error", this.handleRecorderError);
  }

  private notify(message: string): void {
    try {
      this.options.notify(message);
    } catch {
      // The pill still shows the error even if the toast layer is unavailable.
    }
  }
}
