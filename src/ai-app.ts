import { h, icon, replace } from "./dom";
import {
  HermesClient,
  forgetLastSessionId,
  readLastSessionId,
  rememberLastSessionId,
  subscribeAgentSession,
  type HermesMessage,
  type HermesSession,
} from "./hermes-client";

type Lang = "ru" | "en";

type ConfirmOptions = {
  title: string;
  message: string;
  detail?: string;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
};

type Options = {
  lang: Lang;
  run: (argv: string[]) => Promise<string>;
  notify: (message: string) => void;
  close: () => void;
  client?: HermesClient;
  confirm?: (options: ConfirmOptions) => Promise<boolean>;
};

const TEXT: Record<Lang, Record<string, string>> = {
  ru: {
    title: "Hermes",
    subtitle: "Локальный агент",
    online: "На связи",
    offline: "Недоступен",
    checking: "Подключение…",
    startHermes: "Запустить Hermes / Повторить",
    newChat: "Новый чат",
    newChatTitle: "Новый чат",
    search: "Поиск по чатам…",
    sessions: "Чаты",
    noSessions: "Пока нет чатов",
    noMatches: "Ничего не найдено",
    noThread: "Выберите чат",
    empty: "Начните диалог с Hermes.",
    placeholder: "Спросите Hermes…",
    send: "Отправить",
    thinking: "Hermes печатает…",
    loading: "Загружаю…",
    messageUnit: "сообщ.",
    delete: "Удалить",
    deleteTitle: "Удалить чат?",
    deleteMessage: "Диалог и его история будут удалены без возможности отмены.",
    pin: "Закрепить",
    unpin: "Открепить",
    cancel: "Отмена",
    requestFailed: "Не удалось получить ответ",
    gatewayDown: "Hermes недоступен. Запустите шлюз и повторите.",
    noSession: "Сначала создайте чат.",
    deleted: "Чат удалён",
    user: "Вы",
    assistant: "Hermes",
    system: "Система",
    tool: "Инструмент",
    retry: "Повторить",
    refresh: "Обновить",
  },
  en: {
    title: "Hermes",
    subtitle: "Local agent",
    online: "Connected",
    offline: "Offline",
    checking: "Connecting…",
    startHermes: "Start Hermes / Retry",
    newChat: "New chat",
    newChatTitle: "New chat",
    search: "Search chats…",
    sessions: "Chats",
    noSessions: "No chats yet",
    noMatches: "Nothing found",
    noThread: "Select a chat",
    empty: "Start a conversation with Hermes.",
    placeholder: "Ask Hermes…",
    send: "Send",
    thinking: "Hermes is typing…",
    loading: "Loading…",
    messageUnit: "msgs",
    delete: "Delete",
    deleteTitle: "Delete this chat?",
    deleteMessage: "The conversation and its history will be deleted permanently.",
    pin: "Pin",
    unpin: "Unpin",
    cancel: "Cancel",
    requestFailed: "Could not get a response",
    gatewayDown: "Hermes is offline. Start the gateway and retry.",
    noSession: "Create a chat first.",
    deleted: "Chat deleted",
    user: "You",
    assistant: "Hermes",
    system: "System",
    tool: "Tool",
    retry: "Retry",
    refresh: "Refresh",
  },
};

const PIN_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 17v5M9 3h6l-1 6 3 3v2H7v-2l3-3-1-6Z"/></svg>';

let sourceCounter = 0;

export class AiApp {
  private readonly options: Options;
  private readonly text: any;
  private readonly client: HermesClient;
  private readonly source = `ai-${++sourceCounter}`;
  private readonly root: HTMLElement;
  private readonly sessionsEl: HTMLElement;
  private readonly searchInput: HTMLInputElement;
  private readonly newButton: HTMLButtonElement;
  private readonly messagesEl: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly metaEl: HTMLElement;
  private readonly gatewayEl: HTMLElement;
  private readonly retryButton: HTMLButtonElement;
  private readonly pinButton: HTMLButtonElement;
  private readonly deleteButton: HTMLButtonElement;
  private readonly input: HTMLTextAreaElement;
  private readonly sendButton: HTMLButtonElement;
  private readonly statusEl: HTMLElement;
  private readonly unsubscribe: () => void;
  private sessions: HermesSession[] = [];
  private messages: HermesMessage[] = [];
  private selectedId = "";
  private query = "";
  private busy = false;
  private opened = false;
  private gatewayState: "checking" | "online" | "offline" = "checking";
  private loadingMessages = false;
  private statusTone: "idle" | "busy" | "error" | "ok" = "idle";

