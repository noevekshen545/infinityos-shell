/**
 * Domicile mini music player.
 *
 * The shell owns playback (through playerctl) and feeds a `MiniPlayerTrack`
 * into `MiniPlayer` / `DockEqualizer`. This module only renders metadata,
 * transport controls and the animated equalizer strip — there is deliberately
 * no <audio> element here.
 */

import { h, icon } from "./dom";
import { FloatingPanel } from "./floating-panel";
import "./mini-player.css";

type Lang = "ru" | "en";

export type MiniPlayerTrack = {
  active: boolean;
  playing: boolean;
  title: string;
  artist: string;
  album?: string;
  artUrl?: string;
  player?: string;
  position: number; // seconds
  duration: number; // seconds
  volume?: number; // 0..1
  shuffle?: boolean;
  repeat?: "none" | "track" | "playlist" | "on" | "off";
};

export type MiniPlayerTrackInfo = {
  id: string;
  title: string;
  lang: string;
  codec: string;
  selected: boolean;
};

export type MiniPlayerTracks = {
  audio: MiniPlayerTrackInfo[];
  subtitle: MiniPlayerTrackInfo[];
  audio_selected: string;
  subtitle_selected: string;
};

/** One row of the player queue, as reported by the media backend. */
export type MiniPlayerQueueItem = {
  title: string;
  path?: string;
  artist?: string;
  duration?: number;
};

export type MiniPlayerQueue = {
  items: MiniPlayerQueueItem[];
  /** Index of the track that is playing right now, or -1 when unknown. */
  index: number;
};

export type MiniPlayerActions = {
  playPause: () => void;
  previous: () => void;
  next: () => void;
  seek: (seconds: number) => void;
  volume: (value: number) => void;
  speed?: (value: number) => void;
  tracks?: () => Promise<MiniPlayerTracks>;
  audioTrack?: (id: string) => void;
  subtitleTrack?: (id: string) => void;
  toggleShuffle?: () => void;
  cycleRepeat?: () => void;
  /** Stop playback (not just pause) when the window is closed. */
  stop?: () => void;
  /** Queue of the media backend; omitted when the player cannot expose one. */
  queue?: () => Promise<MiniPlayerQueue>;
  /** Jump to a queue row (0-based, in the order returned by `queue`). */
  queueSelect?: (index: number) => void;
  /** Hand playback over to the full Media application. */
  openPlayer?: () => void;
  collapse: () => void; // hide the window and return to the dock
  close: () => void;
};

type MiniPlayerOptions = {
  host: HTMLElement;
  lang: Lang;
  track: MiniPlayerTrack;
  actions: MiniPlayerActions;
};

type DockEqualizerOptions = {
  lang: Lang;
  onOpen: () => void;
  onToggle?: () => void;
};

type Text = {
  nowPlaying: string;
  paused: string;
  player: string;
  play: string;
  pause: string;
  previous: string;
  next: string;
  shuffle: string;
  shuffleOn: string;
  shuffleOff: string;
  repeat: string;
  repeatOff: string;
  repeatAll: string;
  repeatOne: string;
  mute: string;
  unmute: string;
  volume: string;
  collapse: string;
  expand: string;
  openApp: string;
  queue: string;
  queueEmpty: string;
  queueUnavailable: string;
  close: string;
  seek: string;
  speed: string;
  tracks: string;
  audioTrack: string;
  subtitles: string;
  nothing: string;
  nothingHint: string;
  unknownTitle: string;
  unknownArtist: string;
  openPlayer: string;
};

const TEXT: Record<Lang, Text> = {
  ru: {
    nowPlaying: "Сейчас играет",
    paused: "Пауза",
    player: "Плеер",
    play: "Воспроизвести",
    pause: "Пауза",
    previous: "Предыдущий трек",
    next: "Следующий трек",
    shuffle: "Перемешать",
    shuffleOn: "Перемешать: вкл.",
    shuffleOff: "Перемешать: выкл.",
    repeat: "Повтор",
    repeatOff: "Повтор: выкл.",
    repeatAll: "Повтор плейлиста",
    repeatOne: "Повтор трека",
    mute: "Выключить звук",
    unmute: "Включить звук",
    volume: "Громкость",
    collapse: "Свернуть в док",
    expand: "Развернуть",
    openApp: "Открыть в Медиа",
    queue: "Очередь",
    queueEmpty: "Очередь пуста",
    queueUnavailable: "Плеер не сообщает очередь",
    close: "Закрыть",
    seek: "Перемотка",
    speed: "Скорость",
    tracks: "Дорожки",
    audioTrack: "Аудиодорожка",
    subtitles: "Субтитры",
    nothing: "Ничего не играет",
    nothingHint: "Запустите музыку, чтобы начать",
    unknownTitle: "Без названия",
    unknownArtist: "Неизвестный исполнитель",
    openPlayer: "Открыть плеер",
  },
  en: {
    nowPlaying: "Now playing",
    paused: "Paused",
    player: "Player",
    play: "Play",
    pause: "Pause",
    previous: "Previous track",
    next: "Next track",
    shuffle: "Shuffle",
    shuffleOn: "Shuffle on",
    shuffleOff: "Shuffle off",
    repeat: "Repeat",
    repeatOff: "Repeat off",
    repeatAll: "Repeat playlist",
    repeatOne: "Repeat track",
    mute: "Mute",
    unmute: "Unmute",
    volume: "Volume",
    collapse: "Collapse to dock",
    expand: "Expand",
    openApp: "Open in Media",
    queue: "Queue",
    queueEmpty: "Queue is empty",
    queueUnavailable: "The player does not expose a queue",
    close: "Close",
    seek: "Seek",
    speed: "Speed",
    tracks: "Tracks",
    audioTrack: "Audio track",
    subtitles: "Subtitles",
    nothing: "Nothing is playing",
    nothingHint: "Start some music to begin",
    unknownTitle: "Untitled",
    unknownArtist: "Unknown artist",
    openPlayer: "Open player",
  },
};

