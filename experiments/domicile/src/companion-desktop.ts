import type { DisplayLike, Settings } from "./core";
import {
  companionEmbedUrl,
  companionFrameBox,
  companionOrigin,
  parseCompanionPetState,
} from "./companion-protocol";
import { h } from "./dom";

/**
 * Native desktop shell for the LUMEN companion.
 *
 * The animated scene stays in a transparent same-origin iframe. The shell
 * adds only the native parts around it:
 *
 * - an invisible hit layer above the wallpaper but below desktop icons and
 *   windows, so pets can be hovered, dragged and clicked without stealing
 *   clicks from files or applications;
 * - a second, invisible iframe that shows the original LUMEN chat panel next
 *   to the creature. The chat is literally the same UI as in companions.html,
 *   so it keeps its original look while the shell owns placement and layering.
 */

type LumenPet = {
  id: number;
  name: string;
  sp: string;
  hue: number;
  state: string;
  sleeping: boolean;
  preview?: boolean;
  drawX: number;
  drawY: number;
  rCur: number;
  pos: { x: number; y: number };
  target: { x: number; y: number };
  vel: { x: number; y: number };
  joy: number;
  energy: number;
  pop: number;
  happyT?: number;
  stateT?: number;
  stateAge?: number;
  emote?: (glyph: string) => void;
};

type LumenWorld = {
  pets?: LumenPet[];
  hovered?: LumenPet | null;
  burst?: (x: number, y: number, hue: number, count: number, power: number) => void;
};

type LumenChat = {
  pet?: LumenPet | null;
};

type LumenApp = {
  WORLD?: LumenWorld;
  SP?: Record<string, { name?: string }>;
  AUDIO?: { ensure?: () => void; pluck?: (hue: number) => void };
  CHAT?: LumenChat;
};

/** Minimal pet information handed to the shell context menu. */
export type CompanionPet = {
  id: number;
  name: string;
  species: string;
  speciesId: string;
  hue: number;
  state: string;
  sleeping: boolean;
};

type CompanionDesktopOptions = {
  desktop: HTMLElement;
  /** Insert the hit layer before this node (normally the desktop icons). */
  hitBefore: HTMLElement;
  /** Insert the chat layer before this node (normally the user HTML). */
  bubbleBefore: HTMLElement;
  t: (key: string) => string;
  onOpenSettings: () => void;
  onContextMenu: (pet: CompanionPet, event: MouseEvent) => void;
  /**
   * Start the local backend before the iframe is expected to load. The shell
   * passes `warmLocalBackend` so a slow first Python start is not mistaken for
   * a missing companion page. Optional for previews and tests.
   */
  warmBackend?: () => Promise<void> | void;
};

type DragState = {
  petId: number;
  pointerId: number;
  startX: number;
  startY: number;
  moved: boolean;
};

type FrameBox = {
  left: number;
  top: number;
  width: number;
  height: number;
};

/**
 * The shell runs on the `domicile://shell` origin.  A cross-origin localhost
 * iframe is transparent and, on the software renderer used by the CPU
 * boot entry, WebKit can skip painting it completely while its postMessage
 * state keeps working (pets hit-test but are invisible).  When the shell is
 * served by Domicile, load the same page from the shell origin so the
 * renderer composites it like the rest of the shell.  The build copies
 * `/usr/share/infinityos/companion` into the shell root for this URL.
 */
const defaultCompanionUrl = (): string => {
  try {
    if (typeof location !== "undefined" && location.protocol === "domicile:") {
      return new URL("/companion/companions.html", location.href).toString();
    }
  } catch {
    // fall through to the local HTTP mirror
  }
  return "http://127.0.0.1:8787/companion/companions.html";
};

export const COMPANION_URL =
  (globalThis as { __INFINITY_COMPANION_URL__?: string }).__INFINITY_COMPANION_URL__ ??
  defaultCompanionUrl();

/** Origin allowed to send Companion commands to the shell. */
export const companionApiOrigin = (): string =>
  companionOrigin(
    COMPANION_URL,
    typeof location === "undefined" ? "http://127.0.0.1:8787/" : location.href,
  );

const CHAT_WIDTH = 354;
const CHAT_HEIGHT = 500;

export class CompanionDesktopLayer {
  private readonly options: CompanionDesktopOptions;
  private frame: HTMLIFrameElement | null = null;
  private hits: HTMLElement | null = null;
  private chatLayer: HTMLElement | null = null;
  private chatFrame: HTMLIFrameElement | null = null;
  private chatObserver: ResizeObserver | null = null;
  private chatTimer: number | null = null;
  private readonly hitButtons = new Map<number, HTMLButtonElement>();
  private signature = "";
  private raf: number | null = null;
  private timer: number | null = null;
  private lastSync = 0;
  private lastFrameTick = 0;
  private hoveredId = 0;
  private frozenPetId = 0;
  private drag: DragState | null = null;
  private frameBox: FrameBox | null = null;
  private readonly hitPlacements = new Map<number, { x: number; y: number; diameter: number }>();
  private hitMoveFrame: number | null = null;
  private hitMovePoint: { petId: number; x: number; y: number } | null = null;
  private chatPetId = 0;
  private chatOpenedAt = 0;
  private popups = false;
  private ai = false;
  private agent = false;
  private destroyed = false;
  /** Pets reported by the cross-origin scene with postMessage. */
  private remotePets: LumenPet[] = [];
  private remoteWidth = 0;
  private remoteHeight = 0;
  private speciesNames = new Map<number, string>();
  private ready = false;
  private readyRepairs = 0;
  private hideTimer: number | null = null;
  private reloadTimer: number | null = null;
  private backendWarm: Promise<void> | null = null;
  private enabled = false;
  private fallback: HTMLElement | null = null;
  private fallbackTimer: number | null = null;
  private display: DisplayLike | undefined;