  constructor(options: Options) {
    this.options = options;
    this.text = TEXT[options.lang];
    this.client = options.client ?? new HermesClient({ run: options.run });

    this.root = h("div", { class: "ai-app agent-app" });
    this.sessionsEl = h("div", { class: "agent-session-list" });
    this.searchInput = h("input", {
      class: "agent-search",
      attrs: {
        type: "search",
        placeholder: this.text.search,
        "aria-label": this.text.search,
        spellcheck: "false",
      },
      on: {
        input: () => {
          this.query = this.searchInput.value.trim().toLowerCase();
          this.renderSessions();
        },
      },
    }) as HTMLInputElement;
    this.newButton = h("button", {
      class: "primary-button agent-new",
      attrs: { type: "button" },
      on: { click: () => void this.newChat() },
    }) as HTMLButtonElement;
    this.newButton.append(icon("plus", 16), h("span", { text: this.text.newChat }));

    this.messagesEl = h("div", { class: "ai-messages agent-messages" });
    this.titleEl = h("h2", { class: "agent-thread-title", text: this.text.noThread });
    this.metaEl = h("div", { class: "agent-thread-meta" });
    this.gatewayEl = h("span", { class: "agent-gateway" });
    this.retryButton = h("button", {
      class: "text-button agent-retry",
      text: this.text.startHermes,
      attrs: { type: "button" },
      on: { click: () => void this.retry() },
    }) as HTMLButtonElement;
    this.pinButton = h("button", {
      class: "files-tool agent-thread-tool",
      attrs: { type: "button", title: this.text.pin, "aria-label": this.text.pin },
      on: { click: () => void this.togglePin() },
    }) as HTMLButtonElement;
    this.pinButton.append(h("span", { class: "ico", html: PIN_ICON, style: { width: "15px", height: "15px" } }));
    this.deleteButton = h("button", {
      class: "files-tool agent-thread-tool",
      attrs: { type: "button", title: this.text.delete, "aria-label": this.text.delete },
      on: { click: () => void this.deleteSelected() },
    }) as HTMLButtonElement;
    this.deleteButton.append(icon("trash", 15));
    this.input = h("textarea", {
      class: "ai-input agent-input",
      attrs: { rows: "2", placeholder: this.text.placeholder, spellcheck: "false" },
    }) as HTMLTextAreaElement;
    this.sendButton = h("button", {
      class: "primary-button agent-send",
      text: this.text.send,
      attrs: { type: "submit" },
    }) as HTMLButtonElement;
    this.statusEl = h("div", { class: "ai-status agent-status", text: this.text.checking });

    this.build();
    this.unsubscribe = subscribeAgentSession((id, source) => this.handleExternalSession(id, source));
    this.setStatus(this.text.checking, "idle");
  }

  /** Release the session subscription and the app DOM when the window closes. */
  destroy(): void {
    this.unsubscribe();
    this.root.replaceChildren();
  }

  element(): HTMLElement {
    return this.root;
  }

  async open(): Promise<void> {
    this.opened = true;
    this.renderAll();
    this.input.focus();
    await this.bootstrap();
  }

