/**
 * Window motion and pointer effects.
 *
 * The window manager owns geometry; this module only decorates state changes
 * (open, close, minimize, restore, drag) and the cursor. Presets use the Web
 * Animations API so they work regardless of the active design pack. A custom
 * preset adds a state class and lets the user's CSS supply the keyframes.
 */
import {
  compileCustomAnimation,
  type CompiledCustomAnimation,
  type CustomAnimationContext,
  type CustomAnimationPhase,
} from "./animation-script";
import { clamp, type AnimationEasing, type Settings, type SettingsStore } from "./core";
import type { ShaderEffects } from "./shader-effects";
import "./animations.css";

type Preset = string;

type AnimatorOptions = {
  host: HTMLElement;
  settings: SettingsStore;
  shader: ShaderEffects;
};

const EASING: Record<AnimationEasing, string> = {
  smooth: "cubic-bezier(0.2, 0.8, 0.2, 1)",
  snappy: "cubic-bezier(0.2, 0, 0, 1)",
  bounce: "cubic-bezier(0.34, 1.56, 0.64, 1)",
  linear: "linear",
};

const OPEN_FRAMES: Record<string, Keyframe[]> = {
  scale: [
    { opacity: 0, transform: "scale(0.92)" },
    { opacity: 1, transform: "scale(1)" },
  ],
  fade: [{ opacity: 0 }, { opacity: 1 }],
  slide: [
    { opacity: 0, transform: "translateY(18px)" },
    { opacity: 1, transform: "translateY(0)" },
  ],
  blur: [
    { opacity: 0, filter: "blur(14px)", transform: "scale(0.98)" },
    { opacity: 1, filter: "blur(0)", transform: "scale(1)" },
  ],
  particles: [
    { opacity: 0, transform: "scale(0.96)" },
    { opacity: 1, transform: "scale(1)" },
  ],
  assemble: [
    { opacity: 0, transform: "scale(0.965)", filter: "blur(2px)" },
    { opacity: 1, transform: "scale(1)", filter: "blur(0)" },
  ],
  rise: [
    {
      opacity: 0,
      transform: "perspective(900px) translateY(42px) rotateX(8deg) scale(0.94)",
    },
    { opacity: 1, transform: "perspective(900px) translateY(0) rotateX(0) scale(1)" },
  ],
  unfold: [
    {
      opacity: 0,
      transform: "perspective(1000px) rotateX(-72deg) scaleY(0.38)",
    },
    { opacity: 1, transform: "perspective(1000px) rotateX(0) scaleY(1)" },
  ],
  glide: [
    {
      opacity: 0,
      transform: "translateX(-46px) skewX(-4deg) scale(0.98)",
      filter: "blur(4px)",
    },
    { opacity: 1, transform: "translateX(0) skewX(0) scale(1)", filter: "blur(0)" },
  ],
  bloom: [
    {
      opacity: 0,
      transform: "scale(0.86)",
      filter: "blur(8px) brightness(1.65)",
    },
    { opacity: 1, transform: "scale(1)", filter: "blur(0) brightness(1)" },
  ],
};

