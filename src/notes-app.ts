/**
 * Full InfinityOS notes module in a Domicile window.
 *
 * The old shell already ships the complete notes application (Aurora themes,
 * folders, tags, graph, versions, attachments and the Markdown editor) at
 * http://127.0.0.1:8787/notes. Domicile's small native list/editor duplicated
 * a subset of that module; this wrapper hosts the real one in a <webview>,
 * exactly as the migration notes recommend for the remaining Python apps.
 *
 * Quick notes stay in the native QuickNotesPalette, which talks to the same
 * backend. The full module's HTML page sets the http-only session cookie used
 * by all /api/notes routes.
 */
import { h } from "./dom";
import { releaseFor } from "./listener-registry";
import { NOTES_BASE_URL, NotesClient } from "./notes-client";
import "./notes-web.css";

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
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  close: () => void;
  client?: NotesClient;
  focusWindow?: () => void;
  theme?: "dark" | "light";
};

type Status = "idle" | "starting" | "loading" | "ready" | "error";

const TEXT = {
  ru: {
    loading: "Открываю заметки…",
    starting: "Запускаю службу заметок…",
    errorTitle: "Заметки недоступны",
    errorBody:
      "Полный модуль заметок не ответил. Проверьте, что служба InfinityOS запущена, и повторите попытку.",
    retry: "Повторить",
    browser: "Открыть в браузере",
    hint: "Папки, теги, граф, версии и вложения открываются в полном редакторе.",
  },
  en: {
    loading: "Opening notes…",
    starting: "Starting the notes service…",
    errorTitle: "Notes are unavailable",
    errorBody:
      "The full notes module did not answer. Check that the InfinityOS service is running, then try again.",
    retry: "Retry",
    browser: "Open in browser",
    hint: "Folders, tags, graph, versions and attachments live in the full editor.",
  },
} as const;

export class NotesApp {
  private readonly options: Options;
  private readonly client: NotesClient;
  private readonly text: (typeof TEXT)[Lang];
  private readonly root: HTMLElement;
  private readonly frameHost: HTMLElement;
  private readonly statusEl: HTMLElement;
  private readonly statusTitle: HTMLElement;
  private readonly statusBody: HTMLElement;
  private readonly retryButton: HTMLButtonElement;
  private readonly browserButton: HTMLButtonElement;
  private phase: Status = "idle";
  private frame: HTMLElement | null = null;
  private timeout: number | undefined;
  private started = false;

  constructor(options: Options) {
    this.options = options;
    this.text = TEXT[options.lang];
    this.client = options.client ?? new NotesClient({ run: options.run });

    this.statusTitle = h("h2", { text: this.text.errorTitle });
    this.statusBody = h("p", { text: this.text.errorBody });
    this.retryButton = h("button", {
      class: "primary-button",
      text: this.text.retry,
      attrs: { type: "button" },
      on: { click: () => void this.connect(true) },
    }) as HTMLButtonElement;
    this.browserButton = h("button", {
      class: "secondary-button",
      text: this.text.browser,
      attrs: { type: "button" },
      on: {
        click: () => {
          void this.options.run(["xdg-open", `${NOTES_BASE_URL}/notes`]);
        },
      },
    }) as HTMLButtonElement;
    this.statusEl = h(
      "div",
      { class: "notes-web-status", attrs: { role: "status", "aria-live": "polite" } },
      h("span", { class: "notes-web-spinner", attrs: { "aria-hidden": "true" } }),
      h("div", { class: "notes-web-status-copy" }, this.statusTitle, this.statusBody),
      h("div", { class: "notes-web-status-actions" }, this.retryButton, this.browserButton),
    );
    this.statusEl.hidden = true;

    this.frameHost = h("div", { class: "notes-web-frame" });
    this.root = h(
      "div",
      { class: "notes-web" },
      this.frameHost,
      this.statusEl,
      h("p", { class: "notes-web-hint", text: this.text.hint }),
    );
  }

  /** Stop the loading timeout and detach the guest webview on window close. */
  destroy(): void {
    this.clearTimeout();
    if (this.frame !== null) {
      const view = this.frame as HTMLElement & { stop?: () => void };
      try {
        view.stop?.();
      } catch {
        // Guest already gone.
      }
      this.frame.remove();
      releaseFor(this.frame);
      this.frame = null;
    }
    this.root.replaceChildren();
  }

  element(): HTMLElement {
    return this.root;
  }

  async open(_mode: "notes" | "quick" = "notes"): Promise<void> {
    if (!this.started) {
      this.started = true;
      await this.connect(false);
    }
    this.focus();
  }

  /** The full module owns its quick-notes panel; keep this compatibility hook. */
  showQuickNotes(): void {
    this.focus();
  }

  /** Keep a running notes document in step with the desktop theme. */
  setTheme(theme: "dark" | "light"): void {
    this.options.theme = theme;
    const view = this.frame;
    if (view === null) return;
    try {
      const frame = view as HTMLIFrameElement;
      frame.contentWindow?.postMessage({ type: "infinity-theme", theme }, "*");
    } catch {
      // A native webview does not expose contentWindow; its page follows the
      // compositor's prefers-color-scheme instead.
    }
  }