const ICONS = {
  music:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5.2L20 3v12.8"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/></svg>',
  shuffle:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m18 3 3 3-3 3"/><path d="M3 6h3.2c1.5 0 2.9.7 3.8 2l4 6c.9 1.3 2.3 2 3.8 2H21"/><path d="m18 15 3 3-3 3"/><path d="M3 18h3.2c1.5 0 2.9-.7 3.8-2l4-6c.9-1.3 2.3-2 3.8-2H21"/></svg>',
  repeat:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m17 2 4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15"/><path d="m7 22-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/></svg>',
  repeatOne:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m17 2 4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15"/><path d="m7 22-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/><path d="M11 10h1.5v4"/></svg>',
} as const;

type InlineIcon = keyof typeof ICONS;

let sourceCounter = 0;

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), Math.max(min, max));

const clamp01 = (value: number): number => clamp(value, 0, 1);

const finite = (value: number, fallback = 0): number =>
  Number.isFinite(value) ? value : fallback;

const formatTime = (seconds: number): string => {
  const total = Math.max(0, Math.floor(finite(seconds)));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`
    : `${minutes}:${String(rest).padStart(2, "0")}`;
};

const setText = (element: HTMLElement, value: string): void => {
  if (element.textContent !== value) element.textContent = value;
};

const setTitle = (element: HTMLElement, value: string): void => {
  if (element.title !== value) element.title = value;
};

const inlineIcon = (name: InlineIcon, size: number): HTMLSpanElement =>
  h("span", {
    class: "ico",
    html: ICONS[name],
    attrs: { "aria-hidden": "true" },
    style: { width: `${size}px`, height: `${size}px` },
  });

const usableArtUrl = (value: string | undefined): string => {
  const url = value?.trim() ?? "";
  if (url === "") return "";
  return /^(data:|https?:\/\/)/i.test(url) ? url : "";
};

const baseName = (value: string): string => {
  const normalized = value.replace(/\\/g, "/").replace(/\/+$/, "");
  const name = normalized.split("/").pop() ?? "";
  return name === "" ? value : name;
};

export class MiniPlayer {
  private readonly options: MiniPlayerOptions;
  private readonly text: Text;
  private readonly titleId: string;
  private readonly floating: FloatingPanel;
  private root!: HTMLElement;
  private headerEl!: HTMLElement;
  private artEl!: HTMLElement;
  private artImage!: HTMLImageElement;
  private kickerEl!: HTMLElement;
  private kickerTextEl!: HTMLElement;
  private titleEl!: HTMLElement;
  private artistEl!: HTMLElement;
  private albumEl!: HTMLElement;
  private albumSepEl!: HTMLElement;
  private seekEl!: HTMLElement;
  private elapsedEl!: HTMLElement;
  private durationEl!: HTMLElement;
  private playButton!: HTMLButtonElement;
  private collapseButton!: HTMLButtonElement;
  private previousButton!: HTMLButtonElement;
  private nextButton!: HTMLButtonElement;
  private shuffleButton: HTMLButtonElement | null = null;
  private repeatButton: HTMLButtonElement | null = null;
  private rateButton: HTMLButtonElement | null = null;
  private rateText: HTMLElement | null = null;
  private tracksButton: HTMLButtonElement | null = null;
  private tracksPanel: HTMLElement | null = null;
  private tracksLoaded = false;
  private queueButton: HTMLButtonElement | null = null;
  private queuePanel: HTMLElement | null = null;
  private queueListEl: HTMLElement | null = null;
  private queueCountEl: HTMLElement | null = null;
  private queueOpen = false;
  private queueLoading = false;
  private queueRequest = 0;
  private queueData: MiniPlayerQueue = { items: [], index: -1 };
  private lastQueueTitle = "";
  private rate = 1;
  private muteButton!: HTMLButtonElement;
  private volumeInput!: HTMLInputElement;

  private track: MiniPlayerTrack;
  private opened = false;
  private destroyed = false;
  private collapsed = false;
  private seeking = false;
  private seekPointerId: number | null = null;
  private seekPreview = 0;
  private volume = 0.8;
  private lastVolume = 0.8;
  private volumeDragging = false;
  private muted: boolean | null = null;
  private playIcon = "";
  private repeatKey = "";
  private artKey: string | null = null;

  private readonly keydown = (event: KeyboardEvent): void => {
    if (!this.opened || event.defaultPrevented) return;
    const key = event.key;
    const target = event.target;
    const onControl =
      target instanceof HTMLElement &&
      target.closest("button, input, textarea, select, a[href], [contenteditable='true']") !== null;
    const onField =
      target instanceof HTMLElement &&
      target.closest("input, textarea, select, a[href], [contenteditable='true']") !== null;

    if (key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      if (this.queueOpen) this.closeQueue();
      else this.requestClose();
      return;
    }
    if (
      !onField &&
      !event.ctrlKey &&
      !event.altKey &&
      !event.metaKey &&
      (key === "q" || key === "Q")
    ) {
      event.preventDefault();
      event.stopPropagation();
      this.toggleQueue();
      return;
    }
    if (!event.ctrlKey && !event.altKey && !event.metaKey && (key === "m" || key === "M")) {
      event.preventDefault();
      event.stopPropagation();
      this.requestCollapse();
      return;
    }
    if (event.ctrlKey || event.altKey || event.metaKey) return;

    if (key === " " || key === "Spacebar") {
      if (onControl) return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat && this.track.active) this.options.actions.playPause();
      return;
    }
    if (key === "ArrowLeft") {
      if (onField) return;
      event.preventDefault();
      event.stopPropagation();
      this.nudge(-5);
      return;
    }
    if (key === "ArrowRight") {
      if (onField) return;
      event.preventDefault();
      event.stopPropagation();
      this.nudge(5);
      return;
    }
    if (event.target === this.seekEl && (key === "Home" || key === "End")) {
      event.preventDefault();
      event.stopPropagation();
      const duration = this.duration();
      this.seekTo(key === "Home" ? 0 : duration, true);
    }
  };

  private readonly seekStart = (event: PointerEvent): void => {
    if (event.button !== 0 || !this.track.active || this.duration() <= 0) return;
    event.preventDefault();
    this.seeking = true;
    this.seekPointerId = event.pointerId;
    this.seekEl.classList.add("is-seeking");
    this.seekEl.focus({ preventScroll: true });
    try {
      this.seekEl.setPointerCapture(event.pointerId);
    } catch {
      // A detached widget cannot capture pointers; visual seeking still works.
    }
    this.seekPreview = this.previewFromEvent(event);
    this.renderProgress();
  };

  private readonly seekMove = (event: PointerEvent): void => {
    if (!this.seeking || event.pointerId !== this.seekPointerId) return;
    event.preventDefault();
    this.seekPreview = this.previewFromEvent(event);
    this.renderProgress();
  };

  private readonly seekEnd = (event: PointerEvent): void => {
    if (!this.seeking || event.pointerId !== this.seekPointerId) return;
    event.preventDefault();
    this.finishSeek(true);
  };

  private readonly seekCancel = (event: PointerEvent): void => {
    if (!this.seeking || event.pointerId !== this.seekPointerId) return;
    this.finishSeek(false);
  };

  private readonly seekLost = (): void => {
    if (this.seeking) this.finishSeek(false);
  };

  constructor(options: MiniPlayerOptions) {
    this.options = options;
    this.text = TEXT[options.lang];
    this.titleId = `mini-player-${++sourceCounter}-title`;
    this.track = { ...options.track };
    if (typeof options.track.volume === "number" && Number.isFinite(options.track.volume)) {
      this.volume = clamp01(options.track.volume);
    }
    if (this.volume > 0) this.lastVolume = this.volume;

    this.build();

    this.floating = new FloatingPanel({
      element: this.root,
      handle: this.headerEl,
      host: this.options.host,
      storageKey: "infinityos.domicile.mini-player.geometry",
      minWidth: 380,
      minHeight: 226,
    });

    this.root.addEventListener("keydown", this.keydown);
    this.seekEl.addEventListener("pointerdown", this.seekStart);
    this.seekEl.addEventListener("pointermove", this.seekMove);
    this.seekEl.addEventListener("pointerup", this.seekEnd);
    this.seekEl.addEventListener("pointercancel", this.seekCancel);
    this.seekEl.addEventListener("lostpointercapture", this.seekLost);
    this.volumeInput.addEventListener("pointerdown", () => {
      this.volumeDragging = true;
    });
    const endVolumeDrag = (): void => {
      this.volumeDragging = false;
      this.renderVolume();
    };
    this.volumeInput.addEventListener("pointerup", endVolumeDrag);
    this.volumeInput.addEventListener("pointercancel", endVolumeDrag);
    this.volumeInput.addEventListener("change", endVolumeDrag);
    this.volumeInput.addEventListener("blur", endVolumeDrag);

    this.root.hidden = true;
    this.render();
  }

  element(): HTMLElement {
    return this.root;
  }

  get isOpen(): boolean {
    return this.opened;
  }

  open(): void {
    if (this.destroyed || this.opened) {
      if (this.opened) this.focus();
      return;
    }
    this.opened = true;
    this.setCollapsed(false);
    this.root.hidden = false;
    this.options.host.append(this.root);
    this.floating.prepare();
    this.render();
    this.root.focus({ preventScroll: true });
  }

  close(): void {
    if (this.queueOpen) this.closeQueue();
    if (!this.opened) return;
    this.opened = false;
    this.volumeDragging = false;
    this.finishSeek(false);
    this.root.remove();
    this.root.hidden = true;
  }

  toggle(): void {
    if (this.opened) this.close();
    else this.open();
  }

  update(track: MiniPlayerTrack): void {
    if (this.destroyed) return;
    this.track = { ...track };
    if (
      !this.volumeDragging &&
      typeof track.volume === "number" &&
      Number.isFinite(track.volume)
    ) {
      this.volume = clamp01(track.volume);
      if (this.volume > 0) this.lastVolume = this.volume;
    }
    this.render();
    const title = (track.title ?? "").trim();
    if (this.queueOpen && title !== this.lastQueueTitle) {
      this.lastQueueTitle = title;
      void this.loadQueue();
    }
  }

  focus(): void {
    if (this.destroyed) return;
    if (!this.opened) {
      this.open();
      return;
    }
    this.setCollapsed(false);
    this.root.focus({ preventScroll: true });
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.queueRequest += 1;
    this.opened = false;
    this.volumeDragging = false;
    this.finishSeek(false);
    this.root.removeEventListener("keydown", this.keydown);
    this.floating.destroy();
    this.root.remove();
  }

  private build(): void {
    this.artImage = h("img", {
      class: "mini-player-art-image",
      attrs: { alt: "", draggable: "false", decoding: "async" },
    }) as HTMLImageElement;
    this.artImage.addEventListener("error", () => {
      if (this.artKey !== null && this.artKey !== "") this.artEl.dataset.art = "fallback";
    });

    const note = h("span", { class: "mini-player-note", attrs: { "aria-hidden": "true" } });
    note.append(inlineIcon("music", 23));
    this.artEl = h(
      "span",
      { class: "mini-player-art", dataset: { art: "fallback" } },
      this.artImage,
      note,
    );

    this.kickerEl = h(
      "span",
      { class: "mini-player-kicker" },
      h("i", { class: "mini-player-status-dot", attrs: { "aria-hidden": "true" } }),
      h("span", { class: "mini-player-kicker-text" }),
    );
    this.kickerTextEl = this.kickerEl.querySelector<HTMLElement>(".mini-player-kicker-text") ?? this.kickerEl;

    this.titleEl = h("span", { class: "mini-player-title", attrs: { id: this.titleId } });
    this.artistEl = h("span", { class: "mini-player-artist" });
    this.albumEl = h("span", { class: "mini-player-album" });
    this.albumSepEl = h("span", {
      class: "mini-player-sep",
      text: "·",
      attrs: { "aria-hidden": "true" },
    });

    const meta = h(
      "span",
      { class: "mini-player-meta" },
      this.kickerEl,
      this.titleEl,
      h("span", { class: "mini-player-sub" }, this.artistEl, this.albumSepEl, this.albumEl),
    );

    const equalizer = h("span", {
      class: "mini-player-eq",
      attrs: { "aria-hidden": "true" },
    });
    for (let index = 0; index < 5; index += 1) equalizer.append(h("i"));

    const expandButton = this.options.actions.openPlayer === undefined
      ? null
      : h("button", {
          class: "mini-player-tool",
          attrs: {
            type: "button",
            title: this.text.openApp,
            "aria-label": this.text.openApp,
            "data-no-drag": "true",
          },
          on: { click: () => this.options.actions.openPlayer?.() },
        }, icon("external", 15));

    this.collapseButton = h("button", {
      class: "mini-player-tool",
      attrs: {
        type: "button",
        title: this.text.collapse,
        "aria-label": this.text.collapse,
        "data-no-drag": "true",
      },
      on: { click: () => this.requestCollapse() },
    }) as HTMLButtonElement;
    this.collapseButton.append(icon("chevronDown", 15));

    const closeButton = h("button", {
      class: "mini-player-tool",
      attrs: {
        type: "button",
        title: this.text.close,
        "aria-label": this.text.close,
        "data-no-drag": "true",
      },
      on: { click: () => this.requestClose() },
    }) as HTMLButtonElement;
    closeButton.append(icon("close", 15));

    this.headerEl = h(
      "header",
      { class: "mini-player-head" },
      this.artEl,
      meta,
      equalizer,
      h("span", { class: "mini-player-tools" }, expandButton, this.collapseButton, closeButton),
    );

    this.seekEl = h("div", {
      class: "mini-player-seek",
      attrs: {
        role: "slider",
        tabindex: "0",
        "aria-label": this.text.seek,
        "aria-valuemin": "0",
        "aria-valuemax": "0",
        "aria-valuenow": "0",
      },
    });
    this.seekEl.append(
      h(
        "span",
        { class: "mini-player-seek-rail" },
        h("span", { class: "mini-player-seek-fill" }),
        h("span", { class: "mini-player-seek-thumb", attrs: { "aria-hidden": "true" } }),
      ),
    );

    this.elapsedEl = h("span", { class: "mini-player-time" });
    this.durationEl = h("span", { class: "mini-player-time mini-player-time-end" });
    const progress = h(
      "div",
      { class: "mini-player-progress" },
      this.elapsedEl,
      this.seekEl,
      this.durationEl,
    );

    this.previousButton = this.transportButton("previous", this.text.previous, 16, () =>
      this.options.actions.previous(),
    );
    this.playButton = h("button", {
      class: "mini-player-play",
      attrs: {
        type: "button",
        title: this.text.play,
        "aria-label": this.text.play,
      },
      on: {
        click: () => {
          if (this.track.active) this.options.actions.playPause();
        },
      },
    }) as HTMLButtonElement;
    this.playButton.append(icon("play", 19));
    this.playIcon = "play";
    this.nextButton = this.transportButton("next", this.text.next, 16, () =>
      this.options.actions.next(),
    );

    if (this.options.actions.toggleShuffle !== undefined) {
      const shuffle = h("button", {
        class: "mini-player-control",
        attrs: {
          type: "button",
          title: this.text.shuffle,
          "aria-label": this.text.shuffle,
          "aria-pressed": "false",
        },
        on: { click: () => this.options.actions.toggleShuffle?.() },
      }) as HTMLButtonElement;
      shuffle.append(inlineIcon("shuffle", 16));
      this.shuffleButton = shuffle;
    }

    if (this.options.actions.cycleRepeat !== undefined) {
      const repeat = h("button", {
        class: "mini-player-control",
        attrs: {
          type: "button",
          title: this.text.repeat,
          "aria-label": this.text.repeat,
          "aria-pressed": "false",
        },
        on: { click: () => this.options.actions.cycleRepeat?.() },
      }) as HTMLButtonElement;
      repeat.append(inlineIcon("repeat", 16));
      this.repeatButton = repeat;
    }

    if (this.options.actions.speed !== undefined) {
      this.rateText = h("span", { text: this.rateLabel() });
      this.rateButton = h("button", {
        class: "mini-player-control mini-player-rate",
        attrs: { type: "button", title: this.text.speed, "aria-label": this.text.speed },
        on: { click: () => this.cycleRate() },
      }, this.rateText) as HTMLButtonElement;
    }

    let tracksPanel: HTMLElement | null = null;
    if (this.options.actions.tracks !== undefined) {
      const audioSelect = h("select", {
        class: "mini-player-select",
        attrs: { "aria-label": this.text.audioTrack },
      }) as HTMLSelectElement;
      const subtitleSelect = h("select", {
        class: "mini-player-select",
        attrs: { "aria-label": this.text.subtitles },
      }) as HTMLSelectElement;
      audioSelect.addEventListener("change", () => {
        this.options.actions.audioTrack?.(audioSelect.value);
      });
      subtitleSelect.addEventListener("change", () => {
        this.options.actions.subtitleTrack?.(subtitleSelect.value);
      });
      const load = async (): Promise<void> => {
        if (this.options.actions.tracks === undefined) return;
        let data: MiniPlayerTracks;
        try {
          data = await this.options.actions.tracks();
        } catch {
          return;
        }
        audioSelect.replaceChildren(h("option", { attrs: { value: "auto" }, text: "auto" }));
        for (const item of data.audio) {
          audioSelect.append(h("option", {
            attrs: { value: item.id },
            text: item.title || item.lang || `#${item.id}`,
          }));
        }
        audioSelect.value = data.audio_selected || "auto";
        subtitleSelect.replaceChildren(h("option", {
          attrs: { value: "no" }, text: this.text.close,
        }));
        for (const item of data.subtitle) {
          subtitleSelect.append(h("option", {
            attrs: { value: item.id },
            text: item.title || item.lang || `#${item.id}`,
          }));
        }
        subtitleSelect.value = data.subtitle_selected || "no";
        this.tracksLoaded = true;
      };
      this.tracksButton = h("button", {
        class: "mini-player-control mini-player-tracks-btn",
        attrs: { type: "button", title: this.text.tracks, "aria-label": this.text.tracks },
        on: {
          click: () => {
            if (tracksPanel === null) return;
            tracksPanel.hidden = !tracksPanel.hidden;
            if (!tracksPanel.hidden) void load();
          },
        },
      }, h("span", { text: "CC" })) as HTMLButtonElement;
      tracksPanel = h("div", { class: "mini-player-track-panel", attrs: { hidden: "" } },
        h("label", {}, h("span", { text: this.text.audioTrack }), audioSelect),
        h("label", {}, h("span", { text: this.text.subtitles }), subtitleSelect));
      this.tracksPanel = tracksPanel;
    }

    if (this.options.actions.queue !== undefined) {
      this.queueButton = h("button", {
        class: "mini-player-control mini-player-queue-btn",
        attrs: {
          type: "button",
          title: this.text.queue,
          "aria-label": this.text.queue,
          "aria-expanded": "false",
        },
        on: { click: () => this.toggleQueue() },
      }, icon("list", 16)) as HTMLButtonElement;
      this.queueCountEl = h("span", { class: "mini-player-queue-count" });
      this.queueListEl = h("div", {
        class: "mini-player-queue-list",
        attrs: { role: "list" },
      });
      const closeQueueButton = h("button", {
        class: "mini-player-queue-close",
        attrs: {
          type: "button",
          title: this.text.close,
          "aria-label": this.text.close,
        },
        on: { click: () => this.closeQueue() },
      }, icon("close", 14));
      this.queuePanel = h(
        "div",
        {
          class: "mini-player-queue",
          attrs: {
            hidden: "",
            role: "dialog",
            "aria-label": this.text.queue,
          },
        },
        h(
          "div",
          { class: "mini-player-queue-head" },
          h(
            "div",
            { class: "mini-player-queue-heading" },
            icon("list", 15),
            h("b", { text: this.text.queue }),
            this.queueCountEl,
          ),
          closeQueueButton,
        ),
        this.queueListEl,
      );
    }

    const controls = h(
      "div",
      { class: "mini-player-controls" },
      this.shuffleButton,
      this.previousButton,
      this.playButton,
      this.nextButton,
      this.repeatButton,
      this.rateButton,
      this.tracksButton,
      this.queueButton,
    );

    this.muteButton = h("button", {
      class: "mini-player-mute",
      attrs: { type: "button", title: this.text.mute, "aria-label": this.text.mute },
      on: { click: () => this.toggleMute() },
    }) as HTMLButtonElement;
    this.muteButton.append(icon("volume", 15));

    this.volumeInput = h("input", {
      class: "mini-player-volume-range",
      attrs: {
        type: "range",
        min: "0",
        max: "100",
        step: "1",
        value: String(Math.round(this.volume * 100)),
        "aria-label": this.text.volume,
      },
      on: {
        input: () => {
          const value = clamp01(finite(Number(this.volumeInput.value)) / 100);
          this.applyVolume(value, true);
        },
      },
    }) as HTMLInputElement;
    this.volumeInput.style.setProperty("--mini-volume", `${Math.round(this.volume * 100)}%`);

    const volume = h(
      "div",
      { class: "mini-player-volume" },
      this.muteButton,
      this.volumeInput,
    );

    const body = h(
      "div",
      { class: "mini-player-body" },
      progress,
      controls,
      this.tracksPanel,
      volume,
    );

    this.root = h(
      "section",
      {
        class: "mini-player",
        attrs: {
          role: "dialog",
          "aria-modal": "false",
          "aria-labelledby": this.titleId,
          tabindex: "-1",
        },
        dataset: { active: "false", playing: "false", state: "idle" },
      },
      this.headerEl,
      body,
      this.queuePanel,
    ) as HTMLElement;
  }

  private rateLabel(): string {
    return `${Number.isInteger(this.rate) ? this.rate : this.rate.toFixed(2).replace(/0$/, "")}×`;
  }

  private cycleRate(): void {
    const presets = [1, 1.25, 1.5, 2, 0.75];
    const index = presets.indexOf(this.rate);
    this.rate = presets[(index + 1) % presets.length] ?? 1;
    if (this.rateText !== null) this.rateText.textContent = this.rateLabel();
    this.options.actions.speed?.(this.rate);
  }

  private transportButton(
    name: "previous" | "next",
    label: string,
    size: number,
    action: () => void,
  ): HTMLButtonElement {
    const button = h("button", {
      class: "mini-player-control",
      attrs: { type: "button", title: label, "aria-label": label },
      on: { click: action },
    }) as HTMLButtonElement;
    button.append(icon(name, size));
    return button;
  }

  /**
   * "Minimize" now keeps a compact now-playing bar in place instead of
   * destroying the panel: the dock meter and this bar are both restore paths.
   */
  private requestCollapse(): void {
    this.setCollapsed(!this.collapsed);
  }

  private setCollapsed(value: boolean): void {
    this.collapsed = value;
    if (value) this.closeQueue();
    this.root.classList.toggle("is-collapsed", value);
    this.root.dataset.collapsed = value ? "true" : "false";
    this.collapseButton.replaceChildren(icon(value ? "chevronUp" : "chevronDown", 15));
    const label = value ? this.text.expand : this.text.collapse;
    setTitle(this.collapseButton, label);
    this.collapseButton.setAttribute("aria-label", label);
    if (value) this.finishSeek(false);
  }

  private toggleQueue(): void {
    if (this.queueOpen) this.closeQueue();
    else this.openQueue();
  }

  private openQueue(): void {
    if (this.queuePanel === null || this.options.actions.queue === undefined) return;
    this.queueOpen = true;
    this.queuePanel.hidden = false;
    this.queueButton?.setAttribute("aria-expanded", "true");
    this.lastQueueTitle = this.track.title;
    void this.loadQueue();
  }

  private closeQueue(): void {
    if (this.queuePanel === null) return;
    this.queueOpen = false;
    this.queuePanel.hidden = true;
    this.queueButton?.setAttribute("aria-expanded", "false");
  }

  private async loadQueue(): Promise<void> {
    if (this.options.actions.queue === undefined) return;
    const token = ++this.queueRequest;
    this.queueLoading = true;
    this.renderQueue();
    let data: MiniPlayerQueue = { items: [], index: -1 };
    try {
      data = await this.options.actions.queue();
    } catch {
      // A player without an exposed queue is reported as an empty list, but
      // the caller can distinguish it by throwing. Keep the UI quiet.
    }
    if (this.destroyed || token !== this.queueRequest) return;
    this.queueLoading = false;
    const items = Array.isArray(data.items) ? data.items.filter((item) => item !== null) : [];
    const index = Number.isFinite(data.index) ? Math.trunc(data.index) : -1;
    this.queueData = { items, index };
    this.renderQueue(true);
  }

  private renderQueue(scrollToCurrent = false): void {
    const list = this.queueListEl;
    if (list === null) return;
    if (this.queueCountEl !== null) {
      this.queueCountEl.textContent = this.queueLoading
        ? "…"
        : String(this.queueData.items.length);
    }
    list.replaceChildren();
    if (this.queueLoading && this.queueData.items.length === 0) {
      list.append(h("div", { class: "mini-player-queue-empty", text: "…" }));
      return;
    }
    if (this.queueData.items.length === 0) {
      list.append(
        h("div", {
          class: "mini-player-queue-empty",
          text: this.options.actions.queue === undefined
            ? this.text.queueUnavailable
            : this.text.queueEmpty,
        }),
      );
      return;
    }
    this.queueData.items.forEach((item, index) => {
      const title = (item.title ?? "").trim() || baseName(item.path ?? "");
      const path = (item.path ?? "").trim();
      const subtitle = (item.artist ?? "").trim() || (path !== "" && path !== title ? path : "");
      const current = index === this.queueData.index;
      const row = h(
        "button",
        {
          class: "mini-player-queue-item",
          attrs: {
            type: "button",
            role: "listitem",
            title: title,
            "aria-current": current ? "true" : "false",
          },
          dataset: { current: current ? "true" : "false" },
          on: {
            click: () => {
              if (index === this.queueData.index) return;
              this.options.actions.queueSelect?.(index);
              this.queueData = { ...this.queueData, index };
              this.renderQueue();
            },
          },
        },
        h("span", { class: "mini-player-queue-number", text: String(index + 1).padStart(2, "0") }),
        h(
          "span",
          { class: "mini-player-queue-copy" },
          h("b", { text: title }),
          subtitle === "" ? null : h("span", { text: subtitle }),
        ),
        h(
          "span",
          { class: "mini-player-queue-state", attrs: { "aria-hidden": "true" } },
          icon(current ? "volume" : "play", 13),
        ),
      );
      list.append(row);
      if (current && scrollToCurrent) {
        // Wait for the dialog to become visible before measuring its rows.
        window.requestAnimationFrame(() => {
          row.scrollIntoView({ block: "nearest" });
        });
      }
    });
  }

  private requestClose(): void {
    // Closing means "stop", not "keep singing from the dock".  `stop` stops
    // mpv; without it, pause so no audio is left running behind a closed UI.
    if (this.track.active && this.track.playing) {
      if (this.options.actions.stop !== undefined) this.options.actions.stop();
      else this.options.actions.playPause();
    }
    this.close();
    this.options.actions.close();
  }

  private duration(): number {
    return clamp(finite(this.track.duration), 0, Number.MAX_SAFE_INTEGER);
  }

  private previewFromEvent(event: PointerEvent): number {
    const duration = this.duration();
    if (duration <= 0) return 0;
    const rect = this.seekEl.getBoundingClientRect();
    if (rect.width <= 0) return 0;
    const ratio = clamp01((event.clientX - rect.left) / rect.width);
    return Math.round(ratio * duration * 10) / 10;
  }

  private seekTo(seconds: number, notify: boolean): void {
    const duration = this.duration();
    if (duration <= 0) return;
    const value = clamp(seconds, 0, duration);
    if (this.seeking) {
      this.seekPreview = value;
      this.renderProgress();
      return;
    }
    this.track.position = value;
    this.renderProgress();
    if (notify) this.options.actions.seek(value);
  }

  private nudge(delta: number): void {
    if (!this.track.active || this.duration() <= 0) return;
    const base = this.seeking ? this.seekPreview : finite(this.track.position);
    this.seekTo(base + delta, true);
  }

  private finishSeek(commit: boolean): void {
    if (!this.seeking) return;
    const pointerId = this.seekPointerId;
    this.seeking = false;
    this.seekPointerId = null;
    this.seekEl.classList.remove("is-seeking");
    if (pointerId !== null) {
      try {
        if (this.seekEl.hasPointerCapture(pointerId)) {
          this.seekEl.releasePointerCapture(pointerId);
        }
      } catch {
        // Pointer capture may already be gone.
      }
    }
    if (commit && this.track.active) {
      const duration = this.duration();
      const value = clamp(this.seekPreview, 0, duration);
      this.track.position = value;
      if (duration > 0) this.options.actions.seek(value);
    }
    this.renderProgress();
  }

  private applyVolume(value: number, notify: boolean): void {
    const next = clamp01(value);
    this.volume = next;
    if (next > 0) this.lastVolume = next;
    this.renderVolume(true);
    if (notify) this.options.actions.volume(next);
  }

  private toggleMute(): void {
    if (!this.track.active) return;
    if (this.volume > 0.001) {
      this.lastVolume = this.volume;
      this.applyVolume(0, true);
      return;
    }
    this.applyVolume(this.lastVolume > 0 ? this.lastVolume : 0.65, true);
  }

  private render(): void {
    this.renderTrack();
    this.renderArt();
    this.renderTransport();
    this.renderProgress();
    this.renderVolume();
    this.renderShuffle();
    this.renderRepeat();
  }

  private renderTrack(): void {
    const active = this.track.active === true;
    const playing = active && this.track.playing === true;
    const idle = !active;
    const title = idle
      ? this.text.nothing
      : (this.track.title ?? "").trim() || this.text.unknownTitle;
    const artist = idle
      ? this.text.nothingHint
      : (this.track.artist ?? "").trim() || this.text.unknownArtist;
    const album = idle ? "" : (this.track.album ?? "").trim();
    const kicker = idle ? this.text.player : playing ? this.text.nowPlaying : this.text.paused;

    this.root.dataset.active = active ? "true" : "false";
    this.root.dataset.playing = playing ? "true" : "false";
    this.root.dataset.state = idle ? "idle" : playing ? "playing" : "paused";

    setText(this.kickerTextEl, kicker);
    setText(this.titleEl, title);
    setTitle(this.titleEl, idle ? "" : title);
    setText(this.artistEl, artist);
    setTitle(this.artistEl, idle ? "" : artist);
    setText(this.albumEl, album);
    setTitle(this.albumEl, album);
    this.albumSepEl.hidden = album === "" || artist === "";
    this.albumEl.hidden = album === "";
    this.artistEl.hidden = artist === "";
  }

  private renderArt(): void {
    const url = this.track.active ? usableArtUrl(this.track.artUrl) : "";
    if (this.artKey === url) return;
    this.artKey = url;
    if (url === "") {
      this.artEl.dataset.art = "fallback";
      this.artImage.removeAttribute("src");
      return;
    }
    this.artEl.dataset.art = "image";
    this.artImage.src = url;
  }

  private renderTransport(): void {
    const active = this.track.active === true;
    const playing = active && this.track.playing === true;
    this.previousButton.disabled = !active;
    this.nextButton.disabled = !active;
    this.playButton.disabled = !active;

    const nextIcon = playing ? "pause" : "play";
    if (this.playIcon !== nextIcon) {
      this.playIcon = nextIcon;
      this.playButton.replaceChildren(icon(nextIcon, 19));
      const label = playing ? this.text.pause : this.text.play;
      setTitle(this.playButton, label);
      this.playButton.setAttribute("aria-label", label);
    }
  }

  private renderProgress(): void {
    const duration = this.duration();
    const position = clamp(
      finite(this.seeking ? this.seekPreview : this.track.position),
      0,
      duration,
    );
    const percent = duration > 0 ? (position / duration) * 100 : 0;
    this.seekEl.style.setProperty("--mini-progress", `${percent.toFixed(3)}%`);
    setText(this.elapsedEl, formatTime(position));
    setText(this.durationEl, formatTime(duration));
    this.seekEl.setAttribute("aria-valuemax", String(Math.round(duration)));
    this.seekEl.setAttribute("aria-valuenow", String(Math.round(position)));
    this.seekEl.setAttribute(
      "aria-valuetext",
      `${formatTime(position)} / ${formatTime(duration)}`,
    );
    this.seekEl.setAttribute("aria-disabled", this.track.active ? "false" : "true");
    this.seekEl.tabIndex = this.track.active ? 0 : -1;
  }

  private renderVolume(force = false): void {
    const value = clamp01(this.volume);
    const percent = Math.round(value * 100);
    this.volumeInput.style.setProperty("--mini-volume", `${percent}%`);
    if (force || !this.volumeDragging) {
      if (this.volumeInput.value !== String(percent)) {
        this.volumeInput.value = String(percent);
      }
    }
    this.volumeInput.disabled = !this.track.active;
    this.volumeInput.setAttribute("aria-valuetext", `${percent}%`);
    const muted = value <= 0.001;
    if (this.muted !== muted) {
      this.muted = muted;
      this.muteButton.replaceChildren(icon(muted ? "volumeMuted" : "volume", 15));
      const label = muted ? this.text.unmute : this.text.mute;
      setTitle(this.muteButton, label);
      this.muteButton.setAttribute("aria-label", label);
    }
    this.muteButton.disabled = !this.track.active;
  }

  private renderShuffle(): void {
    const button = this.shuffleButton;
    if (button === null) return;
    const active = this.track.shuffle === true;
    button.classList.toggle("is-on", active);
    button.setAttribute("aria-pressed", active ? "true" : "false");
    const label = active ? this.text.shuffleOn : this.text.shuffleOff;
    setTitle(button, label);
    button.setAttribute("aria-label", label);
    button.disabled = !this.track.active;
  }

  private renderRepeat(): void {
    const button = this.repeatButton;
    if (button === null) return;
    const repeat = this.track.repeat ?? "none";
    const one = repeat === "track";
    const active = one || repeat === "playlist" || repeat === "on";
    const key = one ? "one" : active ? "all" : "off";
    if (this.repeatKey !== key) {
      this.repeatKey = key;
      button.replaceChildren(inlineIcon(one ? "repeatOne" : "repeat", 16));
    }
    button.classList.toggle("is-on", active);
    button.setAttribute("aria-pressed", active ? "true" : "false");
    const label = one ? this.text.repeatOne : active ? this.text.repeatAll : this.text.repeatOff;
    setTitle(button, label);
    button.setAttribute("aria-label", label);
    button.disabled = !this.track.active;
  }
}