  private readonly outside = (event: PointerEvent): void => {
    if (this.chatPetId === 0) return;
    const target = event.target;
    if (!(target instanceof Node)) return;
    if (this.chatFrame?.contains(target) === true) return;
    if (this.hits?.contains(target) === true) return;
    this.closeChat();
  };

  private readonly escape = (event: KeyboardEvent): void => {
    if (event.key !== "Escape" || this.chatPetId === 0) return;
    event.preventDefault();
    this.closeChat();
  };

  private readonly onResize = (): void => {
    // The frame is fixed to the selected display; only re-measure after the
    // viewport actually changes instead of forcing layout on every tick.
    this.frameBox = null;
    // The old remote size belongs to the previous viewport. Until the scene
    // reports the new one, measure the real iframe instead of stretching hits.
    this.remoteWidth = 0;
    this.remoteHeight = 0;
    this.applyFrameBounds();
    const pet = this.findPet(this.chatPetId);
    if (pet !== null) this.positionChatFor(pet);
  };

  /** Drop transient pointer state when the shell loses focus or is hidden. */
  private readonly releasePointerState = (): void => {
    this.cancelDrag();
    if (this.hoveredId !== 0) this.clearHovered(this.hoveredId);
  };

  private readonly onVisibilityChange = (): void => {
    if (document.visibilityState !== "visible") this.releasePointerState();
  };

  private readonly onMessage = (event: MessageEvent): void => {
    if (!this.ownsSource(event.source)) return;
    // A chat frame also announces itself. It must never be mistaken for a
    // broken desktop scene and trigger a desktop reload.
    if (this.chatFrame !== null && event.source === this.chatFrame.contentWindow) return;
    const data = event.data as {
      type?: unknown;
      embed?: unknown;
      width?: unknown;
      height?: unknown;
      pets?: unknown;
    } | null;
    if (data === null || typeof data !== "object") return;
    if (data.type === "infinity-companion-ready") {
      if (data.embed === "desktop") this.markReady();
      else this.reloadFrame();
      return;
    }
    if (data.type === "infinity-companion-state" && data.embed === "desktop") {
      this.markReady();
      this.applyRemoteState(data);
    }
  };

  constructor(options: CompanionDesktopOptions) {
    this.options = options;
    document.addEventListener("pointerdown", this.outside, true);
    document.addEventListener("keydown", this.escape, true);
    document.addEventListener("visibilitychange", this.onVisibilityChange);
    window.addEventListener("resize", this.onResize);
    window.addEventListener("blur", this.releasePointerState);
    window.addEventListener("message", this.onMessage);
  }

  /**
   * Show, update or remove the desktop companion for the current settings.
   * `display` is the compositor monitor the scene belongs to; without it the
   * frame keeps the full viewport (previews and older hosts).
   */
  sync(settings: Settings, display?: DisplayLike): void {
    if (this.destroyed) return;
    this.display = display;
    this.popups = settings.companionPopups;
    this.ai = settings.companionAi;
    this.agent = settings.companionAgent;
    if (!settings.companionEnabled) {
      this.enabled = false;
      this.stop();
      return;
    }
    this.enabled = true;
    this.applyFrameBounds();
    // Start the backend now; the iframe retries with backoff if the first
    // Python import is slower than the shell's first paint.
    this.startBackendWarm();
    try {
      this.ensureFrame(settings);
      this.ensureLayers();
      this.start();
      this.scheduleFallback(settings);
    } catch (error) {
      // The Domicile webview can refuse a cross-origin companion frame.  Keep
      // the rest of the shell alive and leave a diagnostic in the console.
      console.warn("infinity-domicile: companion frame not created", error);
      this.scheduleFallback(settings);
    }
  }

  private startBackendWarm(): void {
    if (this.backendWarm !== null || this.options.warmBackend === undefined) return;
    try {
      this.backendWarm = Promise.resolve(this.options.warmBackend()).catch(() => undefined);
    } catch {
      this.backendWarm = Promise.resolve();
    }
  }

  /**
   * If the iframe cannot load (backend not bootstraped, cross-origin frame
   * blocked, or a GPU-less engine that never paints it), draw a small CPU-only
   * set of orbs so the feature is never an empty layer. The real scene replaces
   * them as soon as its ready message arrives.
   */
  private scheduleFallback(settings: Settings): void {
    if (this.fallback !== null || this.fallbackTimer !== null) return;
    this.fallbackTimer = window.setTimeout(() => {
      this.fallbackTimer = null;
      if (this.destroyed || this.ready || !this.enabled || this.fallback !== null) return;
      const layer = h("div", {
        class: "companion-fallback",
        attrs: { "aria-hidden": "true" },
      });
      const count = Math.max(1, Math.min(16, Math.round(settings.companionCount) || 8));
      for (let index = 0; index < count; index += 1) {
        const orb = h("span", { class: "companion-fallback-orb" });
        orb.style.left = `${8 + ((index * 37) % 84)}%`;
        orb.style.top = `${12 + ((index * 29) % 70)}%`;
        orb.style.setProperty("--orb-hue", String((index * 47) % 360));
        orb.style.animationDelay = `${-index * 1.7}s`;
        layer.append(orb);
      }
      this.fallback = layer;
      this.options.desktop.insertBefore(layer, this.options.hitBefore);
      this.applyFrameBounds();
    }, 5000);
  }