  private build(): void {
    const gateway = h(
      "span",
      { class: "agent-gateway-wrap" },
      this.gatewayEl,
      this.retryButton,
    );
    const header = h(
      "header",
      { class: "ai-header agent-header" },
      h(
        "span",
        { class: "ai-title agent-brand" },
        icon("infinity", 18),
        h("span", { class: "agent-brand-copy" }, h("b", { text: this.text.title }), h("small", { text: this.text.subtitle })),
      ),
      h("span", { class: "ai-header-spacer" }),
      gateway,
      h(
        "button",
        {
          class: "files-tool",
          attrs: { type: "button", title: this.text.refresh, "aria-label": this.text.refresh },
          on: { click: () => void this.refresh() },
        },
        icon("refresh", 15),
      ),
    );

    const sidebar = h(
      "aside",
      { class: "agent-sidebar" },
      h("div", { class: "agent-sidebar-head" }, h("span", { class: "agent-sidebar-label", text: this.text.sessions }), this.newButton),
      this.searchInput,
      this.sessionsEl,
    );

    const threadHead = h(
      "div",
      { class: "agent-thread-head" },
      h("div", { class: "agent-thread-copy" }, this.titleEl, this.metaEl),
      h("div", { class: "agent-thread-actions" }, this.pinButton, this.deleteButton),
    );

    const composer = h(
      "form",
      {
        class: "ai-composer agent-composer",
        on: {
          submit: (event) => {
            event.preventDefault();
            void this.send();
          },
        },
      },
      this.input,
      this.sendButton,
    );
    this.input.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        void this.send();
      }
    });

    const conversation = h(
      "section",
      { class: "agent-conversation" },
      threadHead,
      this.messagesEl,
      this.statusEl,
      composer,
    );
    const layout = h("div", { class: "agent-layout" }, sidebar, conversation);
    this.root.append(header, layout);
  }

  private async bootstrap(): Promise<void> {
    this.gatewayState = "checking";
    this.renderGateway();
    this.setStatus(this.text.checking, "idle");
    const ready = await this.client.ensureGateway();
    if (!ready.ok) {
      this.gatewayState = "offline";
      this.renderGateway();
      this.setStatus(this.text.gatewayDown, "error");
      this.renderThreadHead();
      this.renderMessages();
      return;
    }
    this.gatewayState = "online";
    this.renderGateway();
    await this.refreshSessions(true);
  }

  private async refresh(): Promise<void> {
    this.gatewayState = "checking";
    this.renderGateway();
    this.setStatus(this.text.checking, "idle");
    const ready = await this.client.retryGateway();
    if (!ready.ok) {
      this.gatewayState = "offline";
      this.renderGateway();
      this.setStatus(this.text.gatewayDown, "error");
      return;
    }
    this.gatewayState = "online";
    this.renderGateway();
    await this.refreshSessions(true);
  }

  private async retry(): Promise<void> {
    await this.refresh();
  }

  private async refreshSessions(selectRemembered: boolean): Promise<void> {
    const result = await this.client.listSessions();
    if (!result.ok) {
      this.handleFailure(result.error, result.offline === true);
      return;
    }
    this.sessions = result.value;
    const previous = this.selectedId;
    const remembered = readLastSessionId();
    const candidates = selectRemembered
      ? [remembered, previous, this.sessions[0]?.id ?? ""]
      : [previous, remembered, this.sessions[0]?.id ?? ""];
    const chosen = candidates.find(
      (candidate) => candidate !== "" && this.sessions.some((session) => session.id === candidate),
    );
    this.selectedId = chosen ?? "";
    if (this.selectedId !== "" && this.selectedId !== previous) {
      this.messages = [];
      rememberLastSessionId(this.selectedId, this.source);
    }
    this.renderSessions();
    this.renderThreadHead();
    if (this.selectedId !== "" && (this.selectedId !== previous || this.messages.length === 0)) {
      await this.loadMessages();
    } else if (this.selectedId === "") {
      this.messages = [];
      this.renderMessages();
    }
    if (this.statusTone !== "busy" && this.statusTone !== "error") {
      this.setStatus(this.text.online, "ok");
    }
  }

  private async refreshSessionList(): Promise<void> {
    const result = await this.client.listSessions();
    if (!result.ok) {
      this.handleFailure(result.error, result.offline === true);
      return;
    }
    this.sessions = result.value;
    if (!this.sessions.some((session) => session.id === this.selectedId)) {
      this.selectedId = this.sessions[0]?.id ?? "";
      this.messages = [];
      if (this.selectedId !== "") {
        rememberLastSessionId(this.selectedId, this.source);
        await this.loadMessages();
      }
    }
    this.renderSessions();
    this.renderThreadHead();
  }

  private async loadMessages(): Promise<void> {
    const id = this.selectedId;
    if (id === "") {
      this.messages = [];
      this.renderMessages();
      return;
    }
    this.loadingMessages = true;
    this.renderMessages();
    const result = await this.client.messages(id);
    this.loadingMessages = false;
    if (this.selectedId !== id) return;
    if (!result.ok) {
      this.handleFailure(result.error, result.offline === true);
      this.renderMessages();
      return;
    }
    this.messages = result.value;
    this.renderMessages();
    this.renderThreadHead();
    if (this.statusTone !== "busy") this.setStatus(this.text.online, "ok");
  }

  private async newChat(): Promise<void> {
    if (this.busy) return;
    this.setBusy(true);
    try {
      const ready = await this.client.ensureGateway();
      if (!ready.ok) {
        this.handleFailure(ready.error, ready.offline === true);
        return;
      }
      this.gatewayState = "online";
      this.renderGateway();
      const stamp = new Date().toLocaleTimeString(this.options.lang === "ru" ? "ru-RU" : "en-US", {
        hour: "2-digit",
        minute: "2-digit",
      });
      const result = await this.client.createSession(`${this.text.newChatTitle} · ${stamp}`);
      if (!result.ok) {
        this.handleFailure(result.error, result.offline === true);
        return;
      }
      this.sessions = [result.value, ...this.sessions.filter((session) => session.id !== result.value.id)];
      this.selectedId = result.value.id;
      this.messages = [];
      rememberLastSessionId(this.selectedId, this.source);
      this.query = "";
      this.searchInput.value = "";
      this.renderAll();
      this.input.focus();
      await this.refreshSessionList();
      this.setStatus(this.text.online, "ok");
    } finally {
      this.setBusy(false);
    }
  }

  private async selectSession(id: string): Promise<void> {
    if (this.busy || id === "") return;
    this.selectedId = id;
    rememberLastSessionId(id, this.source);
    this.renderSessions();
    this.renderThreadHead();
    this.input.focus();
    await this.loadMessages();
  }

  private async togglePin(): Promise<void> {
    const session = this.sessions.find((item) => item.id === this.selectedId);
    if (session === undefined) return;
    const result = await this.client.patchSession(session.id, { pinned: !session.pinned });
    if (!result.ok) {
      this.handleFailure(result.error, result.offline === true);
      return;
    }
    this.sessions = this.sessions.map((item) =>
      item.id === session.id ? { ...item, pinned: !session.pinned } : item,
    );
    this.renderSessions();
    this.renderThreadHead();
  }

  private async deleteSelected(): Promise<void> {
    await this.deleteSession(this.sessions.find((item) => item.id === this.selectedId));
  }

  private async deleteSession(session: HermesSession | undefined): Promise<void> {
    if (session === undefined || this.busy) return;
    const confirmed =
      this.options.confirm === undefined
        ? true
        : await this.options.confirm({
            title: this.text.deleteTitle,
            message: this.text.deleteMessage,
            confirmText: this.text.delete,
            cancelText: this.text.cancel,
            danger: true,
          });
    if (!confirmed) return;
    this.setBusy(true);
    try {
      const result = await this.client.deleteSession(session.id);
      if (!result.ok) {
        this.handleFailure(result.error, result.offline === true);
        return;
      }
      this.sessions = this.sessions.filter((item) => item.id !== session.id);
      forgetLastSessionId(session.id, this.source);
      if (this.selectedId === session.id) {
        this.selectedId = this.sessions[0]?.id ?? "";
        this.messages = [];
        if (this.selectedId !== "") {
          rememberLastSessionId(this.selectedId, this.source);
          await this.loadMessages();
        } else {
          this.renderMessages();
        }
      }
      this.renderSessions();
      this.renderThreadHead();
      this.setStatus(this.text.deleted, "ok");
      this.options.notify(this.text.deleted);
    } finally {
      this.setBusy(false);
    }
  }

  private async send(): Promise<void> {
    const prompt = this.input.value.trim();
    if (prompt === "" || this.busy) return;
    if (this.selectedId === "") {
      await this.newChat();
      if (this.selectedId === "") return;
    }
    const id = this.selectedId;
    this.setBusy(true);
    this.input.value = "";
    this.messages.push({ role: "user", content: prompt });
    this.renderMessages();
    this.renderThreadHead();
    this.setStatus(this.text.thinking, "busy");
    try {
      const result = await this.client.chat(id, prompt);
      if (!result.ok) {
        this.handleFailure(result.error, result.offline === true);
        this.messages.push({
          role: "assistant",
          content: `${this.text.requestFailed}: ${result.error}`,
        });
        return;
      }
      this.messages.push({ role: "assistant", content: result.value });
      this.renderMessages();
      const history = await this.client.messages(id);
      if (history.ok && this.selectedId === id) {
        this.messages = history.value;
        this.renderMessages();
      }
      await this.refreshSessionList();
      this.setStatus(this.text.online, "ok");
    } finally {
      this.setBusy(false);
      if (this.selectedId !== "") this.input.focus();
    }
  }

  private handleExternalSession(id: string, source: string): void {
    if (source === this.source || !this.opened || !this.root.isConnected) return;
    void (async () => {
      const result = await this.client.listSessions();
      if (!result.ok || !this.root.isConnected) return;
      this.sessions = result.value;
      if (this.busy) {
        this.renderSessions();
        this.renderThreadHead();
        return;
      }
      if (id !== "" && this.sessions.some((session) => session.id === id)) {
        const changed = this.selectedId !== id;
        this.selectedId = id;
        if (changed) {
          this.messages = [];
          this.renderSessions();
          this.renderThreadHead();
        }
        if (!this.busy) await this.loadMessages();
      } else {
        if (!this.sessions.some((session) => session.id === this.selectedId)) {
          this.selectedId = this.sessions[0]?.id ?? "";
          this.messages = [];
          if (this.selectedId !== "") await this.loadMessages();
          else this.renderMessages();
        }
        this.renderSessions();
        this.renderThreadHead();
      }
    })();
  }

  private handleFailure(message: string, offline: boolean): void {
    if (offline || /rejected|api key|unauthorized/i.test(message)) {
      this.gatewayState = "offline";
    }
    this.renderGateway();
    this.setStatus(message, "error");
  }

  private renderAll(): void {
    this.renderGateway();
    this.renderSessions();
    this.renderThreadHead();
    this.renderMessages();
  }

  private renderGateway(): void {
    const label =
      this.gatewayState === "online"
        ? this.text.online
        : this.gatewayState === "checking"
          ? this.text.checking
          : this.text.offline;
    replace(
      this.gatewayEl,
      h("span", { class: `agent-dot ${this.gatewayState}` }),
      h("span", { text: label }),
    );
    this.retryButton.hidden = this.gatewayState !== "offline";
  }

  private renderSessions(): void {
    const filtered = this.sessions
      .filter(
        (session) =>
          this.query === "" ||
          session.title.toLowerCase().includes(this.query) ||
          session.id.toLowerCase().includes(this.query),
      )
      .slice()
      .sort((left, right) => {
        if (left.pinned !== right.pinned) return left.pinned ? -1 : 1;
        const leftTime = Date.parse(left.updatedAt ?? left.createdAt ?? "") || 0;
        const rightTime = Date.parse(right.updatedAt ?? right.createdAt ?? "") || 0;
        return rightTime - leftTime;
      });

    if (filtered.length === 0) {
      replace(
        this.sessionsEl,
        h("p", {
          class: "agent-sidebar-empty",
          text: this.sessions.length === 0 ? this.text.noSessions : this.text.noMatches,
        }),
      );
      return;
    }

    replace(
      this.sessionsEl,
      ...filtered.map((session) => {
        const active = session.id === this.selectedId;
        const count = session.messageCount ?? 0;
        const time = this.shortTime(session.updatedAt ?? session.createdAt);
        const meta = [
          count > 0 ? `${count} ${this.text.messageUnit}` : "",
          time,
        ]
          .filter((part) => part !== "")
          .join(" · ");
        const pin = h("button", {
          class: `agent-session-tool ${session.pinned ? "active" : ""}`.trim(),
          attrs: {
            type: "button",
            title: session.pinned ? this.text.unpin : this.text.pin,
            "aria-label": session.pinned ? this.text.unpin : this.text.pin,
          },
          on: {
            click: (event) => {
              event.stopPropagation();
              void this.patchPin(session);
            },
          },
        });
        pin.append(h("span", { class: "ico", html: PIN_ICON, style: { width: "13px", height: "13px" } }));
        const remove = h("button", {
          class: "agent-session-tool danger",
          attrs: { type: "button", title: this.text.delete, "aria-label": this.text.delete },
          on: {
            click: (event) => {
              event.stopPropagation();
              void this.deleteSession(session);
            },
          },
        });
        remove.append(icon("trash", 13));
        return h(
          "div",
          {
            class: `agent-session ${active ? "active" : ""}`.trim(),
            attrs: { role: "button", tabindex: "0" },
            on: {
              click: () => void this.selectSession(session.id),
              keydown: (event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  void this.selectSession(session.id);
                }
              },
            },
          },
          h(
            "span",
            { class: "agent-session-copy" },
            h("b", { text: session.title }),
            h("small", { text: meta }),
          ),
          h("span", { class: "agent-session-tools" }, pin, remove),
        );
      }),
    );
  }

  private async patchPin(session: HermesSession): Promise<void> {
    const result = await this.client.patchSession(session.id, { pinned: !session.pinned });
    if (!result.ok) {
      this.handleFailure(result.error, result.offline === true);
      return;
    }
    this.sessions = this.sessions.map((item) =>
      item.id === session.id ? { ...item, pinned: !session.pinned } : item,
    );
    this.renderSessions();
    this.renderThreadHead();
  }

  private renderThreadHead(): void {
    const session = this.sessions.find((item) => item.id === this.selectedId);
    this.titleEl.textContent = session?.title ?? this.text.noThread;
    const count = Math.max(session?.messageCount ?? 0, this.messages.length);
    const time = this.shortTime(session?.updatedAt ?? session?.createdAt);
    this.metaEl.textContent =
      session === undefined
        ? this.text.noSessions
        : [`${count} ${this.text.messageUnit}`, time].filter((part) => part !== "").join(" · ");
    this.pinButton.hidden = session === undefined;
    this.deleteButton.hidden = session === undefined;
    this.pinButton.classList.toggle("active", session?.pinned === true);
    this.pinButton.title = session?.pinned === true ? this.text.unpin : this.text.pin;
    this.pinButton.setAttribute(
      "aria-label",
      session?.pinned === true ? this.text.unpin : this.text.pin,
    );
  }

  private renderMessages(): void {
    if (this.loadingMessages) {
      replace(this.messagesEl, h("div", { class: "ai-empty agent-empty", text: this.text.loading }));
      return;
    }
    if (this.messages.length === 0) {
      replace(
        this.messagesEl,
        h(
          "div",
          { class: "ai-empty agent-empty" },
          icon("infinity", 34),
          h("p", {
            text: this.selectedId === "" ? this.text.noThread : this.text.empty,
          }),
          this.gatewayState === "offline" ? h("small", { text: this.text.gatewayDown }) : null,
        ),
      );
      return;
    }
    replace(
      this.messagesEl,
      ...this.messages.map((message) =>
        h(
          "article",
          { class: `ai-message agent-message ${message.role}` },
          h("div", {
            class: "ai-message-role",
            text:
              message.role === "user"
                ? this.text.user
                : message.role === "assistant"
                  ? this.text.assistant
                  : message.role === "tool"
                    ? this.text.tool
                    : this.text.system,
          }),
          h("div", { class: "ai-message-text", text: message.content }),
        ),
      ),
    );
    this.messagesEl.scrollTop = this.messagesEl.scrollHeight;
  }

  private setBusy(value: boolean): void {
    this.busy = value;
    this.sendButton.disabled = value;
    this.newButton.disabled = value;
    this.input.disabled = value;
  }

  private setStatus(message: string, tone: "idle" | "busy" | "error" | "ok"): void {
    this.statusTone = tone;
    this.statusEl.textContent = message;
    this.statusEl.classList.toggle("error", tone === "error");
    this.statusEl.classList.toggle("busy", tone === "busy");
  }

  private shortTime(value: string | undefined): string {
    if (value === undefined) return "";
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    const now = new Date();
    if (date.toDateString() === now.toDateString()) {
      return date.toLocaleTimeString(this.options.lang === "ru" ? "ru-RU" : "en-US", {
        hour: "2-digit",
        minute: "2-digit",
      });
    }
    return date.toLocaleDateString(this.options.lang === "ru" ? "ru-RU" : "en-US", {
      day: "2-digit",
      month: "short",
    });
  }
}