const CLOSE_FRAMES: Record<string, Keyframe[]> = {
  scale: [
    { opacity: 1, transform: "scale(1)" },
    { opacity: 0, transform: "scale(0.9)" },
  ],
  fade: [{ opacity: 1 }, { opacity: 0 }],
  slide: [
    { opacity: 1, transform: "translateY(0)" },
    { opacity: 0, transform: "translateY(18px)" },
  ],
  blur: [
    { opacity: 1, filter: "blur(0)" },
    { opacity: 0, filter: "blur(12px)" },
  ],
  particles: [
    { opacity: 1, transform: "scale(1)" },
    { opacity: 0, transform: "scale(0.94)" },
  ],
  sand: [
    { opacity: 1, transform: "scale(1)", filter: "blur(0)" },
    { opacity: 0, transform: "scale(0.985)", filter: "blur(2px)" },
  ],
  implode: [
    { opacity: 1, transform: "scale(1) rotate(0)", filter: "blur(0)" },
    { opacity: 0, transform: "scale(0.34) rotate(3deg)", filter: "blur(7px)" },
  ],
  drop: [
    { opacity: 1, transform: "translateY(0) rotate(0) scale(1)" },
    { opacity: 0, transform: "translateY(45vh) rotate(6deg) scale(0.82)" },
  ],
  dissolve: [
    { opacity: 1, filter: "blur(0) brightness(1)" },
    { opacity: 0, filter: "blur(15px) brightness(1.55)" },
  ],
  swoosh: [
    { opacity: 1, transform: "translateX(0) skewX(0) scale(1)" },
    { opacity: 0, transform: "translateX(46px) skewX(8deg) scale(0.92)" },
  ],
  rise: [
    { opacity: 1, transform: "perspective(900px) translateY(0) rotateX(0) scale(1)" },
    {
      opacity: 0,
      transform: "perspective(900px) translateY(42px) rotateX(8deg) scale(0.94)",
    },
  ],
  unfold: [
    { opacity: 1, transform: "perspective(1000px) rotateX(0) scaleY(1)" },
    {
      opacity: 0,
      transform: "perspective(1000px) rotateX(-72deg) scaleY(0.38)",
    },
  ],
  glide: [
    { opacity: 1, transform: "translateX(0) skewX(0) scale(1)", filter: "blur(0)" },
    {
      opacity: 0,
      transform: "translateX(-46px) skewX(-4deg) scale(0.98)",
      filter: "blur(4px)",
    },
  ],
  bloom: [
    { opacity: 1, transform: "scale(1)", filter: "blur(0) brightness(1)" },
    {
      opacity: 0,
      transform: "scale(0.86)",
      filter: "blur(8px) brightness(1.65)",
    },
  ],
  assemble: [
    { opacity: 1, transform: "scale(1)", filter: "blur(0)" },
    { opacity: 0, transform: "scale(0.965)", filter: "blur(2px)" },
  ],
};

const RESTORE_FRAMES: Record<string, Keyframe[]> = {
  zoom: [
    { opacity: 0, transform: "scale(0.25)" },
    { opacity: 1, transform: "scale(1)" },
  ],
  fade: [{ opacity: 0 }, { opacity: 1 }],
  slide: [
    { opacity: 0, transform: "translateY(26px)" },
    { opacity: 1, transform: "translateY(0)" },
  ],
  elastic: [
    { opacity: 0, transform: "scale(0.78)" },
    { opacity: 1, transform: "scale(1)" },
  ],
  flip: [
    { opacity: 0, transform: "perspective(900px) rotateX(-55deg) scale(0.92)" },
    { opacity: 1, transform: "perspective(900px) rotateX(0) scale(1)" },
  ],
  spring: [
    { opacity: 0, transform: "scale(0.36)" },
    { opacity: 1, transform: "scale(1.035)" },
    { opacity: 1, transform: "scale(1)" },
  ],
  rise: [
    { opacity: 0, transform: "translateY(54px) scale(0.92)" },
    { opacity: 1, transform: "translateY(0) scale(1)" },
  ],
  unfold: [
    { opacity: 0, transform: "perspective(1000px) rotateX(-64deg) scale(0.96)" },
    { opacity: 1, transform: "perspective(1000px) rotateX(0) scale(1)" },
  ],
  wave: [
    { opacity: 0, transform: "translateY(18px) skewX(-6deg) scale(0.82)" },
    { opacity: 1, transform: "translateY(0) skewX(3deg) scale(1.02)" },
    { opacity: 1, transform: "translateY(0) skewX(0) scale(1)" },
  ],
  glide: [
    { opacity: 0, transform: "translateX(-46px) scale(0.97)", filter: "blur(5px)" },
    { opacity: 1, transform: "translateX(0) scale(1)", filter: "blur(0)" },
  ],
};