export class DockEqualizer {
  private readonly options: DockEqualizerOptions;
  private readonly text: Text;
  private readonly root!: HTMLButtonElement;
  private readonly barsEl!: HTMLElement;
  private readonly tipEl!: HTMLElement;
  private clickTimer: number | null = null;
  private label = "";
  private visible = false;
  private destroyed = false;
  private barCount = 7;

  private readonly click = (event: MouseEvent): void => {
    if (!this.visible) return;
    event.stopPropagation();
    if (event.detail > 1) return;
    this.cancelClick();
    // The tooltip promises "open player": a single click restores the window,
    // a double click is the quick play/pause shortcut.
    this.clickTimer = window.setTimeout(() => {
      this.clickTimer = null;
      if (!this.visible) return;
      this.options.onOpen();
    }, 190);
  };

  private readonly dblclick = (event: MouseEvent): void => {
    if (!this.visible) return;
    event.preventDefault();
    event.stopPropagation();
    this.cancelClick();
    if (this.options.onToggle !== undefined) this.options.onToggle();
    else this.options.onOpen();
  };

  /**
   * Keep a dock-wide drag handler from starting when the meter itself is
   * pressed. Events outside the pill's own bounds are untouched.
   */
  private readonly pointerdown = (event: PointerEvent): void => {
    event.stopPropagation();
  };

