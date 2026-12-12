/**
 * Floating mini video player.
 *
 * The player page is served from the local InfinityOS API origin, where it has
 * the session/token and can stream `/api/media/stream/...` with HTTP Range.
 * The shell only owns the window, the title and the hand-off to the full Media
 * application (mpv), so the same page works for local files and Files-app
 * double-clicks.
 */

import { h, icon } from "./dom";
import { FloatingPanel } from "./floating-panel";
import { SHELL_API_BASE_URL } from "./shell-api";
import "./mini-video.css";

type Lang = "ru" | "en";

type Options = {
  host: HTMLElement;
  lang: Lang;
  onOpenMedia: (path: string) => void;
  onClose: () => void;
};

const text = {
  ru: {
    title: "Видео",
    mini: "мини-плеер",
    openMedia: "Открыть в Media",
    close: "Закрыть",
  },
  en: {
    title: "Video",
    mini: "mini player",
    openMedia: "Open in Media",
    close: "Close",
  },
} as const;

/** Same base64url encoding as the Media page and /api/media/stream. */
const encodePath = (path: string): string => {
  const binary = unescape(encodeURIComponent(path));
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
};

export class MiniVideoPlayer {
  private readonly options: Options;
  private readonly floating: FloatingPanel;
  private readonly root: HTMLElement;
  private readonly frame: HTMLIFrameElement;
  private readonly titleEl: HTMLElement;
  private opened = false;
  private destroyed = false;
  private currentPath = "";

  private readonly onMessage = (event: MessageEvent): void => {
    if (this.frame.contentWindow === null || event.source !== this.frame.contentWindow) return;
    const data = event.data as { type?: unknown; path?: unknown } | null;
    if (data === null || typeof data !== "object") return;
    if (data.type === "infinityos:close") {
      this.options.onClose();
      return;
    }
    if (data.type === "infinityos:open-media") {
      const path = typeof data.path === "string" ? data.path : this.currentPath;
      this.options.onOpenMedia(path);
    }
  };

  constructor(options: Options) {
    this.options = options;
    const copy = text[options.lang];
    this.titleEl = h("span", { class: "mini-video-title", text: copy.title });
    const sub = h("span", { class: "mini-video-sub", text: copy.mini });
    const open = h("button", {
      attrs: { type: "button", title: copy.openMedia, "aria-label": copy.openMedia },
      html: icon("external", 15),
      on: { click: () => this.options.onOpenMedia(this.currentPath) },
    });
    const close = h("button", {
      class: "close",
      attrs: { type: "button", title: copy.close, "aria-label": copy.close },
      html: icon("close", 15),
      on: { click: () => this.options.onClose() },
    });
    const head = h("header", { class: "mini-video-head" }, this.titleEl, sub, open, close);
    this.frame = document.createElement("iframe");
    this.frame.className = "mini-video-frame";
    this.frame.setAttribute("allow", "autoplay; fullscreen; picture-in-picture; clipboard-write");
    this.frame.setAttribute("allowfullscreen", "");
    this.frame.setAttribute("title", copy.title);
    this.root = h("section", {
      class: "mini-video",
      attrs: { role: "dialog", "aria-label": copy.title, tabindex: "-1" },
    }, head, this.frame);
    this.root.hidden = true;
    this.floating = new FloatingPanel({
      element: this.root,
      handle: head,
      host: options.host,
      storageKey: "infinityos.domicile.mini-video.geometry",
      minWidth: 420,
      minHeight: 300,
    });
    window.addEventListener("message", this.onMessage);
  }

  get isOpen(): boolean {
    return this.opened;
  }

  open(path: string): void {
    if (this.destroyed) return;
    this.currentPath = path;
    const name = path.split(/[\\/]/).pop() || text[this.options.lang].title;
    this.titleEl.textContent = name;
    this.titleEl.setAttribute("title", name);
    const params = new URLSearchParams({
      path: encodePath(path),
      title: name,
    });
    this.frame.src = `${SHELL_API_BASE_URL}/apps/mini_video.html?${params.toString()}`;
    if (!this.root.isConnected) this.options.host.append(this.root);
    this.root.hidden = false;
    this.opened = true;
    this.floating.prepare();
    this.root.focus({ preventScroll: true });
  }

  close(): void {
    this.opened = false;
    this.root.hidden = true;
    this.root.remove();
    try {
      this.frame.src = "about:blank";
    } catch {
      // The iframe may already be gone.
    }
  }

  focus(): void {
    if (this.opened) this.root.focus({ preventScroll: true });
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    window.removeEventListener("message", this.onMessage);
    this.close();
    this.floating.destroy();
    this.root.remove();
  }
}
