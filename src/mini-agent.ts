import { h, icon, replace } from "./dom";
import { FloatingPanel } from "./floating-panel";
import {
  HermesClient,
  readLastSessionId,
  rememberLastSessionId,
  subscribeAgentSession,
  type HermesContentPart,
  type HermesMessage,
  type HermesSession,
} from "./hermes-client";

type Lang = "ru" | "en";

type Options = {
  lang: Lang;
  host: HTMLElement;
  client: HermesClient;
  notify: (message: string) => void;
  openMain: () => void;
  transcribe?: (audioBase64: string, mime: string) => Promise<TranscriptionResult>;
  captureScreen?: (mode: "full" | "region") => Promise<string | undefined>;
};

type TranscriptionResult = {
  ok: boolean;
  text?: string;
  error?: string;
};

type PendingAttachment = {
  id: string;
  name: string;
  kind: "image" | "text";
  dataUrl?: string;
  text?: string;
  size: number;
};

type StatusTone = "idle" | "busy" | "error" | "success" | "recording";

const TEXT_FILE = /\.(txt|md|markdown|json|jsonl|js|mjs|cjs|ts|tsx|jsx|css|html|htm|xml|yml|yaml|toml|ini|cfg|conf|sh|bash|zsh|py|rs|c|h|cpp|hpp|cs|java|kt|go|rb|php|sql|csv|tsv|log|diff|patch)$/i;

const TEXT: Record<Lang, Record<string, string>> = {
  ru: {
    title: "IAGENT",
    subtitle: "Помощник",
    newChat: "Новый чат",
    openMain: "Открыть основной агент",
    close: "Закрыть",
    pin: "Закрепить поверх окон",
    unpin: "Открепить",
    placeholder: "Сообщение агенту…",
    send: "Отправить",
    empty: "Спросите агента о чём угодно — или начните новый чат.",
    emptyTitle: "Чем помочь?",
    noThread: "Новый чат",
    thinking: "Печатает…",
    online: "На связи",
    offline: "Агент недоступен",
    offlineHint: "Служба агента не отвечает. Проверьте подключение и попробуйте снова.",
    start: "Запустить / Повторить",
    loading: "Загружаю…",
    requestFailed: "Не удалось выполнить запрос",
    errorTitle: "Ошибка",
    user: "Вы",
    assistant: "Агент",
    system: "Система",
    tool: "Инструмент",
    retry: "Повторить",
    noSessions: "Нет чатов",
    attach: "Прикрепить файл",
    attachHint: "изображения и текстовые файлы",
    screen: "Показать экран",
    region: "Скриншот области",
    voice: "Голосовой ввод",
    recording: "Идёт запись",
    recordingShort: "Запись",
    recordingHint: "нажмите, чтобы остановить",
    transcribing: "Распознаю речь…",
    transcribingShort: "Распознаю",
    capturing: "Делаю снимок экрана…",
    capturingShort: "Снимок",
    voiceFailed: "Не удалось распознать голос",
    micUnavailable: "Микрофон недоступен",
    screenshotFailed: "Не удалось сделать снимок экрана",
    attachmentUnsupported: "Можно прикрепить изображения и текстовые файлы",
    attachmentTooLarge: "Файл слишком большой",
    attachmentLimit: "Можно прикрепить не больше трёх изображений",
    attachmentFailed: "Не удалось прочитать файл",
    attachmentImage: "Изображение",
    removeAttachment: "Убрать вложение",
    screenshotName: "Снимок экрана",
    regionName: "Скриншот области",
    attachedFiles: "Вложения",
    filesShort: "файла",
    copy: "Копировать сообщение",
    copied: "Сообщение скопировано",
    copyFailed: "Не удалось скопировать",
    composerHint: "Enter — отправить · Shift+Enter — перенос строки",
    dropHint: "Отпустите файлы, чтобы прикрепить",
  },
  en: {
    title: "IAGENT",
    subtitle: "Assistant",
    newChat: "New chat",
    openMain: "Open the main agent",
    close: "Close",
    pin: "Pin above windows",
    unpin: "Unpin",
    placeholder: "Message the agent…",
    send: "Send",
    empty: "Ask the agent anything — or start a new chat.",
    emptyTitle: "How can I help?",
    noThread: "New chat",
    thinking: "Typing…",
    online: "Connected",
    offline: "Agent is offline",
    offlineHint: "The agent service is not responding. Check the connection and try again.",
    start: "Start / Retry",
    loading: "Loading…",
    requestFailed: "The request could not be completed",
    errorTitle: "Error",
    user: "You",
    assistant: "Assistant",
    system: "System",
    tool: "Tool",
    retry: "Retry",
    noSessions: "No chats",
    attach: "Attach a file",
    attachHint: "images and text files",
    screen: "Show the screen",
    region: "Capture a region",
    voice: "Voice input",
    recording: "Recording",
    recordingShort: "Recording",
    recordingHint: "click to stop",
    transcribing: "Transcribing…",
    transcribingShort: "Transcribing",
    capturing: "Capturing the screen…",
    capturingShort: "Capturing",
    voiceFailed: "Could not recognize the voice",
    micUnavailable: "Microphone is unavailable",
    screenshotFailed: "Could not capture the screen",
    attachmentUnsupported: "You can attach images and text files",
    attachmentTooLarge: "The file is too large",
    attachmentLimit: "You can attach up to three images",
    attachmentFailed: "Could not read the file",
    attachmentImage: "Image",
    removeAttachment: "Remove attachment",
    screenshotName: "Screen capture",
    regionName: "Region capture",
    attachedFiles: "Attachments",
    filesShort: "files",
    copy: "Copy message",
    copied: "Message copied",
    copyFailed: "Could not copy",
    composerHint: "Enter — send · Shift+Enter — new line",
    dropHint: "Drop files to attach",
  },
};

const COPY_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>';

let sourceCounter = 0;