  private clearFallback(): void {
    if (this.fallbackTimer !== null) {
      window.clearTimeout(this.fallbackTimer);
      this.fallbackTimer = null;
    }
    this.fallback?.remove();
    this.fallback = null;
  }

  /** Rectangle of the selected monitor in shell CSS pixels. */
  private displayBox(): { left: number; top: number; width: number; height: number } {
    return companionFrameBox(this.display, {
      width: window.innerWidth,
      height: window.innerHeight,
    });
  }

  /**
   * Constrain the scene iframe to one physical monitor. The frame is the
   * scene's viewport, so this also fixes multi-monitor placement and gives the
   * page's own resize handler a chance to clamp saved off-screen positions.
   */
  private applyFrameBounds(): void {
    const box = this.displayBox();
    this.frameBox = null;
    if (this.frame !== null) {
      this.frame.style.left = `${box.left}px`;
      this.frame.style.top = `${box.top}px`;
      this.frame.style.width = `${box.width}px`;
      this.frame.style.height = `${box.height}px`;
      this.frame.style.right = "auto";
      this.frame.style.bottom = "auto";
    }
    if (this.fallback !== null) {
      this.fallback.style.left = `${box.left}px`;
      this.fallback.style.top = `${box.top}px`;
      this.fallback.style.width = `${box.width}px`;
      this.fallback.style.height = `${box.height}px`;
      this.fallback.style.right = "auto";
      this.fallback.style.bottom = "auto";
    }
  }

  /**
   * Reset the scene. A fresh load puts every creature back inside the current
   * monitor instead of keeping an off-screen position from a previous layout.
   */
  recenter(): void {
    const frame = this.frame;
    if (frame === null || this.signature === "") return;
    this.ready = false;
    this.readyRepairs = 0;
    this.remotePets = [];
    this.remoteWidth = 0;
    this.remoteHeight = 0;
    this.speciesNames.clear();
    frame.classList.remove("ready");
    const params = new URLSearchParams(this.signature);
    params.set("_", String(Date.now()));
    frame.src = this.companionUrl(params);
    this.frameBox = null;
    this.applyFrameBounds();
    this.resetHits();
    this.scheduleHide();
  }

  /** Pet a creature by id; used by the context menu. */
  greet(petId: number): void {
    const pet = this.findPet(petId);
    if (pet === null) return;
    this.emitPet(petId, "greet");
    const app = this.lumen();
    if (app === null) return;
    try {
      pet.emote?.("♥");
      pet.pop = Math.max(pet.pop || 1, 1.18);
      pet.joy = Math.min(1, (pet.joy || 0.5) + 0.12);
      pet.happyT = 2.4;
      app.AUDIO?.ensure?.();
      app.AUDIO?.pluck?.(pet.hue);
      app.WORLD?.burst?.(pet.pos.x, pet.pos.y, pet.hue, 12, 80);
    } catch {
      // The scene may be reloading; a missed pat is harmless.
    }
  }

  /** Close the native chat without touching the scene. */
  dismiss(): void {
    this.closeChat();
  }

  /** Send a shell/user event to the desktop creatures. */
  emit(kind: string, payload: Record<string, unknown> = {}): void {
    try {
      this.frame?.contentWindow?.postMessage(
        { type: "infinity-companion-event", kind, payload },
        "*",
      );
    } catch {
      // The scene may be loading or already gone.
    }
  }

  /** Pause the scene while the desktop is covered (for example, lock screen). */
  setPaused(paused: boolean): void {
    try {
      this.frame?.contentWindow?.postMessage(
        { type: "infinity-companion-pause", paused },
        "*",
      );
    } catch {
      // The frame may be navigating or already gone.
    }
  }

  /** True when a message came from the desktop scene or the chat frame. */
  ownsSource(source: MessageEventSource | null): boolean {
    return (
      source !== null &&
      (source === this.frame?.contentWindow || source === this.chatFrame?.contentWindow)
    );
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    document.removeEventListener("pointerdown", this.outside, true);
    document.removeEventListener("keydown", this.escape, true);
    document.removeEventListener("visibilitychange", this.onVisibilityChange);
    window.removeEventListener("resize", this.onResize);
    window.removeEventListener("blur", this.releasePointerState);
    window.removeEventListener("message", this.onMessage);
    this.cancelDrag();
    this.stop();
  }

  /* ------------------------------------------------------------------ */
  /* Frame and layers                                                    */
  /* ------------------------------------------------------------------ */

  /**
   * Build an embed URL with the parameters in both the query and the hash.
   * Domicile loads the shell as a module from `domicile://shell/`; some engine
   * builds normalise iframe URLs and drop the query string.  The page reads
   * either form, so the desktop stays transparent even in that case.
   */
  private companionUrl(params: URLSearchParams): string {
    return companionEmbedUrl(
      COMPANION_URL,
      params,
      typeof location === "undefined" ? "http://127.0.0.1:8787/" : location.href,
    );
  }