  private focus(): void {
    const view = this.frame;
    if (view !== null) {
      try {
        (view as HTMLElement & { focus?: () => void }).focus?.();
      } catch {
        // The webview may still be attaching.
      }
    }
  }

  private async connect(force: boolean): Promise<void> {
    if (this.phase === "starting" || this.phase === "loading") return;
    if (this.phase === "ready" && !force) return;
    this.setStatus("starting");
    try {
      const ready = await this.client.ensureNotesServer(12_000);
      if (!ready.ok) {
        this.setStatus("error", ready.unauthorized ? undefined : ready.error);
        return;
      }
      this.mount(force);
    } catch (error) {
      this.setStatus("error", error instanceof Error ? error.message : undefined);
    }
  }

  private mount(force: boolean): void {
    this.clearTimeout();
    if (this.frame !== null && force) {
      const view = this.frame as HTMLElement & { stop?: () => void };
      try {
        view.stop?.();
      } catch {
        // Guest already gone.
      }
      this.frame.remove();
      releaseFor(this.frame);
      this.frame = null;
    }
    if (this.frame === null) {
      // Domicile provides the real <webview> tag. A normal browser (including
      // the design preview) does not, so use an iframe there for layout review.
      const probe = document.createElement("webview");
      const nativeWebview =
        typeof (probe as unknown as { reload?: unknown }).reload === "function" ||
        "loading" in probe;
      const view = document.createElement(nativeWebview ? "webview" : "iframe");
      view.className = "notes-webview";
      const base = (window as unknown as { __INFINITY_NOTES_URL__?: string })
        .__INFINITY_NOTES_URL__;
      const target = base !== undefined && base !== "" ? base : `${NOTES_BASE_URL}/notes`;
      const query = `embed=domicile&theme=${this.options.theme === "light" ? "light" : "dark"}`;
      view.setAttribute("src", target.includes("?") ? `${target}&${query}` : `${target}?${query}`);
      if (nativeWebview) {
        view.setAttribute("partition", "persist:infinityos-notes");
      } else {
        view.setAttribute("title", this.options.lang === "ru" ? "Заметки" : "Notes");
        view.setAttribute("sandbox", "allow-scripts allow-same-origin allow-forms allow-downloads allow-popups");
        view.setAttribute("allow", "clipboard-read; clipboard-write; microphone");
      }
      if (nativeWebview) {
        const guest = view as HTMLElement & {
          loading?: boolean;
          url?: string;
          pageFailure?: string;
          pageFailureError?: string;
          pageFailureHttpStatus?: number;
        };
        const raise = (): void => this.options.focusWindow?.();
        view.addEventListener("domicile-guest-focus", raise);
        view.addEventListener("focusin", raise);
        const settle = (): void => {
          if (guest.pageFailure !== undefined && guest.pageFailure !== "") {
            const http =
              guest.pageFailure === "http" && guest.pageFailureHttpStatus !== undefined
                ? ` (HTTP ${guest.pageFailureHttpStatus})`
                : "";
            this.setStatus(
              "error",
              `${guest.pageFailureError || guest.pageFailure}${http}`.trim(),
            );
            return;
          }
          if (guest.loading === false && (guest.url ?? "") !== "") this.ready();
        };
        view.addEventListener("domicile-loading-change", settle);
        view.addEventListener("domicile-page-failure-change", settle);
        view.addEventListener("domicile-page-change", settle);
      } else {
        view.addEventListener("load", () => this.ready());
      }
      this.frame = view;
      this.frameHost.append(view);
    }
    this.setStatus("loading");
    this.timeout = window.setTimeout(() => {
      if (this.phase === "loading") {
        this.setStatus(
          "error",
          this.options.lang === "ru"
            ? "Страница заметок загружается слишком долго."
            : "The notes page is taking too long to load.",
        );
      }
    }, 18_000);
  }

  private ready(): void {
    this.clearTimeout();
    this.setStatus("ready");
  }

  private setStatus(
    status: Exclude<Status, "idle">,
    detail?: string,
  ): void {
    this.phase = status;
    if (status === "ready") {
      this.statusEl.hidden = true;
      this.root.dataset.state = "ready";
      return;
    }
    this.statusEl.hidden = false;
    this.root.dataset.state = status;
    const isError = status === "error";
    this.statusEl.classList.toggle("is-error", isError);
    this.retryButton.hidden = !isError;
    this.browserButton.hidden = !isError;
    this.statusTitle.textContent = isError ? this.text.errorTitle : this.text.loading;
    if (isError) {
      this.statusBody.textContent =
        detail === undefined || detail.trim() === "" ? this.text.errorBody : detail;
    } else {
      this.statusBody.textContent =
        status === "starting" ? this.text.starting : this.text.loading;
    }
  }

  private clearTimeout(): void {
    if (this.timeout !== undefined) {
      window.clearTimeout(this.timeout);
      this.timeout = undefined;
    }
  }
}
