/**
 * Shell window/UI sounds.
 *
 * Presets are synthesized with Web Audio so the shell needs no audio assets
 * and no backend route. A user-chosen file is stored as a data URL in the
 * settings and played through a short-lived `Audio` element.
 *
 * The class is deliberately independent of the window manager and the shell
 * class: `shell.ts` owns one instance, feeds it settings, and forwards the
 * window lifecycle events. Until that wiring lands, the customization center
 * uses a private instance for its Test buttons.
 */
import type { Settings, SoundEvent, SoundPreset } from "./core";

type AudioContextCtor = typeof AudioContext;

const PRESET_SPECS: Record<
  Exclude<SoundPreset, "none">,
  { frequency: number; endFrequency?: number; type: OscillatorType; duration: number; gain: number }
> = {
  soft: { frequency: 520, endFrequency: 380, type: "sine", duration: 0.09, gain: 0.12 },
  pop: { frequency: 660, endFrequency: 330, type: "sine", duration: 0.08, gain: 0.14 },
  chime: { frequency: 880, type: "sine", duration: 0.18, gain: 0.09 },
  click: { frequency: 1200, type: "square", duration: 0.015, gain: 0.05 },
};

const audioContextConstructor = (): AudioContextCtor | undefined => {
  const candidate =
    globalThis.AudioContext ??
    (globalThis as { webkitAudioContext?: AudioContextCtor }).webkitAudioContext;
  return typeof candidate === "function" ? candidate : undefined;
};