  private ensureFrame(settings: Settings): void {
    const params = new URLSearchParams({
      embed: "desktop",
      quiet: settings.companionPopups ? "0" : "1",
      ai: settings.companionAi ? "1" : "0",
      agent: settings.companionAgent ? "1" : "0",
      species: settings.companionSpecies,
      count: String(settings.companionCount),
    });
    const signature = params.toString();
    const loadParams = new URLSearchParams(params);
    // A fresh URL defeats bfcache on re-enable: a restored page keeps the old
    // timers and may never announce itself, which made the companion frame
    // invisible on every other toggle.
    loadParams.set("_", String(Date.now()));
    const url = this.companionUrl(loadParams);

    if (this.frame === null) {
      const frame = h("iframe", {
        class: "companion-desktop-frame",
        attrs: {
          title: this.options.t("companion.title"),
          "aria-hidden": "true",
          tabindex: "-1",
          allow: "autoplay",
        },
      }) as HTMLIFrameElement;
      frame.addEventListener("load", () => {
        this.resetHits();
        this.syncHits();
        // Same-origin previews stop the page from painting a black island
        // even if an old page does not send the ready message.
        window.setTimeout(() => {
          if (this.ready) return;
          try {
            const doc = frame.contentDocument;
            if (doc?.documentElement.classList.contains("embed-desktop") === true) {
              this.markReady();
            }
          } catch {
            // Cross-origin frames rely on the postMessage handshake.
          }
        }, 120);
        // The load event means the page exists even if its ready message was
        // lost (cached page, a busy main thread).  Reload it once with a fresh
        // URL instead of showing a frame whose embed mode may be wrong.
        window.setTimeout(() => {
          if (this.frame !== frame || this.ready) return;
          this.reloadFrame();
        }, 1200);
      });
      this.frame = frame;
      this.options.desktop.insertBefore(frame, this.options.hitBefore);
      this.applyFrameBounds();
    }

    if (signature !== this.signature) {
      this.signature = signature;
      if (this.reloadTimer !== null) {
        window.clearTimeout(this.reloadTimer);
        this.reloadTimer = null;
      }
      this.ready = false;
      this.readyRepairs = 0;
      this.remotePets = [];
      this.remoteWidth = 0;
      this.remoteHeight = 0;
      this.speciesNames.clear();
      this.frame.classList.remove("ready");
      this.frame.src = url;
      this.resetHits();
      this.clearHits();
      this.scheduleHide();
    }
  }

  private markReady(): void {
    if (this.ready || this.frame === null) return;
    this.ready = true;
    this.frameBox = null;
    if (this.hideTimer !== null) window.clearTimeout(this.hideTimer);
    this.hideTimer = null;
    this.clearFallback();
    this.frame?.classList.add("ready");
    // Reduced motion or a frame that finished loading after `start()` may not
    // have hit circles yet; refresh them once the scene is known.
    this.syncHits();
  }

  /** Retry with backoff when the page loaded without its ready handshake. */
  private reloadFrame(): void {
    if (this.frame === null || this.signature === "" || this.readyRepairs >= 4) {
      return;
    }
    if (this.reloadTimer !== null) return;
    const attempt = this.readyRepairs;
    this.readyRepairs += 1;
    const delay = [1200, 2500, 5000, 10000][attempt] ?? 10000;
    this.reloadTimer = window.setTimeout(() => {
      this.reloadTimer = null;
      if (this.frame === null || this.ready || this.destroyed) return;
      const params = new URLSearchParams(this.signature);
      params.set("_", String(Date.now()));
      this.ready = false;
      this.frame.classList.remove("ready");
      this.frame.src = this.companionUrl(params);
      this.scheduleHide();
    }, delay);
  }

  private scheduleHide(): void {
    if (this.hideTimer !== null) window.clearTimeout(this.hideTimer);
    this.hideTimer = window.setTimeout(() => {
      this.hideTimer = null;
      if (!this.ready) this.frame?.classList.remove("ready");
    }, 8000);
  }

  private applyRemoteState(data: {
    width?: unknown;
    height?: unknown;
    pets?: unknown;
  }): void {
    const width = Number(data.width);
    const height = Number(data.height);
    if (Number.isFinite(width) && width > 0) this.remoteWidth = width;
    if (Number.isFinite(height) && height > 0) this.remoteHeight = height;
    const pets: LumenPet[] = [];
    for (const item of parseCompanionPetState(data.pets)) {
      if (item.species !== "") this.speciesNames.set(item.id, item.species);
      pets.push({
        id: item.id,
        name: item.name,
        sp: item.sp,
        hue: item.hue,
        state: item.state,
        sleeping: item.sleeping,
        drawX: item.drawX,
        drawY: item.drawY,
        rCur: item.rCur,
        pos: { x: item.drawX, y: item.drawY },
        target: { x: item.drawX, y: item.drawY },
        vel: { x: 0, y: 0 },
        joy: item.joy,
        energy: item.energy,
        pop: 1,
      });
    }
    this.remotePets = pets;
  }

  private emitPet(
    petId: number,
    action: string,
    payload: Record<string, unknown> = {},
  ): void {
    try {
      this.frame?.contentWindow?.postMessage(
        { type: "infinity-companion-pet", action, petId, ...payload },
        "*",
      );
    } catch {
      // The frame may be navigating or already gone.
    }
  }

