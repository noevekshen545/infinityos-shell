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

export class ShellSounds {
  private settings: Settings | null = null;
  private context: AudioContext | null = null;
  private readonly lastPlayed = new Map<SoundEvent, number>();

  constructor(settings?: Settings) {
    if (settings !== undefined) this.applySettings(settings);
  }

  /** Update the snapshot used by the next `play()`; safe to call often. */
  applySettings(settings: Settings): void {
    this.settings = settings;
  }

  /** Play an enabled event. */
  play(event: SoundEvent): void {
    this.emit(event, false);
  }

  /**
   * Play an event even while the master switch is off. Used only by the
   * settings Test buttons so a user can audition a preset before enabling it.
   */
  preview(event: SoundEvent): void {
    this.emit(event, true);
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
    root.addEventListener("click", onClick, true);
    return () => root.removeEventListener("click", onClick, true);
  }

  private emit(event: SoundEvent, force: boolean): void {
    const settings = this.settings;
    if (settings === null || (!force && !settings.soundEnabled)) return;
    const now = performance.now();
    if (now - (this.lastPlayed.get(event) ?? 0) < 35) return;
    this.lastPlayed.set(event, now);

    const custom = settings.soundCustom[event];
    if (custom !== "") {
      const audio = new Audio(custom);
      audio.volume = Math.max(0, Math.min(1, settings.soundVolume / 100));
      void audio.play().catch(() => undefined);
      return;
    }

    const preset = settings.soundEvents[event];
    if (preset === "none") return;
    this.playPreset(preset, settings.soundVolume / 100);
  }

  private playPreset(preset: Exclude<SoundPreset, "none">, volume: number): void {
    const context = this.ensureContext();
    if (context === null) return;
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

  private ensureContext(): AudioContext | null {
    if (this.context !== null) {
      if (this.context.state === "suspended") {
        void this.context.resume().catch(() => undefined);
      }
      return this.context;
    }
    const Ctor = audioContextConstructor();
    if (Ctor === undefined) return null;
    try {
      this.context = new Ctor();
      void this.context.resume().catch(() => undefined);
      return this.context;
    } catch {
      this.context = null;
      return null;
    }
  }
}