const MINIMIZE_FRAMES = (
  preset: Preset,
  dock: Settings["dock"],
): Keyframe[] => {
  const towardDock =
    dock === "left" ? "translateX(-45vw)" : "translateY(45vh)";
  const frames: Record<string, Keyframe[]> = {
    genie: [
      { opacity: 1, transform: "translate(0, 0) scale(1)" },
      { opacity: 0, transform: `${towardDock} scale(0.08)` },
    ],
    scale: [
      { opacity: 1, transform: "scale(1)" },
      { opacity: 0, transform: "scale(0.12)" },
    ],
    fade: [{ opacity: 1 }, { opacity: 0 }],
    slide: [
      { opacity: 1, transform: "translateY(0)" },
      { opacity: 0, transform: "translateY(70px)" },
    ],
    fold: [
      { opacity: 1, transform: "scaleY(1)" },
      { opacity: 0, transform: "scaleY(0.04)" },
    ],
    whirl: [
      { opacity: 1, transform: "translate(0, 0) rotate(0) scale(1)" },
      { opacity: 0, transform: `${towardDock} rotate(115deg) scale(0.05)` },
    ],
    suck: [
      { opacity: 1, transform: "translate(0, 0) scale(1)", filter: "blur(0)" },
      { opacity: 0, transform: `${towardDock} scale(0.055)`, filter: "blur(9px)" },
    ],
    foldup: [
      { opacity: 1, transform: "translateY(0) scaleY(1)" },
      { opacity: 0, transform: "translateY(-28px) scaleY(0.035)" },
    ],
    bounce: [
      { opacity: 1, transform: "scale(1)" },
      { opacity: 0.95, transform: "scale(0.82)" },
      { opacity: 0, transform: `${towardDock} scale(0.06)` },
    ],
    shrink: [
      { opacity: 1, transform: "scale(1)" },
      { opacity: 0, transform: "scale(0.055)" },
    ],
  };
  return frames[preset] ?? frames["genie"]!;
};

const random = (min: number, max: number): number =>
  min + Math.random() * (max - min);

export class WindowAnimator {
  private readonly settings: SettingsStore;
  private readonly shader: ShaderEffects;
  private readonly windowFx: HTMLElement;
  private readonly cursor: HTMLElement;
  private readonly cursorGlow: HTMLElement;
  private readonly style: HTMLStyleElement;
  private readonly cleanups: (() => void)[] = [];
  private locked = false;
  private lastSpawn = 0;
  private pointerX = 0;
  private pointerY = 0;
  private dragTilt = 0;
  private dragPreset = "";
  private customAnimation: CompiledCustomAnimation | null = null;
  private pointerFrame: number | null = null;
  private pendingX = 0;
  private pendingY = 0;
  private particleCount = 0;
  private lowPower = false;
  private pointerListening = false;
  private prefersReducedMotion = false;