  private ensureLayers(): void {
    if (this.hits === null) {
      this.hits = h("div", {
        class: "companion-hits",
        attrs: { role: "group", "aria-label": this.options.t("companion.title") },
      });
      this.options.desktop.insertBefore(this.hits, this.options.hitBefore);
    }
    if (this.chatLayer === null) {
      this.chatLayer = h("div", { class: "companion-chat-layer" });
      this.options.desktop.insertBefore(this.chatLayer, this.options.bubbleBefore);
    }
  }

  private start(): void {
    if (this.raf !== null) return;
    this.syncHits();
    // Static/reduced-motion pets do not need a 60 fps hit-test loop, but they
    // still need periodic hit-circle sync once the scene announces itself.
    if (typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      if (this.timer === null) {
        this.timer = window.setInterval(() => {
          if (document.visibilityState === "visible") this.syncHits();
        }, 250);
      }
      return;
    }
    let lastSync = 0;
    const tick = (now: number): void => {
      if (this.raf === null) return;
      this.raf = requestAnimationFrame(tick);
      if (document.visibilityState !== "visible") return;
      if (now - lastSync < 33) return;
      lastSync = now;
      this.lastFrameTick = now;
      this.syncHits();
    };
    this.raf = requestAnimationFrame(tick);
    // If the compositor throttles requestAnimationFrame, this fallback keeps
    // the hit circles glued to the creatures at 30 fps.
    this.timer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      if (performance.now() - this.lastFrameTick < 100) return;
      this.syncHits();
    }, 33);
  }

  private stop(): void {
    if (this.raf !== null) cancelAnimationFrame(this.raf);
    this.raf = null;
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    if (this.hideTimer !== null) window.clearTimeout(this.hideTimer);
    this.hideTimer = null;
    if (this.reloadTimer !== null) window.clearTimeout(this.reloadTimer);
    this.reloadTimer = null;
    this.clearFallback();
    this.enabled = false;
    this.ready = false;
    this.readyRepairs = 0;
    this.remotePets = [];
    this.remoteWidth = 0;
    this.remoteHeight = 0;
    this.speciesNames.clear();
    this.lastSync = 0;
    this.lastFrameTick = 0;
    this.closeChat();
    this.clearHits();
    this.hits?.remove();
    this.hits = null;
    this.chatLayer?.remove();
    this.chatLayer = null;
    this.frame?.remove();
    this.frame = null;
    this.signature = "";
    this.drag = null;
    this.hoveredId = 0;
  }

  /* ------------------------------------------------------------------ */
  /* Scene access and hit targets                                        */
  /* ------------------------------------------------------------------ */

  private lumenOf(frame: HTMLIFrameElement | null): LumenApp | null {
    if (frame === null) return null;
    try {
      const win = frame.contentWindow as (Window & { LUMEN_APP?: LumenApp }) | null;
      return win?.LUMEN_APP ?? null;
    } catch {
      return null;
    }
  }

  private lumen(): LumenApp | null {
    return this.lumenOf(this.frame);
  }

  private findPet(petId: number): LumenPet | null {
    const pets = this.lumen()?.WORLD?.pets ?? this.remotePets;
    return pets.find((pet) => pet.id === petId) ?? null;
  }

  /**
   * The companion frame is `position: fixed; inset: 0`, so its viewport box
   * only changes on resize.  Caching it removes one forced layout from the
   * 30 fps hit-test loop (and from every drag pointermove).
   */
  private frameBounds(): FrameBox | null {
    if (this.frameBox !== null) return this.frameBox;
    const frame = this.frame;
    if (frame === null) return null;
    const rect = frame.getBoundingClientRect();
    const box = {
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
    };
    // Do not cache a zero-size box: the frame may still be hidden while its
    // document loads, and the next tick should measure again.
    if (box.width >= 1 && box.height >= 1) this.frameBox = box;
    return box;
  }

  private syncHits(): void {
    const frame = this.frame;
    if (frame === null) return;
    const app = this.lumen();
    const pets = (app?.WORLD?.pets ?? this.remotePets).filter(
      (pet) => pet.preview !== true,
    );
    if (pets.length === 0) {
      this.clearHits();
      if (this.chatPetId !== 0) this.closeChat();
      return;
    }

    if (this.chatPetId !== 0 && !pets.some((pet) => pet.id === this.chatPetId)) {
      this.closeChat();
    }
    if (this.chatFrame !== null && this.chatPetId !== 0) {
      try {
        const chat = this.lumenOf(this.chatFrame)?.CHAT;
        if (
          chat !== undefined &&
          chat.pet == null &&
          performance.now() - this.chatOpenedAt > 1200
        ) {
          this.closeChat();
        }
      } catch {
        // The chat frame may be navigating.
      }
    }

    const box = this.frameBounds();
    if (box === null || box.width < 1 || box.height < 1) return;
    let innerWidth = this.remoteWidth;
    let innerHeight = this.remoteHeight;
    if (innerWidth < 1 || innerHeight < 1) {
      try {
        innerWidth = frame.contentWindow?.innerWidth || box.width;
        innerHeight = frame.contentWindow?.innerHeight || box.height;
      } catch {
        innerWidth = box.width;
        innerHeight = box.height;
      }
    }
    const scaleX = box.width / Math.max(1, innerWidth);
    const scaleY = box.height / Math.max(1, innerHeight);
    const seen = new Set<number>();

    for (const pet of pets) {
      seen.add(pet.id);
      const x = box.left + pet.drawX * scaleX;
      const y = box.top + pet.drawY * scaleY;
      const diameter = Math.round(Math.max(60, Math.min(160, pet.rCur * 2.5)));
      let hit = this.hitButtons.get(pet.id);
      if (hit === undefined) {
        hit = this.createHit(pet.id);
        this.hitButtons.set(pet.id, hit);
        this.hits?.append(hit);
      }
      if (hit.dataset.diameter !== String(diameter)) {
        hit.dataset.diameter = String(diameter);
        hit.style.width = `${diameter}px`;
        hit.style.height = `${diameter}px`;
      }
      const hue = String(pet.hue);
      if (hit.dataset.hue !== hue) {
        hit.dataset.hue = hue;
        hit.style.setProperty("--pet-hue", hue);
      }
      const label = `${this.options.t("companion.pet.pet")}: ${pet.name}`;
      if (hit.dataset.label !== label) {
        hit.dataset.label = label;
        hit.setAttribute("aria-label", label);
      }
      const previous = this.hitPlacements.get(pet.id);
      if (
        previous === undefined ||
        previous.x !== x ||
        previous.y !== y ||
        previous.diameter !== diameter
      ) {
        const radius = diameter / 2;
        hit.style.transform = `translate3d(${x - radius}px, ${y - radius}px, 0)`;
        this.hitPlacements.set(pet.id, { x, y, diameter });
      }
      if (this.hoveredId === pet.id && app?.WORLD !== undefined) {
        app.WORLD.hovered = pet;
      }
    }

    for (const [id, hit] of [...this.hitButtons]) {
      if (seen.has(id)) continue;
      if (this.hoveredId === id) this.clearHovered(id);
      hit.remove();
      this.hitButtons.delete(id);
      this.hitPlacements.delete(id);
    }
  }

  private createHit(petId: number): HTMLButtonElement {
    const button = h("button", {
      class: "companion-hit",
      attrs: {
        type: "button",
        "aria-label": this.options.t("companion.pet.pet"),
      },
    }) as HTMLButtonElement;
    button.addEventListener("pointerenter", () => this.setHovered(petId));
    button.addEventListener("pointerleave", () => this.clearHovered(petId));
    button.addEventListener("pointerdown", (event) => this.onHitDown(event, petId));
    button.addEventListener("pointermove", (event) => this.onHitMove(event));
    button.addEventListener("pointerup", (event) => this.onHitUp(event));
    button.addEventListener("pointercancel", (event) => this.cancelDrag(event.pointerId));
    button.addEventListener("lostpointercapture", (event) => this.cancelDrag(event.pointerId));
    button.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const pet = this.findPet(petId);
      if (pet !== null) this.options.onContextMenu(this.petInfo(pet), event);
    });
    return button;
  }

  private clearHits(): void {
    this.cancelDrag();
    for (const [id, hit] of this.hitButtons) {
      if (this.hoveredId === id) this.clearHovered(id);
      hit.remove();
    }
    this.hitButtons.clear();
    this.hitPlacements.clear();
  }

  private resetHits(): void {
    this.clearHits();
    if (this.chatPetId !== 0) this.closeChat();
  }

  private setHovered(petId: number): void {
    const pet = this.findPet(petId);
    if (pet === null) return;
    this.hoveredId = petId;
    const app = this.lumen();
    if (app?.WORLD !== undefined) app.WORLD.hovered = pet;
    this.emitPet(petId, "hover", { hovered: true });
  }

  private clearHovered(petId: number): void {
    if (this.hoveredId !== petId) return;
    this.hoveredId = 0;
    const app = this.lumen();
    if (app?.WORLD !== undefined && app.WORLD.hovered?.id === petId) {
      app.WORLD.hovered = null;
    }
    this.emitPet(petId, "hover", { hovered: false });
  }

  /* ------------------------------------------------------------------ */
  /* Pointer interaction                                                 */
  /* ------------------------------------------------------------------ */

  private onHitDown(event: PointerEvent, petId: number): void {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const pet = this.findPet(petId);
    const button = this.hitButtons.get(petId);
    if (pet === null || button === undefined) return;
    // A previous gesture may have lost its pointerup over another surface.
    this.cancelDrag();
    try {
      button.setPointerCapture(event.pointerId);
    } catch {
      // Synthetic pointers and older engines may not support capture.
    }
    this.closeChat();
    this.drag = {
      petId,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
    };
    this.setHovered(petId);
  }

  private onHitMove(event: PointerEvent): void {
    const drag = this.drag;
    if (drag === null || drag.pointerId !== event.pointerId) return;
    if (event.buttons === 0) {
      this.cancelDrag(event.pointerId);
      return;
    }
    if (
      !drag.moved &&
      Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > 4
    ) {
      drag.moved = true;
    }
    if (!drag.moved) return;
    // Coalesce to one update per display frame.  Raw pointermove can fire at
    // 500-1000 Hz; posting a message and writing styles for each event made
    // dragging heavy on high-polling mice.
    this.hitMovePoint = { petId: drag.petId, x: event.clientX, y: event.clientY };
    if (this.hitMoveFrame !== null) return;
    this.hitMoveFrame = requestAnimationFrame(() => {
      this.hitMoveFrame = null;
      const point = this.hitMovePoint;
      this.hitMovePoint = null;
      if (point !== null) this.applyHitMove(point.petId, point.x, point.y);
    });
  }

  private applyHitMove(petId: number, clientX: number, clientY: number): void {
    const pet = this.findPet(petId);
    const frame = this.frame;
    if (pet === null || frame === null) return;
    const box = this.frameBounds();
    if (box === null || box.width < 1 || box.height < 1) return;
    let innerWidth = this.remoteWidth;
    let innerHeight = this.remoteHeight;
    if (innerWidth < 1 || innerHeight < 1) {
      try {
        innerWidth = frame.contentWindow?.innerWidth || box.width;
        innerHeight = frame.contentWindow?.innerHeight || box.height;
      } catch {
        innerWidth = box.width;
        innerHeight = box.height;
      }
    }
    const x = ((clientX - box.left) / box.width) * innerWidth;
    const y = ((clientY - box.top) / box.height) * innerHeight;
    pet.pos.x = Math.max(16, Math.min(innerWidth - 16, x));
    pet.pos.y = Math.max(16, Math.min(innerHeight - 16, y));
    pet.target.x = pet.pos.x;
    pet.target.y = pet.pos.y;
    pet.vel.x = 0;
    pet.vel.y = 0;
    pet.drawX = pet.pos.x;
    pet.drawY = pet.pos.y;
    pet.state = "idle";
    pet.stateT = 1;
    pet.stateAge = 0;
    this.emitPet(petId, "move", { x: pet.pos.x, y: pet.pos.y });
    const hit = this.hitButtons.get(petId);
    if (hit !== undefined) {
      // Use the diameter cached on the element instead of offsetWidth, which
      // forced a synchronous layout on every pointermove.
      const diameter = Number(hit.dataset.diameter) || 80;
      const radius = diameter / 2;
      hit.style.transform = `translate3d(${clientX - radius}px, ${clientY - radius}px, 0)`;
      this.hitPlacements.set(petId, { x: clientX, y: clientY, diameter });
    }
  }

  private flushHitMove(): void {
    if (this.hitMoveFrame !== null) {
      cancelAnimationFrame(this.hitMoveFrame);
      this.hitMoveFrame = null;
    }
    const point = this.hitMovePoint;
    this.hitMovePoint = null;
    if (point !== null) this.applyHitMove(point.petId, point.x, point.y);
  }

  /** End a drag without treating it as a click. */
  private cancelDrag(pointerId?: number): void {
    const drag = this.drag;
    if (drag === null) {
      if (this.hitMoveFrame !== null) {
        cancelAnimationFrame(this.hitMoveFrame);
        this.hitMoveFrame = null;
      }
      this.hitMovePoint = null;
      return;
    }
    if (pointerId !== undefined && drag.pointerId !== pointerId) return;
    const button = this.hitButtons.get(drag.petId);
    try {
      if (button?.hasPointerCapture(drag.pointerId) === true) {
        button.releasePointerCapture(drag.pointerId);
      }
    } catch {
      // Ignore capture state from synthetic or cancelled pointers.
    }
    this.drag = null;
    if (this.hitMoveFrame !== null) {
      cancelAnimationFrame(this.hitMoveFrame);
      this.hitMoveFrame = null;
    }
    this.hitMovePoint = null;
  }

  private onHitUp(event: PointerEvent): void {
    const drag = this.drag;
    if (drag === null || drag.pointerId !== event.pointerId) return;
    if (drag.moved) {
      // Apply the last coalesced position before deciding whether this was a
      // click and before clearing the drag state.
      this.hitMovePoint = { petId: drag.petId, x: event.clientX, y: event.clientY };
      this.flushHitMove();
    }
    const clicked = !drag.moved;
    this.drag = null;
    const button = this.hitButtons.get(drag.petId);
    try {
      if (button?.hasPointerCapture(event.pointerId) === true) {
        button.releasePointerCapture(event.pointerId);
      }
    } catch {
      // Ignore capture state from synthetic or cancelled pointers.
    }
    if (clicked) {
      this.emitPet(drag.petId, "click");
      this.toggleChat(drag.petId);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Original LUMEN chat in a native layer                               */
  /* ------------------------------------------------------------------ */

  private toggleChat(petId: number): void {
    if (this.chatPetId === petId) {
      this.closeChat();
      return;
    }
    const pet = this.findPet(petId);
    if (pet === null) return;
    this.closeChat();
    const frame = this.ensureChatFrame();
    this.chatPetId = petId;
    this.chatOpenedAt = performance.now();
    this.freezePet(petId);

    const params = new URLSearchParams({
      embed: "chat",
      quiet: this.popups ? "0" : "1",
      ai: this.ai ? "1" : "0",
      agent: this.agent ? "1" : "0",
      pet: pet.name,
      species: pet.sp,
      hue: String(pet.hue),
    });
    frame.src = this.companionUrl(params);
    const display = this.displayBox();
    frame.style.width = `${Math.min(CHAT_WIDTH, display.width - 24)}px`;
    frame.style.height = `${Math.min(CHAT_HEIGHT, display.height - 24, window.innerHeight - 24)}px`;
    this.positionChatFor(pet);
  }

  private ensureChatFrame(): HTMLIFrameElement {
    const frame = h("iframe", {
      class: "companion-chat-frame",
      attrs: {
        title: this.options.t("companion.title"),
        "aria-label": this.options.t("companion.title"),
        allow: "autoplay",
      },
    }) as HTMLIFrameElement;
    frame.addEventListener("load", () => {
      this.observeChat();
      window.setTimeout(() => this.observeChat(), 320);
      window.setTimeout(() => this.observeChat(), 1200);
    });
    this.chatFrame = frame;
    this.chatLayer?.append(frame);
    // Answers can grow the message list after load, so keep the iframe in
    // sync with the real chat card instead of clipping the composer.
    this.chatTimer = window.setInterval(() => this.fitChatFrame(), 300);
    return frame;
  }

  private observeChat(): void {
    const frame = this.chatFrame;
    if (frame === null) return;
    try {
      const chat = frame.contentWindow?.document.querySelector<HTMLElement>(".chat");
      if (chat === null || chat === undefined) return;
      this.chatObserver?.disconnect();
      this.chatObserver = new ResizeObserver(() => this.fitChatFrame());
      this.chatObserver.observe(chat);
      this.fitChatFrame();
    } catch {
      // The chat document is still navigating.
    }
  }

  private fitChatFrame(): void {
    const frame = this.chatFrame;
    if (frame === null || this.chatPetId === 0) return;
    try {
      const chat = frame.contentWindow?.document.querySelector<HTMLElement>(".chat");
      if (chat === null || chat === undefined) return;
      const height = Math.ceil(chat.getBoundingClientRect().height) + 24;
      if (height > 160) {
        const display = this.displayBox();
        const next = Math.min(display.height - 24, window.innerHeight - 24, height);
        if (Math.abs(frame.offsetHeight - next) > 1) {
          frame.style.height = `${next}px`;
          const pet = this.findPet(this.chatPetId);
          if (pet !== null) this.positionChatFor(pet);
        }
      }
    } catch {
      // The chat document may still be loading.
    }
  }

  private positionChatFor(pet: LumenPet): void {
    const frame = this.chatFrame;
    const overlay = this.frame;
    if (frame === null || overlay === null) return;
    const rect = overlay.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return;
    let innerWidth = this.remoteWidth;
    let innerHeight = this.remoteHeight;
    if (innerWidth < 1 || innerHeight < 1) {
      try {
        innerWidth = overlay.contentWindow?.innerWidth || rect.width;
        innerHeight = overlay.contentWindow?.innerHeight || rect.height;
      } catch {
        innerWidth = rect.width;
        innerHeight = rect.height;
      }
    }
    const x = rect.left + pet.drawX * (rect.width / Math.max(1, innerWidth));
    const y = rect.top + pet.drawY * (rect.height / Math.max(1, innerHeight));
    const width = frame.offsetWidth || CHAT_WIDTH;
    const display = this.displayBox();
    const height = frame.offsetHeight || Math.min(
      CHAT_HEIGHT,
      display.height - 24,
      window.innerHeight - 24,
    );
    let left = x + Math.max(28, pet.rCur) + 16;
    if (left + width > display.left + display.width - 12) left = x - width - 16;
    const minLeft = display.left + 12;
    const maxLeft = display.left + display.width - width - 12;
    left = Math.max(minLeft, Math.min(maxLeft, left));
    const top = Math.max(
      display.top + 12,
      Math.min(display.top + display.height - height - 12, y - height * 0.38),
    );
    frame.style.left = `${left}px`;
    frame.style.top = `${top}px`;
  }

  private closeChat(): void {
    this.unfreezePet();
    this.chatPetId = 0;
    this.chatOpenedAt = 0;
    this.chatObserver?.disconnect();
    this.chatObserver = null;
    if (this.chatTimer !== null) window.clearInterval(this.chatTimer);
    this.chatTimer = null;
    this.chatFrame?.remove();
    this.chatFrame = null;
  }

  private freezePet(petId: number): void {
    if (this.frozenPetId !== 0 && this.frozenPetId !== petId) this.unfreezePet();
    const pet = this.findPet(petId);
    if (pet === null) return;
    this.frozenPetId = petId;
    this.emitPet(petId, "freeze");
    pet.state = "idle";
    pet.stateT = 1e9;
    pet.stateAge = 0;
    pet.target.x = pet.pos.x;
    pet.target.y = pet.pos.y;
    pet.vel.x = 0;
    pet.vel.y = 0;
  }

  private unfreezePet(): void {
    const petId = this.frozenPetId;
    this.frozenPetId = 0;
    if (petId === 0) return;
    this.emitPet(petId, "unfreeze");
    const pet = this.findPet(petId);
    if (pet === null) return;
    pet.stateT = Math.min(pet.stateT ?? 0, 1.2);
    pet.stateAge = 0;
  }

  private petInfo(pet: LumenPet): CompanionPet {
    const app = this.lumen();
    return {
      id: pet.id,
      name: pet.name,
      species: app?.SP?.[pet.sp]?.name ?? this.speciesNames.get(pet.id) ?? pet.sp,
      speciesId: pet.sp,
      hue: pet.hue,
      state: pet.state,
      sleeping: pet.sleeping,
    };
  }
}