  constructor(options: DockEqualizerOptions) {
    this.options = options;
    this.text = TEXT[options.lang];

    this.barsEl = h("span", { class: "dock-eq-bars", attrs: { "aria-hidden": "true" } });
    for (let index = 0; index < 7; index += 1) this.barsEl.append(h("i"));
    this.tipEl = h("span", {
      class: "dock-eq-tip",
      attrs: { role: "tooltip", "aria-hidden": "true" },
    });

    this.root = h("button", {
      class: "dock-eq",
      attrs: {
        type: "button",
        "data-visible": "false",
        "data-playing": "false",
        "aria-label": this.text.openPlayer,
      },
      dataset: { visible: "false", playing: "false" },
      on: { click: this.click, dblclick: this.dblclick },
    }) as HTMLButtonElement;
    this.root.append(this.barsEl, this.tipEl);
    this.root.addEventListener("pointerdown", this.pointerdown);
    this.root.disabled = true;
    this.root.tabIndex = -1;
    setText(this.tipEl, this.text.nothing);
  }

  element(): HTMLElement {
    return this.root;
  }

  configure(options: { bars: number; height: number; opacity: number }): void {
    if (this.destroyed) return;
    const bars = Math.max(8, Math.min(64, Math.round(options.bars)));
    if (bars !== this.barCount) {
      this.barCount = bars;
      this.barsEl.replaceChildren();
      for (let index = 0; index < bars; index += 1) {
        const seed = ((index * 37 + 11) % 97) / 97;
        const rest = 0.18 + seed * 0.46;
        const high = 0.56 + ((seed * 1.63) % 1) * 0.42;
        const low = 0.22 + ((seed * 2.27) % 1) * 0.3;
        const speed = 1.35 + ((seed * 1.91) % 1) * 1.05;
        const delay = -((index * 0.137) % 1.4);
        const bar = h("i");
        bar.style.setProperty("--rest", rest.toFixed(2));
        bar.style.setProperty("--high", high.toFixed(2));
        bar.style.setProperty("--low", low.toFixed(2));
        bar.style.setProperty("--speed", `${speed.toFixed(2)}s`);
        bar.style.setProperty("--delay", `${delay.toFixed(2)}s`);
        this.barsEl.append(bar);
      }
    }
    const height = `${Math.round(options.height)}px`;
    const opacity = String(options.opacity);
    if (this.root.style.getPropertyValue("--dock-eq-height") !== height) {
      this.root.style.setProperty("--dock-eq-height", height);
    }
    if (this.root.style.getPropertyValue("--dock-eq-opacity") !== opacity) {
      this.root.style.setProperty("--dock-eq-opacity", opacity);
    }
  }