  constructor(options: AnimatorOptions) {
    this.settings = options.settings;
    this.shader = options.shader;
    this.windowFx = document.createElement("div");
    this.windowFx.className = "window-fx-layer";
    this.windowFx.setAttribute("aria-hidden", "true");
    options.host.append(this.windowFx);

    this.cursor = document.createElement("div");
    this.cursor.className = "cursor-fx";
    this.cursor.setAttribute("aria-hidden", "true");
    this.cursor.hidden = true;
    this.cursorGlow = document.createElement("div");
    this.cursorGlow.className = "cursor-fx-glow";
    this.cursor.append(this.cursorGlow);
    options.host.append(this.cursor);

    this.style = document.createElement("style");
    this.style.id = "infinity-animation-css";
    document.head.append(this.style);

    // Cache the media query instead of constructing a MediaQueryList for every
    // pointer event.  `pointermove` is only attached while a cursor effect is
    // actually visible (the default is "none"), so a normal desktop does no
    // JavaScript work at all when the pointer moves.
    const motionQuery = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)");
    this.prefersReducedMotion = motionQuery?.matches === true;
    const onMotionChange = (): void => {
      this.prefersReducedMotion = motionQuery?.matches === true;
      this.syncCursorVisibility();
    };
    motionQuery?.addEventListener("change", onMotionChange);
    const leave = (): void => {
      this.cancelPointerFrame();
      this.cursor.hidden = true;
    };
    const enter = (): void => {
      this.syncCursorVisibility();
    };
    const visibility = (): void => {
      if (document.hidden) this.cancelPointerFrame();
      this.syncCursorVisibility();
    };
    document.documentElement.addEventListener("pointerleave", leave);
    document.documentElement.addEventListener("pointerenter", enter);
    document.addEventListener("visibilitychange", visibility);
    this.cleanups.push(() => {
      this.updatePointerListener(false);
      motionQuery?.removeEventListener("change", onMotionChange);
      document.documentElement.removeEventListener("pointerleave", leave);
      document.documentElement.removeEventListener("pointerenter", enter);
      document.removeEventListener("visibilitychange", visibility);
    });
  }

  applySettings(settings: Settings): void {
    this.style.textContent = `${settings.customWindowCss}\n${settings.customCursorCss}`;
    this.customAnimation = compileCustomAnimation(
      settings.customWindowJs,
      settings.customWindowJsEnabled,
    );
    this.cursor.dataset.effect = settings.cursorEffect;
    this.cursor.style.setProperty("--cursor-color", settings.cursorEffectColor);
    this.cursor.style.setProperty("--cursor-size", `${settings.cursorEffectSize}px`);
    this.cursor.style.setProperty("--cursor-density", String(settings.cursorEffectDensity));
    this.cursor.classList.toggle("cursor-fx-custom", settings.cursorEffect === "custom");
    this.syncCursorVisibility();
  }

  setLocked(locked: boolean): void {
    this.locked = locked;
    this.syncCursorVisibility();
    if (locked) this.windowFx.replaceChildren();
  }

  /**
   * Low-cost mode (NVIDIA live session, software rasterizer, reduced motion).
   * The cursor glow/particles are a full-screen moving layer composited on the
   * same thread as the desktop, so they are switched off entirely here.  The
   * OS pointer keeps moving; only the decorative overlay is skipped.
   */
  setPerformanceMode(enabled: boolean): void {
    if (this.lowPower === enabled) return;
    this.lowPower = enabled;
    if (enabled) this.stopRunningAnimations();
    this.syncCursorVisibility();
  }

  private stopRunningAnimations(): void {
    if (typeof document.getAnimations !== "function") return;
    for (const animation of document.getAnimations()) {
      try {
        if (animation.playState !== "finished") animation.cancel();
      } catch {
        // An animation whose target went away is already settled.
      }
    }
  }

  open(element: HTMLElement, preset: Preset): void {
    const settings = this.settings.get();
    if (!this.motion(settings)) return;
    if (this.runCustom(element, "open", settings)) return;
    if (this.playShader(element, settings.shaderOpenEffect, settings, "open")) return;
    if (preset === "none") return;
    if (preset === "custom") {
      this.customState(element, "open", settings.windowAnimationDuration);
      return;
    }
    if (preset === "particles") this.spawnParticles(element, "in");
    if (preset === "assemble") this.spawnSand(element, "in");
    const frames = OPEN_FRAMES[preset] ?? OPEN_FRAMES["scale"]!;
    this.animate(element, frames, settings, false);
  }

  close(element: HTMLElement, preset: Preset, done: () => void): void {
    const settings = this.settings.get();
    let finished = false;
    const finish = (): void => {
      if (finished) return;
      finished = true;
      element.classList.remove(
        "infinity-anim-close",
        "infinity-anim-open",
        "infinity-anim-minimize",
        "infinity-anim-restore",
      );
      done();
    };
    element.style.pointerEvents = "none";
    if (!this.motion(settings)) {
      finish();
      return;
    }
    if (this.runCustom(element, "close", settings, finish)) return;
    if (this.playShader(element, settings.shaderCloseEffect, settings, "close", finish)) return;
    if (preset === "none") {
      finish();
      return;
    }
    if (preset === "custom") {
      this.customState(element, "close", settings.windowAnimationDuration, finish);
      return;
    }
    if (preset === "particles") this.spawnParticles(element, "out");
    if (preset === "sand") this.spawnSand(element, "out");
    const frames = CLOSE_FRAMES[preset] ?? CLOSE_FRAMES["scale"]!;
    this.animate(element, frames, settings, true, finish);
  }

  minimize(element: HTMLElement, preset: Preset, done: () => void): void {
    const settings = this.settings.get();
    let finished = false;
    const finish = (): void => {
      if (finished) return;
      finished = true;
      element.classList.remove("infinity-anim-minimize");
      done();
    };
    if (!this.motion(settings)) {
      finish();
      return;
    }
    if (this.runCustom(element, "minimize", settings, finish)) return;
    if (preset === "none") {
      finish();
      return;
    }
    if (preset === "custom") {
      this.customState(element, "minimize", settings.windowAnimationDuration, finish);
      return;
    }
    const frames = MINIMIZE_FRAMES(preset, settings.dock);
    this.animate(element, frames, settings, true, finish);
  }

  restore(element: HTMLElement, preset: Preset): void {
    const settings = this.settings.get();
    if (!this.motion(settings)) return;
    if (this.runCustom(element, "restore", settings)) return;
    if (preset === "none") return;
    if (preset === "custom") {
      this.customState(element, "restore", settings.windowAnimationDuration);
      return;
    }
    const frames = RESTORE_FRAMES[preset] ?? RESTORE_FRAMES["zoom"]!;
    this.animate(element, frames, settings, false);
  }

  dragStart(element: HTMLElement, preset: Preset, event?: PointerEvent): void {
    if (this.lowPower || preset === "none") return;
    this.dragPreset = preset;
    this.dragTilt = 0;
    element.classList.add("infinity-dragging", `infinity-drag-${preset}`);
    if (preset === "custom") element.classList.add("infinity-anim-drag");
    if (preset === "ripple" && event !== undefined) {
      this.spawnRipple(event.clientX, event.clientY);
    }
  }

  dragMove(element: HTMLElement, movementX: number): void {
    if (this.dragPreset !== "tilt") return;
    this.dragTilt = clamp(this.dragTilt * 0.72 + movementX * 0.14, -2.6, 2.6);
    element.style.setProperty("--infinity-drag-rotate", `${this.dragTilt.toFixed(2)}deg`);
  }

  dragEnd(element: HTMLElement): void {
    if (this.dragPreset === "") return;
    for (const name of [...element.classList]) {
      if (name.startsWith("infinity-drag-") || name === "infinity-dragging" || name === "infinity-anim-drag") {
        element.classList.remove(name);
      }
    }
    element.style.removeProperty("--infinity-drag-rotate");
    this.dragPreset = "";
    this.dragTilt = 0;
  }

  destroy(): void {
    for (const cleanup of this.cleanups) cleanup();
    this.cleanups.length = 0;
    this.windowFx.remove();
    this.cursor.remove();
    this.style.remove();
  }

  private runCustom(
    element: HTMLElement,
    phase: CustomAnimationPhase,
    settings: Settings,
    done?: () => void,
  ): boolean {
    const compiled = this.customAnimation;
    if (
      !this.motion(settings) ||
      compiled === null ||
      compiled.error !== "" ||
      compiled.animate === null
    ) {
      return false;
    }

    let timer = 0;
    let finished = false;
    const finish = (): void => {
      if (finished) return;
      finished = true;
      window.clearTimeout(timer);
      done?.();
    };
    const duration = settings.windowAnimationDuration;
    const easing = EASING[settings.windowAnimationEasing];
    let maxDuration = duration;
    const context: CustomAnimationContext = {
      phase,
      duration,
      easing,
      done: finish,
      now: () => performance.now(),
      play: (frames, options = {}) => {
        const playDuration =
          typeof options.duration === "number" ? options.duration : duration;
        maxDuration = Math.max(maxDuration, playDuration);
        const animation = element.animate(frames, {
          duration,
          easing,
          fill: "both",
          ...options,
        });
        if (done !== undefined) {
          animation.finished.then(finish).catch(finish);
        }
        return animation;
      },
    };

    try {
      compiled.animate(element, phase, context);
      if (done !== undefined && !finished) {
        timer = window.setTimeout(finish, maxDuration + 700);
      }
      return true;
    } catch (error) {
      window.clearTimeout(timer);
      console.warn(`[animations] custom JS ${phase}:`, error);
      return false;
    }
  }

  /**
   * Plays a shader effect instead of the CSS preset when the user turned
   * shader effects on and the engine compiled the chosen program. Returns
   * false so the caller falls back to the CSS animation.
   */
  private playShader(
    element: HTMLElement,
    name: Settings["shaderOpenEffect"],
    settings: Settings,
    direction: "open" | "close",
    done?: () => void,
  ): boolean {
    if (
      this.lowPower ||
      !settings.shaderEffects ||
      name === "none" ||
      !this.shader.has(name)
    ) {
      return false;
    }
    const duration = Math.round(
      clamp(
        settings.windowAnimationDuration * (0.5 + settings.shaderIntensity / 100),
        120,
        1600,
      ),
    );
    const easing = EASING[settings.windowAnimationEasing];
    let settled = false;
    const settle = (): void => {
      if (settled) return;
      settled = true;
      done?.();
    };
    void this.shader.play(element, name, direction, duration, easing).then(settle).catch(settle);
    if (done !== undefined) window.setTimeout(settle, duration + 160);
    return true;
  }

  private motion(settings: Settings): boolean {
    return (
      !this.lowPower &&
      settings.animations &&
      !settings.reducedMotion &&
      !this.prefersReducedMotion
    );
  }

  private animate(
    element: HTMLElement,
    frames: Keyframe[],
    settings: Settings,
    finishOnCancel: boolean,
    onFinish?: () => void,
  ): void {
    const animation = element.animate(frames, {
      duration: settings.windowAnimationDuration,
      easing: EASING[settings.windowAnimationEasing],
      fill: "both",
    });
    let settled = false;
    const settle = (): void => {
      if (settled) return;
      settled = true;
      try {
        animation.cancel();
      } catch {
        // The element may already be gone.
      }
      onFinish?.();
    };
    animation.finished.then(settle).catch(() => {
      if (finishOnCancel) settle();
    });
    if (finishOnCancel) {
      window.setTimeout(settle, settings.windowAnimationDuration + 80);
    }
  }

  private customState(
    element: HTMLElement,
    kind: "open" | "close" | "minimize" | "restore",
    duration: number,
    done?: () => void,
  ): void {
    const settings = this.settings.get();
    if (settings.customWindowCss.trim() === "") {
      const fallback: Record<typeof kind, Keyframe[]> = {
        open: OPEN_FRAMES["scale"]!,
        close: CLOSE_FRAMES["scale"]!,
        minimize: MINIMIZE_FRAMES("genie", settings.dock),
        restore: RESTORE_FRAMES["zoom"]!,
      };
      this.animate(
        element,
        fallback[kind] ?? OPEN_FRAMES["scale"]!,
        settings,
        kind === "close" || kind === "minimize",
        done,
      );
      return;
    }
    element.style.setProperty("--infinity-anim-duration", `${duration}ms`);
    element.classList.add(`infinity-anim-${kind}`);
    window.setTimeout(() => {
      element.classList.remove(`infinity-anim-${kind}`);
      element.style.removeProperty("--infinity-anim-duration");
      done?.();
    }, duration + 80);
  }

  private spawnParticles(element: HTMLElement, mode: "in" | "out"): void {
    if (this.lowPower) return;
    const rect = element.getBoundingClientRect();
    if (rect.width < 20 || rect.height < 20) return;
    const columns = 4;
    const rows = 3;
    const cellWidth = rect.width / columns;
    const cellHeight = rect.height / rows;
    const fragment = document.createDocumentFragment();
    for (let row = 0; row < rows; row += 1) {
      for (let column = 0; column < columns; column += 1) {
        const shard = document.createElement("i");
        shard.className = `window-shard window-shard-${mode}`;
        shard.style.left = `${rect.left + column * cellWidth}px`;
        shard.style.top = `${rect.top + row * cellHeight}px`;
        shard.style.width = `${cellWidth + 1}px`;
        shard.style.height = `${cellHeight + 1}px`;
        shard.style.setProperty("--shard-x", `${random(-120, 120)}px`);
        shard.style.setProperty("--shard-y", `${random(-100, 100)}px`);
        shard.style.setProperty("--shard-rot", `${random(-60, 60)}deg`);
        shard.style.setProperty("--shard-delay", `${random(0, 70)}ms`);
        shard.addEventListener("animationend", () => shard.remove(), { once: true });
        window.setTimeout(() => shard.remove(), 760 + 80);
        fragment.append(shard);
      }
    }
    this.windowFx.append(fragment);
  }

  private spawnSand(element: HTMLElement, mode: "in" | "out"): void {
    if (this.lowPower) return;
    const rect = element.getBoundingClientRect();
    if (rect.width < 20 || rect.height < 20) return;
    const fragment = document.createDocumentFragment();
    const count = Math.min(110, Math.max(48, Math.round((rect.width * rect.height) / 8200)));
    for (let index = 0; index < count; index += 1) {
      const particle = document.createElement("i");
      particle.className = `window-sand window-sand-${mode}`;
      const targetX = rect.left + random(2, Math.max(3, rect.width - 2));
      const targetY = rect.top + random(2, Math.max(3, rect.height - 2));
      particle.style.left = `${targetX}px`;
      particle.style.top = `${targetY}px`;
      particle.style.width = `${random(1.1, 3.2).toFixed(1)}px`;
      particle.style.height = particle.style.width;
      particle.style.setProperty("--sand-x", `${random(-150, 150)}px`);
      particle.style.setProperty("--sand-y", `${random(-120, 120)}px`);
      particle.style.setProperty("--sand-rot", `${random(-180, 180)}deg`);
      particle.style.setProperty("--sand-delay", `${random(0, 110)}ms`);
      particle.style.setProperty("--sand-life", `${random(460, 780)}ms`);
      particle.addEventListener("animationend", () => particle.remove(), { once: true });
      window.setTimeout(() => particle.remove(), 980);
      fragment.append(particle);
    }
    this.windowFx.append(fragment);
  }

  private spawnRipple(x: number, y: number): void {
    const ring = document.createElement("i");
    ring.className = "window-drag-ripple";
    ring.style.left = `${x}px`;
    ring.style.top = `${y}px`;
    ring.addEventListener("animationend", () => ring.remove(), { once: true });
    window.setTimeout(() => ring.remove(), 700);
    this.windowFx.append(ring);
  }

  private readonly onPointerMove = (event: PointerEvent): void => {
    if (document.hidden) return;
    // Coalesce at most one style write per animation frame.  Pointer events
    // can arrive several times per frame (and much faster than the compositor),
    // so writing `transform` directly in the listener only creates redundant
    // style/layout work.
    this.pendingX = event.clientX;
    this.pendingY = event.clientY;
    if (this.pointerFrame !== null) return;
    this.pointerFrame = requestAnimationFrame(() => {
      this.pointerFrame = null;
      this.flushPointer();
    });
  };

  private flushPointer(): void {
    if (document.hidden) return;
    const settings = this.settings.get();
    if (this.lowPower || this.locked || !this.motion(settings) || settings.cursorEffect === "none") {
      this.syncCursorVisibility();
      return;
    }
    this.pointerX = this.pendingX;
    this.pointerY = this.pendingY;
    if (this.cursor.hidden) this.cursor.hidden = false;
    this.cursorGlow.style.transform = `translate3d(${this.pointerX}px, ${this.pointerY}px, 0)`;
    const effect = settings.cursorEffect;
    if (effect === "glow") return;

    const now = performance.now();
    const interval = effect === "particles" ? 20 : effect === "comet" ? 24 : effect === "trail" ? 34 : 42;
    if (now - this.lastSpawn < interval) return;
    this.lastSpawn = now;
    if (this.particleCount >= 48) return;
    const count =
      effect === "particles"
        ? settings.cursorEffectDensity <= 3
          ? 1
          : settings.cursorEffectDensity <= 7
            ? 2
            : 3
        : effect === "sparkle"
          ? 2
          : 1;
    for (let index = 0; index < count; index += 1) {
      this.spawnCursorParticle(effect, settings);
    }
  }

  private spawnCursorParticle(effect: Settings["cursorEffect"], settings: Settings): void {
    const particle = document.createElement("i");
    particle.className = `cursor-fx-particle cursor-fx-${effect}`;
    const spread = effect === "sparkle" ? 14 : 6;
    particle.style.left = `${this.pointerX + random(-spread, spread)}px`;
    particle.style.top = `${this.pointerY + random(-spread, spread)}px`;
    particle.style.setProperty("--cursor-size", `${settings.cursorEffectSize}px`);
    particle.style.setProperty("--cursor-color", settings.cursorEffectColor);
    particle.style.setProperty("--cursor-x", `${random(-70, 70)}px`);
    particle.style.setProperty("--cursor-y", `${random(-60, 60)}px`);
    particle.style.setProperty("--cursor-rot", `${random(-120, 120)}deg`);
    particle.style.setProperty("--cursor-life", `${effect === "comet" ? 620 : 460}ms`);
    const release = (): void => {
      if (!particle.isConnected) return;
      particle.remove();
      this.particleCount = Math.max(0, this.particleCount - 1);
    };
    particle.addEventListener("animationend", release, { once: true });
    window.setTimeout(release, 760);
    this.cursor.append(particle);
    this.particleCount += 1;
  }

  private cancelPointerFrame(): void {
    if (this.pointerFrame === null) return;
    cancelAnimationFrame(this.pointerFrame);
    this.pointerFrame = null;
  }

  private updatePointerListener(active: boolean): void {
    if (active === this.pointerListening) return;
    this.pointerListening = active;
    if (active) window.addEventListener("pointermove", this.onPointerMove, { passive: true });
    else window.removeEventListener("pointermove", this.onPointerMove);
  }

  private syncCursorVisibility(): void {
    const settings = this.settings.get();
    const active =
      !this.lowPower &&
      !this.locked &&
      !document.hidden &&
      this.motion(settings) &&
      settings.cursorEffect !== "none";
    if (!active) {
      this.cancelPointerFrame();
      this.cursor.hidden = true;
      if (this.particleCount > 0) {
        for (const particle of this.cursor.querySelectorAll(".cursor-fx-particle")) {
          particle.remove();
        }
        this.particleCount = 0;
      }
    }
    this.updatePointerListener(active);
  }
}