/** A short embedded WAV used when Web Audio is unavailable or still locked. */
const fallbackWav = (): string => {
  const rate = 8000;
  const samples = Math.round(rate * 0.07);
  const bytes = new Uint8Array(44 + samples * 2);
  const view = new DataView(bytes.buffer);
  const write = (offset: number, text: string): void => {
    for (let index = 0; index < text.length; index += 1) {
      bytes[offset + index] = text.charCodeAt(index);
    }
  };
  write(0, "RIFF");
  view.setUint32(4, 36 + samples * 2, true);
  write(8, "WAVEfmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  write(36, "data");
  view.setUint32(40, samples * 2, true);
  for (let index = 0; index < samples; index += 1) {
    const envelope = Math.exp(-index / (samples * 0.28));
    const value = Math.sin((2 * Math.PI * 660 * index) / rate) * 0.22 * envelope;
    view.setInt16(44 + index * 2, Math.round(value * 32767), true);
  }
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return `data:audio/wav;base64,${btoa(binary)}`;
};

export class ShellSounds {
  private settings: Settings | null = null;
  private context: AudioContext | null = null;
  private contextPromise: Promise<AudioContext | null> | null = null;
  private readonly lastPlayed = new Map<SoundEvent, number>();
  private errorReporter: ((message: string) => void) | null = null;
  private lastError = "";
  private fallbackUrl = "";

  constructor(settings?: Settings) {
    if (settings !== undefined) this.applySettings(settings);
  }

  /** Update the snapshot used by the next `play()`; safe to call often. */
  applySettings(settings: Settings): void {
    this.settings = settings;
  }

  /** Receive playback errors; the customization page shows them to the user. */
  setErrorReporter(reporter: ((message: string) => void) | null): void {
    this.errorReporter = reporter;
  }

  /** Last playback error, for a diagnostic line in the settings UI. */
  lastErrorMessage(): string {
    return this.lastError;
  }

  /** Play an enabled event. */
  play(event: SoundEvent): void {
    void this.emit(event, false);
  }

  /**
   * Play an event even while the master switch is off. Used only by the
   * settings Test buttons so a user can audition a preset before enabling it.
   */
  preview(event: SoundEvent): Promise<boolean> {
    return this.emit(event, true);
  }

  /**
   * Create and resume the audio context before the first sound. Browsers only
   * allow this inside a user gesture, so the shell calls it from the first
   * pointerdown/keydown instead of from a window-open event.
   */
  async prepare(): Promise<boolean> {
    return (await this.ensureContext()) !== null;
  }

  /**
   * Delegated click sound for the shell DOM. Returns a disposer; caller owns
   * the lifetime of the listener.
   */
  installUiClicks(root: HTMLElement = document.body): () => void {
    const onClick = (event: Event): void => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest(".window-button, [data-sound='none']") !== null) return;
      if (
        target.closest(
          "input, textarea, select, [contenteditable='true'], [contenteditable='']",
        ) !== null
      ) {
        return;
      }
      if (
        target.closest(
          "button, [role='button'], .dock-button, .panel-button, .launcher-tile, .wide-button, .custom-nav-item",
        ) === null
      ) {
        return;
      }
      this.play("uiClick");
    };
    const unlock = (): void => {
      void this.prepare();
    };
    root.addEventListener("click", onClick, true);
    // Capture on the document: the first gesture may land on any app surface,
    // not only on the desktop element that receives the click sound.
    document.addEventListener("pointerdown", unlock, { capture: true, once: true });
    document.addEventListener("keydown", unlock, { capture: true, once: true });
    return () => {
      root.removeEventListener("click", onClick, true);
      document.removeEventListener("pointerdown", unlock, true);
      document.removeEventListener("keydown", unlock, true);
    };
  }

  destroy(): void {
    if (this.context !== null) {
      void this.context.close().catch(() => undefined);
      this.context = null;
    }
    this.contextPromise = null;
    this.errorReporter = null;
  }

  private report(message: string, error?: unknown): void {
    const detail = error instanceof Error ? error.message : error === undefined ? "" : String(error);
    const text = detail === "" ? message : `${message}: ${detail}`;
    this.lastError = text;
    this.errorReporter?.(text);
  }

  private async emit(event: SoundEvent, force: boolean): Promise<boolean> {
    const settings = this.settings;
    if (settings === null || (!force && !settings.soundEnabled)) return false;
    const now = performance.now();
    if (now - (this.lastPlayed.get(event) ?? 0) < 35) return false;
    this.lastPlayed.set(event, now);

    const volume = Math.max(0, Math.min(1, settings.soundVolume / 100));
    const custom = settings.soundCustom[event];
    if (custom !== "") {
      return this.playFile(custom, volume, true);
    }

    const preset = settings.soundEvents[event];
    if (preset === "none") return false;
    const context = await this.ensureContext();
    if (context === null) {
      // No Web Audio (or it stayed locked). A tiny embedded WAV keeps the
      // feedback available instead of failing silently.
      return this.playFile(this.fallbackUrl === "" ? (this.fallbackUrl = fallbackWav()) : this.fallbackUrl, volume, false);
    }
    this.playPreset(context, preset, volume);
    return true;
  }

  private async playFile(source: string, volume: number, reportErrors: boolean): Promise<boolean> {
    const Ctor = globalThis.Audio;
    if (typeof Ctor !== "function") {
      if (reportErrors) this.report("Audio is unavailable");
      return false;
    }
    try {
      const audio = new Ctor(source);
      audio.volume = volume;
      await audio.play();
      return true;
    } catch (error) {
      if (reportErrors) this.report("Sound playback failed", error);
      return false;
    }
  }

  private playPreset(context: AudioContext, preset: Exclude<SoundPreset, "none">, volume: number): void {
    const spec = PRESET_SPECS[preset];
    const start = context.currentTime + 0.004;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = spec.type;
    oscillator.frequency.setValueAtTime(spec.frequency, start);
    if (spec.endFrequency !== undefined) {
      oscillator.frequency.exponentialRampToValueAtTime(spec.endFrequency, start + spec.duration);
    }
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(
      Math.max(0.0001, spec.gain * volume),
      start + 0.008,
    );
    gain.gain.exponentialRampToValueAtTime(0.0001, start + spec.duration);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(start);
    oscillator.stop(start + spec.duration + 0.04);

    // The chime is a two-note interval; the click stays a single short tick.
    if (preset === "chime") {
      const second = context.createOscillator();
      const secondGain = context.createGain();
      second.type = "sine";
      second.frequency.value = 1320;
      secondGain.gain.setValueAtTime(0.0001, start);
      secondGain.gain.exponentialRampToValueAtTime(
        Math.max(0.0001, 0.055 * volume),
        start + 0.012,
      );
      secondGain.gain.exponentialRampToValueAtTime(0.0001, start + spec.duration * 0.9);
      second.connect(secondGain);
      secondGain.connect(context.destination);
      second.start(start);
      second.stop(start + spec.duration);
    }
  }

  private async ensureContext(): Promise<AudioContext | null> {
    if (this.context !== null) {
      const context = this.context;
      const state = (): AudioContextState => context.state as AudioContextState;
      if (state() === "running") return context;
      try {
        await context.resume();
      } catch {
        return null;
      }
      return state() === "running" ? context : null;
    }
    if (this.contextPromise !== null) return this.contextPromise;
    this.contextPromise = this.createContext();
    try {
      return await this.contextPromise;
    } finally {
      this.contextPromise = null;
    }
  }

  private async createContext(): Promise<AudioContext | null> {
    const Ctor = audioContextConstructor();
    if (Ctor === undefined) return null;
    try {
      const context = new Ctor();
      this.context = context;
      // `resume()` changes state asynchronously; TypeScript keeps the narrow
      // pre-await type, so read it through a helper after each await.
      const state = (): AudioContextState => context.state as AudioContextState;
      if (state() !== "running") await context.resume();
      if (state() !== "running") return null;
      return context;
    } catch {
      this.context = null;
      return null;
    }
  }
}