export class MiniAgent {
  private readonly options: Options;
  private readonly text: any;
  private readonly source = `mini-${++sourceCounter}`;
  private readonly root: HTMLElement;
  private readonly select: HTMLSelectElement;
  private readonly messagesEl: HTMLElement;
  private readonly input: HTMLTextAreaElement;
  private readonly sendButton: HTMLButtonElement;
  private readonly statusEl: HTMLElement;
  private readonly statusTextEl: HTMLElement;
  private readonly presenceEl: HTMLElement;
  private readonly presenceTextEl: HTMLElement;
  private readonly errorEl: HTMLElement;
  private readonly attachmentsEl: HTMLElement;
  private readonly meterEl: HTMLElement;
  private readonly toastEl: HTMLElement;
  private readonly fileInput: HTMLInputElement;
  private readonly attachButton: HTMLButtonElement;
  private readonly screenButton: HTMLButtonElement;
  private readonly regionButton: HTMLButtonElement;
  private readonly micButton: HTMLButtonElement;
  private readonly floating: FloatingPanel;
  private readonly unsubscribe: () => void;
  private headerEl!: HTMLElement;
  private pinButton!: HTMLButtonElement;
  private pinned = false;
  private static readonly PIN_KEY = "infinityos.domicile.iagent.pinned";
  private sessions: HermesSession[] = [];
  private messages: HermesMessage[] = [];
  private attachments: PendingAttachment[] = [];
  private selectedId = "";
  private busy = false;
  private open = false;
  private recording = false;
  private transcribing = false;
  private captureMode: "full" | "region" | null = null;
  private recorder: MediaRecorder | null = null;
  private recorderStream: MediaStream | null = null;
  private audioChunks: Blob[] = [];
  private gatewayState: "checking" | "online" | "offline" = "checking";
  private recordingStarted = 0;
  private recordingTimer: number | null = null;
  private toastTimer: number | null = null;
  private toastHideTimer: number | null = null;
  private readonly outside = (event: PointerEvent): void => {
    if (this.pinned) return;
    const target = event.target;
    if (!(target instanceof Node)) return;
    if (!this.root.contains(target)) this.close();
  };
  private readonly escape = (event: KeyboardEvent): void => {
    if (this.pinned || event.key !== "Escape" || !this.open) return;
    event.preventDefault();
    this.close();
  };
  private readonly onInput = (): void => {
    this.autoGrow();
    this.updateComposerState();
  };
  private readonly onPaste = (event: ClipboardEvent): void => {
    const items = event.clipboardData?.items;
    if (items === undefined) return;
    const files: File[] = [];
    for (const item of Array.from(items)) {
      if (item.kind !== "file" || !item.type.startsWith("image/")) continue;
      const file = item.getAsFile();
      if (file !== null) files.push(file);
    }
    if (files.length === 0) return;
    event.preventDefault();
    void this.addFiles(files);
  };
  private readonly onDragEnter = (event: DragEvent): void => {
    if (!this.hasFiles(event)) return;
    event.preventDefault();
    this.root.classList.add("is-dropping");
  };
  private readonly onDragOver = (event: DragEvent): void => {
    if (!this.hasFiles(event)) return;
    event.preventDefault();
    if (event.dataTransfer !== null) event.dataTransfer.dropEffect = "copy";
  };
  private readonly onDragLeave = (event: DragEvent): void => {
    const related = event.relatedTarget;
    if (related instanceof Node && this.root.contains(related)) return;
    this.root.classList.remove("is-dropping");
  };
  private readonly onDrop = (event: DragEvent): void => {
    event.preventDefault();
    this.root.classList.remove("is-dropping");
    const files = event.dataTransfer?.files;
    if (files !== undefined && files.length > 0) void this.addFiles(files);
    this.input.focus();
  };