  update(track: MiniPlayerTrack, enabled: boolean): void {
    if (this.destroyed) return;
    const visible = enabled === true && track.active === true;
    const playing = visible && track.playing === true;
    this.visible = visible;
    const visibleText = visible ? "true" : "false";
    const playingText = playing ? "true" : "false";
    if (this.root.dataset.visible !== visibleText) this.root.dataset.visible = visibleText;
    if (this.root.dataset.playing !== playingText) this.root.dataset.playing = playingText;
    const disabled = !visible;
    if (this.root.disabled !== disabled) this.root.disabled = disabled;
    const tabIndex = visible ? 0 : -1;
    if (this.root.tabIndex !== tabIndex) this.root.tabIndex = tabIndex;

    const title = (track.title ?? "").trim();
    const artist = (track.artist ?? "").trim();
    const label =
      title === "" ? "" : artist === "" ? title : `${title} — ${artist}`;
    if (label !== this.label) {
      this.label = label;
      setText(this.tipEl, label === "" ? this.text.unknownTitle : label);
      this.root.setAttribute(
        "aria-label",
        label === "" ? this.text.openPlayer : `${this.text.openPlayer}: ${label}`,
      );
    }
    if (!visible) this.cancelClick();
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.cancelClick();
    this.root.removeEventListener("pointerdown", this.pointerdown);
    this.root.remove();
  }

  private cancelClick(): void {
    if (this.clickTimer === null) return;
    window.clearTimeout(this.clickTimer);
    this.clickTimer = null;
  }
}