  constructor(options: Options) {
    this.options = options;
    this.text = TEXT[options.lang];
    try {
      this.pinned = localStorage.getItem(MiniAgent.PIN_KEY) === "1";
    } catch {
      this.pinned = false;
    }

    this.presenceTextEl = h("span", {
      class: "mini-agent-presence-text",
      text: this.text.loading,
    });
    this.presenceEl = h(
      "span",
      { class: "mini-agent-presence", dataset: { state: "checking" } },
      h("i", { class: "mini-agent-dot", attrs: { "aria-hidden": "true" } }),
      this.presenceTextEl,
    );
    this.statusTextEl = h("span", { class: "mini-agent-status-text", text: this.text.loading });
    this.statusEl = h(
      "div",
      { class: "mini-agent-status", dataset: { tone: "busy" }, attrs: { role: "status", "aria-live": "polite" } },
      this.statusTextEl,
    );
    this.select = h("select", {
      class: "mini-agent-select",
      attrs: { "aria-label": this.text.title },
      on: {
        change: () => {
          const id = this.select.value;
          if (id !== "") void this.selectSession(id);
        },
      },
    }) as HTMLSelectElement;
    this.messagesEl = h("div", { class: "mini-agent-messages", attrs: { role: "log", "aria-live": "polite" } });
    this.input = h("textarea", {
      class: "mini-agent-input",
      attrs: { rows: "1", placeholder: this.text.placeholder, spellcheck: "false" },
    }) as HTMLTextAreaElement;
    this.meterEl = h("span", { class: "mini-agent-meter", text: "0" });
    this.sendButton = h("button", {
      class: "primary-button mini-agent-send",
      attrs: { type: "submit", title: this.text.send, "aria-label": this.text.send },
    }) as HTMLButtonElement;
    this.sendButton.append(icon("arrowUp", 15));
    this.toastEl = h("div", {
      class: "mini-agent-toast",
      attrs: { hidden: "true", role: "status", "aria-live": "polite" },
    });
    this.errorEl = h("div", { class: "mini-agent-error", attrs: { hidden: "true" } });
    this.attachmentsEl = h("div", {
      class: "mini-agent-attachments",
      attrs: { hidden: "true", "aria-label": this.text.attachedFiles },
    });
    this.fileInput = document.createElement("input");
    this.fileInput.type = "file";
    this.fileInput.multiple = true;
    this.fileInput.hidden = true;
    this.fileInput.accept =
      "image/*,text/*,.md,.markdown,.json,.jsonl,.js,.mjs,.cjs,.ts,.tsx,.jsx,.css,.html,.htm,.xml,.yml,.yaml,.toml,.ini,.cfg,.conf,.sh,.bash,.zsh,.py,.rs,.c,.h,.cpp,.hpp,.cs,.java,.kt,.go,.rb,.php,.sql,.csv,.tsv,.log,.diff,.patch";
    this.fileInput.addEventListener("change", () => {
      void this.addFiles(this.fileInput.files);
      this.fileInput.value = "";
    });
    this.attachButton = this.toolButton("paperclip", this.text.attach, () => this.fileInput.click());
    this.attachButton.title = `${this.text.attach} (${this.text.attachHint})`;
    this.screenButton = this.toolButton("monitor", this.text.screen, () => void this.captureScreen("full"));
    this.regionButton = this.toolButton("crop", this.text.region, () => void this.captureScreen("region"));
    this.micButton = this.toolButton("mic", this.text.voice, () => void this.toggleVoice());

    this.root = this.build();
    this.root.addEventListener("dragenter", this.onDragEnter);
    this.root.addEventListener("dragover", this.onDragOver);
    this.root.addEventListener("dragleave", this.onDragLeave);
    this.root.addEventListener("drop", this.onDrop);
    this.input.addEventListener("input", this.onInput);
    this.input.addEventListener("paste", this.onPaste);
    this.floating = new FloatingPanel({
      element: this.root,
      handle: this.headerEl,
      host: this.options.host,
      storageKey: "infinityos.domicile.iagent.geometry",
      minWidth: 360,
      minHeight: 340,
    });
    this.unsubscribe = subscribeAgentSession((id, source) => {
      if (source === this.source || !this.open) return;
      void this.follow(id);
    });
    this.input.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" || event.shiftKey || event.isComposing) return;
      event.preventDefault();
      void this.send();
    });
    this.renderGateway();
    this.updateComposerState();
    this.applyPinned();
  }

  private toolButton(
    name: string,
    label: string,
    action: () => void,
  ): HTMLButtonElement {
    const button = h("button", {
      class: "mini-agent-tool mini-agent-action",
      attrs: { type: "button", title: label, "aria-label": label },
      on: { click: action },
    }) as HTMLButtonElement;
    button.append(icon(name, 15));
    return button;
  }

  get isOpen(): boolean {
    return this.open;
  }

  get isPinned(): boolean {
    return this.pinned;
  }

  private togglePin(): void {
    this.pinned = !this.pinned;
    try {
      localStorage.setItem(MiniAgent.PIN_KEY, this.pinned ? "1" : "0");
    } catch {
      // Persistence is optional.
    }
    this.applyPinned();
  }

  private applyPinned(): void {
    this.root.classList.toggle("is-pinned", this.pinned);
    this.root.style.zIndex = this.pinned ? "150" : "";
    if (this.pinButton !== undefined) {
      this.pinButton.classList.toggle("is-active", this.pinned);
      this.pinButton.setAttribute("aria-pressed", this.pinned ? "true" : "false");
      const label = this.pinned ? this.text.unpin : this.text.pin;
      this.pinButton.title = label;
      this.pinButton.setAttribute("aria-label", label);
      this.pinButton.replaceChildren(icon(this.pinned ? "pinOff" : "pin", 15));
    }
    if (this.open && this.pinned) {
      this.options.host.append(this.root);
    }
  }

  private build(): HTMLElement {
    const brand = h(
      "span",
      { class: "mini-agent-brand" },
      h("span", { class: "mini-agent-mark", attrs: { "aria-hidden": "true" } }, icon("infinity", 17)),
      h(
        "span",
        { class: "mini-agent-brand-copy" },
        h("b", { text: this.text.title }),
        h("small", { text: this.text.subtitle }),
      ),
    );
    const newButton = h("button", {
      class: "mini-agent-tool",
      attrs: { type: "button", title: this.text.newChat, "aria-label": this.text.newChat },
      on: { click: () => void this.newChat() },
    });
    newButton.append(icon("plus", 15));
    this.pinButton = h("button", {
      class: "mini-agent-tool mini-agent-pin",
      attrs: {
        type: "button",
        title: this.pinned ? this.text.unpin : this.text.pin,
        "aria-label": this.pinned ? this.text.unpin : this.text.pin,
        "aria-pressed": this.pinned ? "true" : "false",
      },
      on: { click: () => this.togglePin() },
    }) as HTMLButtonElement;
    this.pinButton.append(icon(this.pinned ? "pinOff" : "pin", 15));
    const mainButton = h("button", {
      class: "mini-agent-tool",
      attrs: { type: "button", title: this.text.openMain, "aria-label": this.text.openMain },
      on: {
        click: () => {
          this.close();
          this.options.openMain();
        },
      },
    });
    mainButton.append(icon("maximize", 14));
    const closeButton = h("button", {
      class: "mini-agent-tool",
      attrs: { type: "button", title: this.text.close, "aria-label": this.text.close },
      on: { click: () => this.close() },
    });
    closeButton.append(icon("close", 15));

    const header = h(
      "header",
      { class: "mini-agent-head" },
      h(
        "div",
        { class: "mini-agent-head-top" },
        brand,
        this.presenceEl,
        h(
          "span",
          { class: "mini-agent-head-tools" },
          newButton,
          this.pinButton,
          mainButton,
          closeButton,
        ),
      ),
      h(
        "div",
        { class: "mini-agent-head-session" },
        h(
          "span",
          { class: "mini-agent-select-wrap" },
          this.select,
          icon("chevronDown", 12),
        ),
      ),
    );
    this.headerEl = header;

    const actions = h(
      "div",
      { class: "mini-agent-actions" },
      this.attachButton,
      this.screenButton,
      this.regionButton,
      this.micButton,
    );
    const composeBar = h(
      "div",
      { class: "mini-agent-compose-bar" },
      actions,
      h("span", { class: "mini-agent-hint", text: this.text.composerHint }),
      this.meterEl,
      this.sendButton,
    );
    const inputShell = h("div", { class: "mini-agent-input-shell" }, this.input, composeBar);
    const composer = h(
      "form",
      {
        class: "mini-agent-composer",
        on: {
          submit: (event) => {
            event.preventDefault();
            void this.send();
          },
        },
      },
      this.attachmentsEl,
      inputShell,
    );
    const drop = h(
      "div",
      { class: "mini-agent-drop", attrs: { "aria-hidden": "true" } },
      h("span", { class: "mini-agent-empty-mark" }, icon("paperclip", 20)),
      h("b", { text: this.text.dropHint }),
      h("small", { text: this.text.attachHint }),
    );
    return h(
      "section",
      { class: "mini-agent", attrs: { role: "dialog", "aria-label": this.text.title } },
      header,
      this.errorEl,
      this.messagesEl,
      composer,
      this.statusEl,
      this.toastEl,
      drop,
      this.fileInput,
    );
  }

  async toggle(): Promise<void> {
    if (this.open) {
      this.close();
      return;
    }
    await this.show();
  }

  async show(): Promise<void> {
    if (this.open) {
      this.input.focus();
      return;
    }
    this.open = true;
    this.options.host.append(this.root);
    this.floating.prepare();
    document.addEventListener("pointerdown", this.outside, true);
    document.addEventListener("keydown", this.escape);
    this.input.focus();
    await this.load();
  }

  close(): void {
    if (!this.open) return;
    this.open = false;
    this.stopVoice(true);
    this.clearToast();
    this.root.classList.remove("is-dropping");
    this.root.remove();
    document.removeEventListener("pointerdown", this.outside, true);
    document.removeEventListener("keydown", this.escape);
  }

  private async load(): Promise<void> {
    this.gatewayState = "checking";
    this.renderGateway();
    this.setError("");
    this.setStatus(this.text.loading, "busy");
    const ready = await this.options.client.ensureGateway();
    if (!ready.ok) {
      this.gatewayState = "offline";
      this.renderGateway();
      this.setError("");
      this.setStatus(this.text.offline, "error");
      this.sessions = [];
      this.renderSelect();
      this.messages = [];
      this.renderMessages();
      return;
    }
    this.gatewayState = "online";
    this.renderGateway();
    const result = await this.options.client.listSessions();
    if (!result.ok) {
      this.gatewayState = result.offline === true ? "offline" : this.gatewayState;
      this.renderGateway();
      if (result.offline === true) this.setError("");
      else this.setError(this.text.requestFailed, result.error);
      this.setStatus(result.offline === true ? this.text.offline : this.text.requestFailed, "error");
      this.sessions = [];
      this.renderSelect();
      this.messages = [];
      this.renderMessages();
      return;
    }
    this.sessions = result.value;
    const remembered = readLastSessionId();
    const candidate =
      [this.selectedId, remembered, this.sessions[0]?.id ?? ""].find(
        (id) => id !== "" && this.sessions.some((session) => session.id === id),
      ) ?? "";
    this.selectedId = candidate;
    this.renderSelect();
    if (this.selectedId !== "") {
      rememberLastSessionId(this.selectedId, this.source);
      await this.loadMessages();
    } else {
      this.messages = [];
      this.renderMessages();
      this.setStatus(this.text.empty, "idle");
    }
  }

  private async follow(id: string): Promise<void> {
    const result = await this.options.client.listSessions();
    if (!result.ok) return;
    this.sessions = result.value;
    if (id !== "" && this.sessions.some((session) => session.id === id)) {
      this.selectedId = id;
    } else if (!this.sessions.some((session) => session.id === this.selectedId)) {
      this.selectedId = this.sessions[0]?.id ?? "";
    }
    this.renderSelect();
    if (this.selectedId !== "") await this.loadMessages();
    else this.renderMessages();
  }

  private async loadMessages(): Promise<void> {
    const id = this.selectedId;
    if (id === "") return;
    this.setStatus(this.text.loading, "busy");
    const result = await this.options.client.messages(id);
    if (this.selectedId !== id || !this.open) return;
    if (!result.ok) {
      if (result.offline === true) {
        this.gatewayState = "offline";
        this.renderGateway();
        this.setError("");
      } else {
        this.setError(this.text.requestFailed, result.error);
      }
      this.setStatus(result.offline === true ? this.text.offline : this.text.requestFailed, "error");
      return;
    }
    this.setError("");
    this.messages = result.value;
    this.renderMessages();
    this.setStatus(this.text.online, "idle");
  }

  private async newChat(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    this.setBusy(true);
    try {
      const ready = await this.options.client.ensureGateway();
      if (!ready.ok) {
        this.gatewayState = "offline";
        this.renderGateway();
        this.setError("");
        this.setStatus(this.text.offline, "error");
        return;
      }
      this.gatewayState = "online";
      this.renderGateway();
      const stamp = new Date().toLocaleTimeString(this.options.lang === "ru" ? "ru-RU" : "en-US", {
        hour: "2-digit",
        minute: "2-digit",
      });
      const result = await this.options.client.createSession(`${this.text.newChat} · ${stamp}`);
      if (!result.ok) {
        this.setError(this.text.requestFailed, result.error);
        this.setStatus(this.text.requestFailed, "error");
        return;
      }
      this.sessions = [result.value, ...this.sessions.filter((session) => session.id !== result.value.id)];
      this.selectedId = result.value.id;
      this.messages = [];
      rememberLastSessionId(this.selectedId, this.source);
      this.renderSelect();
      this.setError("");
      this.renderMessages();
      this.setStatus(this.text.online, "idle");
      this.input.focus();
    } finally {
      this.busy = false;
      this.setBusy(false);
    }
  }

  private async selectSession(id: string): Promise<void> {
    if (id === "" || this.busy) {
      this.renderSelect();
      return;
    }
    this.selectedId = id;
    rememberLastSessionId(id, this.source);
    this.renderSelect();
    this.input.focus();
    await this.loadMessages();
  }

  private async addFiles(files: FileList | File[] | null): Promise<void> {
    if (files === null || files.length === 0) return;
    for (const file of Array.from(files)) {
      if (file.type.startsWith("image/")) {
        if (this.attachments.filter((item) => item.kind === "image").length >= 3) {
          this.options.notify(this.text.attachmentLimit);
          continue;
        }
        if (file.size > 12 * 1024 * 1024) {
          this.options.notify(`${this.text.attachmentTooLarge}: ${file.name}`);
          continue;
        }
        try {
          const dataUrl = await this.readImageDataUrl(file);
          this.attachments.push({
            id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
            name: file.name,
            kind: "image",
            dataUrl,
            size: file.size,
          });
        } catch {
          this.options.notify(`${this.text.attachmentFailed}: ${file.name}`);
        }
        continue;
      }
      if (file.type.startsWith("text/") || TEXT_FILE.test(file.name)) {
        if (file.size > 128 * 1024) {
          this.options.notify(`${this.text.attachmentTooLarge}: ${file.name}`);
          continue;
        }
        try {
          const text = await this.readText(file);
          this.attachments.push({
            id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
            name: file.name,
            kind: "text",
            text,
            size: file.size,
          });
        } catch {
          this.options.notify(`${this.text.attachmentFailed}: ${file.name}`);
        }
        continue;
      }
      this.options.notify(`${this.text.attachmentUnsupported}: ${file.name}`);
    }
    this.renderAttachments();
  }

  /**
   * Shrink a raster image to a vision-friendly JPEG. Hermes carries images as
   * data URLs inside the chat JSON, and the shell passes that JSON through a
   * command argument, so full-size phone photos must not go through as-is.
   */
  private async readImageDataUrl(file: File): Promise<string> {
    if (file.type === "image/svg+xml" || file.size <= 600 * 1024) {
      return this.readDataUrl(file);
    }
    const objectUrl = URL.createObjectURL(file);
    try {
      const image = await new Promise<HTMLImageElement>((resolve, reject) => {
        const element = new Image();
        element.onload = () => resolve(element);
        element.onerror = () => reject(new Error("image decode failed"));
        element.src = objectUrl;
      });
      const scale = Math.min(1, 1280 / Math.max(image.naturalWidth, image.naturalHeight));
      if (!Number.isFinite(scale) || scale <= 0) return this.readDataUrl(file);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext("2d");
      if (context === null) return this.readDataUrl(file);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/jpeg", 0.8);
    } catch {
      return this.readDataUrl(file);
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  private readDataUrl(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ""));
      reader.onerror = () => reject(reader.error ?? new Error("read failed"));
      reader.readAsDataURL(file);
    });
  }

  private readText(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ""));
      reader.onerror = () => reject(reader.error ?? new Error("read failed"));
      reader.readAsText(file);
    });
  }

  private formatSize(bytes: number): string {
    if (!Number.isFinite(bytes) || bytes <= 0) return "";
    if (bytes < 1024) return `${Math.round(bytes)} B`;
    const kb = bytes / 1024;
    if (kb < 1024) return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
    return `${(kb / 1024).toFixed(1)} MB`;
  }

  private renderAttachments(): void {
    if (this.attachments.length === 0) {
      this.attachmentsEl.hidden = true;
      replace(this.attachmentsEl);
      this.updateComposerState();
      return;
    }
    this.attachmentsEl.hidden = false;
    replace(
      this.attachmentsEl,
      ...this.attachments.map((attachment) => {
        const remove = h("button", {
          class: "mini-agent-attachment-remove",
          attrs: {
            type: "button",
            title: this.text.removeAttachment,
            "aria-label": this.text.removeAttachment,
          },
          on: {
            click: () => {
              this.attachments = this.attachments.filter((item) => item.id !== attachment.id);
              this.renderAttachments();
            },
          },
        });
        remove.append(icon("close", 10));
        const size = this.formatSize(attachment.size);
        return h(
          "span",
          { class: "mini-agent-attachment", attrs: { title: attachment.name } },
          attachment.kind === "image" && attachment.dataUrl !== undefined
            ? h("img", { attrs: { src: attachment.dataUrl, alt: "" } })
            : h("span", { class: "mini-agent-attachment-icon" }, icon("file", 13)),
          h(
            "span",
            { class: "mini-agent-attachment-copy" },
            h("span", { class: "mini-agent-attachment-name", text: attachment.name }),
            size === "" ? null : h("small", { class: "mini-agent-attachment-size", text: size }),
          ),
          remove,
        );
      }),
    );
    this.updateComposerState();
  }

  private async captureScreen(mode: "full" | "region"): Promise<void> {
    if (this.captureMode !== null) return;
    if (this.options.captureScreen === undefined) {
      this.options.notify(this.text.screenshotFailed);
      this.setStatus(this.text.screenshotFailed, "error");
      return;
    }
    let failed = false;
    this.captureMode = mode;
    this.screenButton.disabled = true;
    this.regionButton.disabled = true;
    this.screenButton.classList.toggle("busy", mode === "full");
    this.regionButton.classList.toggle("busy", mode === "region");
    this.screenButton.setAttribute("aria-busy", String(mode === "full"));
    this.regionButton.setAttribute("aria-busy", String(mode === "region"));
    this.setStatus(this.text.capturing, "busy");
    this.renderPresence();
    try {
      const dataUrl = await this.options.captureScreen(mode);
      if (dataUrl === undefined || dataUrl === "") {
        failed = true;
        this.options.notify(this.text.screenshotFailed);
        return;
      }
      const stamp = new Date().toLocaleTimeString(this.options.lang === "ru" ? "ru-RU" : "en-US", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
      this.attachments.push({
        id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
        name: `${mode === "full" ? this.text.screenshotName : this.text.regionName} ${stamp}.jpg`,
        kind: "image",
        dataUrl,
        size: dataUrl.length,
      });
      this.renderAttachments();
      this.input.focus();
    } catch {
      failed = true;
      this.options.notify(this.text.screenshotFailed);
    } finally {
      this.captureMode = null;
      this.screenButton.disabled = this.busy;
      this.regionButton.disabled = this.busy;
      this.screenButton.classList.remove("busy");
      this.regionButton.classList.remove("busy");
      this.screenButton.setAttribute("aria-busy", "false");
      this.regionButton.setAttribute("aria-busy", "false");
      this.renderPresence();
      if (!this.busy && !this.recording && !this.transcribing) {
        if (failed) this.setStatus(this.text.screenshotFailed, "error");
        else this.idleStatus();
      }
    }
  }

  private async toggleVoice(): Promise<void> {
    if (this.transcribing || this.busy) return;
    if (this.recording) {
      this.recorder?.stop();
      return;
    }
    if (
      typeof MediaRecorder === "undefined" ||
      navigator.mediaDevices?.getUserMedia === undefined
    ) {
      this.options.notify(this.text.micUnavailable);
      this.setStatus(this.text.micUnavailable, "error");
      return;
    }
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      // The panel may have been closed while the permission prompt was open.
      if (!this.open) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const candidates = [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/ogg;codecs=opus",
        "audio/ogg",
      ];
      const mime = candidates.find((type) => MediaRecorder.isTypeSupported(type)) ?? "";
      const recorder = mime === "" ? new MediaRecorder(stream) : new MediaRecorder(stream, { mimeType: mime });
      this.recorder = recorder;
      this.recorderStream = stream;
      this.audioChunks = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) this.audioChunks.push(event.data);
      };
      recorder.onstop = () => {
        void this.finishVoice(recorder.mimeType || mime || "audio/webm");
      };
      recorder.start();
      this.recording = true;
      this.micButton.classList.add("recording");
      this.micButton.setAttribute("aria-pressed", "true");
      this.micButton.replaceChildren(icon("stop", 13));
      this.startRecordingTimer();
      this.renderPresence();
    } catch {
      stream?.getTracks().forEach((track) => track.stop());
      this.options.notify(this.text.micUnavailable);
      this.setStatus(this.text.micUnavailable, "error");
    }
  }

  private startRecordingTimer(): void {
    this.stopRecordingTimer();
    this.recordingStarted = Date.now();
    const tick = (): void => {
      const elapsed = Math.max(0, Math.floor((Date.now() - this.recordingStarted) / 1000));
      const minutes = Math.floor(elapsed / 60);
      const seconds = String(elapsed % 60).padStart(2, "0");
      this.setStatus(`${this.text.recording} · ${minutes}:${seconds} · ${this.text.recordingHint}`, "recording");
    };
    tick();
    this.recordingTimer = window.setInterval(tick, 500);
  }

  private stopRecordingTimer(): void {
    if (this.recordingTimer !== null) {
      window.clearInterval(this.recordingTimer);
      this.recordingTimer = null;
    }
  }

  private stopVoice(silent = false): void {
    const recorder = this.recorder;
    if (recorder !== null && recorder.state !== "inactive") {
      if (silent) recorder.onstop = null;
      try {
        recorder.stop();
      } catch {
        // Already stopped.
      }
    }
    this.stopRecordingTimer();
    this.recorder = null;
    this.recorderStream?.getTracks().forEach((track) => track.stop());
    this.recorderStream = null;
    this.audioChunks = [];
    this.recording = false;
    this.micButton.classList.remove("recording", "busy");
    this.micButton.removeAttribute("aria-pressed");
    this.micButton.removeAttribute("aria-busy");
    this.micButton.replaceChildren(icon("mic", 15));
    this.renderPresence();
  }

  private async finishVoice(mime: string): Promise<void> {
    const blob = new Blob(this.audioChunks, { type: mime });
    this.stopRecordingTimer();
    this.recorder = null;
    this.recorderStream?.getTracks().forEach((track) => track.stop());
    this.recorderStream = null;
    this.audioChunks = [];
    this.recording = false;
    this.micButton.classList.remove("recording");
    this.micButton.removeAttribute("aria-pressed");
    this.micButton.replaceChildren(icon("mic", 15));
    if (blob.size === 0) {
      this.options.notify(this.text.voiceFailed);
      this.setStatus(this.text.voiceFailed, "error");
      this.renderPresence();
      return;
    }
    if (this.options.transcribe === undefined) {
      this.options.notify(this.text.voiceFailed);
      this.setStatus(this.text.voiceFailed, "error");
      this.renderPresence();
      return;
    }
    let failed = false;
    this.transcribing = true;
    this.micButton.disabled = true;
    this.micButton.classList.add("busy");
    this.micButton.setAttribute("aria-busy", "true");
    this.setStatus(this.text.transcribing, "busy");
    this.renderPresence();
    try {
      const audio = await this.blobBase64(blob);
      const result = await this.options.transcribe(audio, mime);
      const text = result.text?.trim() ?? "";
      if (!result.ok || text === "") {
        failed = true;
        this.options.notify(this.text.voiceFailed);
        return;
      }
      const current = this.input.value.trim();
      this.input.value = current === "" ? text : `${current} ${text}`;
      this.autoGrow();
      this.updateComposerState();
      this.input.focus();
      this.input.setSelectionRange(this.input.value.length, this.input.value.length);
    } catch {
      failed = true;
      this.options.notify(this.text.voiceFailed);
    } finally {
      this.transcribing = false;
      this.micButton.disabled = false;
      this.micButton.classList.remove("busy");
      this.micButton.removeAttribute("aria-busy");
      this.renderPresence();
      if (this.open) {
        if (failed) this.setStatus(this.text.voiceFailed, "error");
        else this.idleStatus();
      }
    }
  }

  private blobBase64(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const value = String(reader.result ?? "");
        const comma = value.indexOf(",");
        resolve(comma >= 0 ? value.slice(comma + 1) : value);
      };
      reader.onerror = () => reject(reader.error ?? new Error("read failed"));
      reader.readAsDataURL(blob);
    });
  }

  private async send(): Promise<void> {
    const prompt = this.input.value.trim();
    if ((prompt === "" && this.attachments.length === 0) || this.busy) return;
    if (this.selectedId === "") {
      await this.newChat();
      if (this.selectedId === "") {
        this.options.notify(this.text.offline);
        return;
      }
    }
    const id = this.selectedId;
    const images = this.attachments.filter((attachment) => attachment.kind === "image");
    const textFiles = this.attachments.filter((attachment) => attachment.kind === "text");
    let composed = prompt;
    for (const file of textFiles) {
      composed += `${composed === "" ? "" : "\n\n"}--- ${file.name} ---\n${file.text ?? ""}`;
    }
    if (composed.trim() === "" && images.length > 0) composed = this.text.attachmentImage;
    const display = [prompt, ...this.attachments.map((attachment) => `[${attachment.name}]`)]
      .filter((part) => part !== "")
      .join("\n");
    const content: string | HermesContentPart[] =
      images.length === 0
        ? composed
        : [
            { type: "text", text: composed },
            ...images.map(
              (image): HermesContentPart => ({
                type: "image_url",
                image_url: { url: image.dataUrl ?? "" },
              }),
            ),
          ];
    const pending = this.attachments;
    this.attachments = [];
    this.renderAttachments();
    this.busy = true;
    this.setBusy(true);
    this.input.value = "";
    this.autoGrow();
    this.updateComposerState();
    const userMessage: HermesMessage = {
      role: "user",
      content: display,
      createdAt: new Date().toISOString(),
    };
    this.messages.push(userMessage);
    this.renderMessages();
    this.setStatus(this.text.thinking, "busy");
    try {
      const result = await this.options.client.chat(id, content);
      if (!result.ok) {
        this.attachments = pending;
        this.renderAttachments();
        if (this.messages[this.messages.length - 1] === userMessage) {
          this.messages.pop();
          this.renderMessages();
        }
        if (this.input.value.trim() === "") {
          this.input.value = prompt;
          this.autoGrow();
          this.updateComposerState();
        }
        if (result.offline === true) {
          this.gatewayState = "offline";
          this.renderGateway();
          this.setError("");
          this.setStatus(this.text.offline, "error");
        } else {
          this.setError(this.text.requestFailed, result.error);
          this.setStatus(this.text.requestFailed, "error");
        }
        return;
      }
      this.messages.push({
        role: "assistant",
        content: result.value,
        createdAt: new Date().toISOString(),
      });
      this.renderMessages();
      const history = await this.options.client.messages(id);
      if (history.ok && this.selectedId === id) {
        this.messages = history.value;
        this.renderMessages();
      }
      const sessions = await this.options.client.listSessions();
      if (sessions.ok) {
        this.sessions = sessions.value;
        this.renderSelect();
      }
      this.setStatus(this.text.online, "idle");
    } finally {
      this.busy = false;
      this.setBusy(false);
      if (this.open) this.input.focus();
    }
  }

  private autoGrow(): void {
    const element = this.input;
    element.style.height = "auto";
    element.style.height = `${Math.min(element.scrollHeight, 132)}px`;
  }

  private updateComposerState(): void {
    const hasContent = this.input.value.trim() !== "" || this.attachments.length > 0;
    this.sendButton.disabled = this.busy || !hasContent;
    this.meterEl.textContent =
      this.attachments.length === 0
        ? String(this.input.value.length)
        : `${this.input.value.length} · +${this.attachments.length}`;
  }

  private renderSelect(): void {
    if (this.sessions.length === 0) {
      replace(this.select, h("option", { attrs: { value: "" }, text: this.text.noThread }));
      this.select.value = "";
      this.select.disabled = true;
      this.select.title = "";
      return;
    }
    const sorted = this.sessions.slice().sort((left, right) => {
      if (left.pinned !== right.pinned) return left.pinned ? -1 : 1;
      return Date.parse(right.updatedAt ?? right.createdAt ?? "") - Date.parse(left.updatedAt ?? left.createdAt ?? "") || 0;
    });
    replace(
      this.select,
      ...sorted.map((session) =>
        h("option", {
          attrs: { value: session.id },
          text: `${session.pinned ? "★ " : ""}${session.title}`,
        }),
      ),
    );
    this.select.disabled = false;
    this.select.value = this.selectedId;
    const selected = sorted.find((session) => session.id === this.selectedId);
    this.select.title = selected?.title ?? "";
  }

  private renderMessages(): void {
    const nearBottom =
      this.messagesEl.scrollHeight - this.messagesEl.scrollTop - this.messagesEl.clientHeight < 60;
    if (this.messages.length === 0) {
      replace(this.messagesEl, this.renderState());
      return;
    }
    const lastIndex = this.messages.length - 1;
    replace(
      this.messagesEl,
      ...this.messages.map((message, index) => this.messageNode(message, index === lastIndex)),
    );
    if (nearBottom || this.messages.length <= 1) {
      this.messagesEl.scrollTop = this.messagesEl.scrollHeight;
    }
  }

  private renderState(): HTMLElement {
    if (this.gatewayState === "checking") {
      return h(
        "div",
        { class: "mini-agent-empty", dataset: { state: "loading" } },
        h("span", { class: "mini-agent-spinner", attrs: { "aria-hidden": "true" } }),
        h("h3", { text: this.text.loading }),
      );
    }
    if (this.gatewayState === "offline") {
      const retry = h("button", {
        class: "mini-agent-state-action primary-button",
        attrs: { type: "button" },
        on: { click: () => void this.retry() },
      });
      retry.append(icon("refresh", 14), h("span", { text: this.text.retry }));
      const main = h("button", {
        class: "mini-agent-state-action secondary-button",
        attrs: { type: "button" },
        on: {
          click: () => {
            this.close();
            this.options.openMain();
          },
        },
      });
      main.append(h("span", { text: this.text.openMain }));
      return h(
        "div",
        { class: "mini-agent-empty", dataset: { state: "offline" } },
        h("span", { class: "mini-agent-empty-mark" }, icon("warning", 22)),
        h("h3", { text: this.text.offline }),
        h("p", { text: this.text.offlineHint }),
        h("div", { class: "mini-agent-empty-actions" }, retry, main),
      );
    }
    const start = h("button", {
      class: "mini-agent-state-action primary-button",
      attrs: { type: "button" },
      on: { click: () => void this.newChat() },
    });
    start.append(icon("plus", 14), h("span", { text: this.text.newChat }));
    return h(
      "div",
      { class: "mini-agent-empty", dataset: { state: "empty" } },
      h("span", { class: "mini-agent-empty-mark" }, icon("infinity", 22)),
      h("h3", { text: this.text.emptyTitle }),
      h("p", { text: this.text.empty }),
      h("div", { class: "mini-agent-empty-actions" }, start),
    );
  }

  private messageNode(message: HermesMessage, fresh: boolean): HTMLElement {
    const label =
      message.role === "user"
        ? this.text.user
        : message.role === "assistant"
          ? this.text.assistant
          : message.role === "tool"
            ? this.text.tool
            : this.text.system;
    const markName =
      message.role === "user"
        ? "user"
        : message.role === "assistant"
          ? "infinity"
          : message.role === "tool"
            ? "terminal"
            : "info";
    const time = this.messageTime(message.createdAt);
    const copy = h("button", {
      class: "mini-agent-copy",
      attrs: { type: "button", title: this.text.copy, "aria-label": this.text.copy },
      on: { click: () => void this.copyMessage(message, copy) },
    }) as HTMLButtonElement;
    copy.append(h("span", { class: "ico", html: COPY_ICON, style: { width: "12px", height: "12px" } }));
    return h(
      "article",
      {
        class: `mini-agent-message ${message.role}${fresh ? " fresh" : ""}`,
        dataset: { role: message.role },
      },
      h("span", { class: "mini-agent-msg-mark", attrs: { "aria-hidden": "true" } }, icon(markName, 13)),
      h(
        "div",
        { class: "mini-agent-msg-main" },
        h(
          "div",
          { class: "mini-agent-msg-meta" },
          h("span", { class: "mini-agent-role", text: label }),
          time === ""
            ? null
            : h("time", {
                class: "mini-agent-time",
                text: time,
                attrs: message.createdAt === undefined ? {} : { datetime: message.createdAt },
              }),
          copy,
        ),
        this.richContent(message.content),
      ),
    );
  }

  private richContent(content: string): HTMLElement {
    const root = h("div", { class: "mini-agent-text" });
    const fence = /```([^\n`]*)\r?\n?([\s\S]*?)```/g;
    let last = 0;
    let match: RegExpExecArray | null = fence.exec(content);
    while (match !== null) {
      const before = content.slice(last, match.index);
      if (before !== "") root.append(this.inlineChunk(before));
      const language = (match[1] ?? "").trim();
      const pre = h("pre", {
        class: "mini-agent-code",
        dataset: language === "" ? {} : { language },
      });
      pre.append(h("code", { text: match[2] ?? "" }));
      root.append(pre);
      last = fence.lastIndex;
      match = fence.exec(content);
    }
    if (last < content.length) root.append(this.inlineChunk(content.slice(last)));
    if (root.childNodes.length === 0 && content !== "") {
      root.append(document.createTextNode(content));
    }
    return root;
  }

  private inlineChunk(value: string): HTMLElement {
    const chunk = h("span", { class: "mini-agent-text-chunk" });
    const parts = value.split(/(`[^`\n]+`)/g);
    for (const part of parts) {
      if (part === "") continue;
      if (part.length > 2 && part.startsWith("`") && part.endsWith("`")) {
        chunk.append(h("code", { text: part.slice(1, -1) }));
      } else {
        chunk.append(document.createTextNode(part));
      }
    }
    return chunk;
  }

  private async copyMessage(message: HermesMessage, button: HTMLButtonElement): Promise<void> {
    try {
      if (navigator.clipboard === undefined) throw new Error("clipboard unavailable");
      await navigator.clipboard.writeText(message.content);
      button.classList.add("copied");
      button.replaceChildren(icon("check", 12));
      this.showToast(this.text.copied);
      window.setTimeout(() => {
        button.classList.remove("copied");
        button.replaceChildren(h("span", { class: "ico", html: COPY_ICON, style: { width: "12px", height: "12px" } }));
      }, 1400);
    } catch {
      this.showToast(this.text.copyFailed);
    }
  }

  private showToast(message: string): void {
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    if (this.toastHideTimer !== null) window.clearTimeout(this.toastHideTimer);
    this.toastEl.textContent = message;
    this.toastEl.hidden = false;
    this.toastEl.classList.remove("show");
    void this.toastEl.offsetWidth;
    this.toastEl.classList.add("show");
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.remove("show");
      this.toastTimer = null;
      this.toastHideTimer = window.setTimeout(() => {
        this.toastEl.hidden = true;
        this.toastHideTimer = null;
      }, 200);
    }, 1600);
  }

  private clearToast(): void {
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    if (this.toastHideTimer !== null) {
      window.clearTimeout(this.toastHideTimer);
      this.toastHideTimer = null;
    }
    this.toastEl.classList.remove("show");
    this.toastEl.hidden = true;
  }

  private messageTime(value: string | undefined): string {
    if (value === undefined) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleTimeString(this.options.lang === "ru" ? "ru-RU" : "en-US", {
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  private renderGateway(): void {
    this.root.dataset.gateway = this.gatewayState;
    this.renderPresence();
    if (this.messages.length === 0 && this.open) this.renderMessages();
  }

  private renderPresence(): void {
    let state = "online";
    let label = this.text.online;
    if (this.recording) {
      state = "recording";
      label = this.text.recordingShort;
    } else if (this.transcribing) {
      state = "busy";
      label = this.text.transcribingShort;
    } else if (this.captureMode !== null) {
      state = "busy";
      label = this.text.capturingShort;
    } else if (this.gatewayState === "checking") {
      state = "checking";
      label = this.text.loading;
    } else if (this.gatewayState === "offline") {
      state = "offline";
      label = this.text.offline;
    }
    this.presenceEl.dataset.state = state;
    this.presenceTextEl.textContent = label;
    const activity = this.recording
      ? "recording"
      : this.transcribing
        ? "transcribing"
        : this.captureMode !== null
          ? "capturing"
          : "";
    if (activity === "") delete this.root.dataset.activity;
    else this.root.dataset.activity = activity;
  }

  private idleStatus(): void {
    if (this.gatewayState === "offline") this.setStatus(this.text.offline, "error");
    else if (this.messages.length === 0) this.setStatus(this.text.empty, "idle");
    else this.setStatus(this.text.online, "idle");
  }

  private setStatus(text: string, tone: StatusTone = "idle"): void {
    this.statusTextEl.textContent = text;
    this.statusEl.dataset.tone = tone;
  }

  private setError(message: string, detail = ""): void {
    if (message === "") {
      this.errorEl.hidden = true;
      replace(this.errorEl);
      return;
    }
    this.errorEl.hidden = false;
    const retry = h("button", {
      class: "text-button",
      text: this.text.retry,
      attrs: { type: "button" },
      on: { click: () => void this.retry() },
    });
    replace(
      this.errorEl,
      icon("warning", 14),
      h(
        "div",
        { class: "mini-agent-error-copy" },
        h("b", { text: this.text.errorTitle }),
        h("span", { text: message, attrs: detail === "" ? {} : { title: detail } }),
      ),
      retry,
    );
  }

  private async retry(): Promise<void> {
    this.setError("");
    this.gatewayState = "checking";
    this.renderGateway();
    this.setStatus(this.text.loading, "busy");
    const ready = await this.options.client.retryGateway();
    if (!ready.ok) {
      this.gatewayState = "offline";
      this.renderGateway();
      this.setError("");
      this.setStatus(this.text.offline, "error");
      return;
    }
    this.gatewayState = "online";
    this.renderGateway();
    await this.load();
  }

  private setBusy(value: boolean): void {
    this.input.disabled = value;
    this.attachButton.disabled = value;
    this.screenButton.disabled = value || this.captureMode !== null;
    this.regionButton.disabled = value || this.captureMode !== null;
    this.micButton.disabled = value || this.transcribing;
    this.root.classList.toggle("is-busy", value);
    this.updateComposerState();
  }

  private hasFiles(event: DragEvent): boolean {
    const types = event.dataTransfer?.types;
    return types !== undefined && Array.from(types).includes("Files");
  }
}
