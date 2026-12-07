/**
 * Optional user JavaScript for window motion.
 *
 * A script defines one function:
 *
 *   function animate(element, phase, ctx) { ... }
 *
 * `element` is the window root, `phase` is open/close/minimize/restore and
 * `ctx.play(frames, options)` is a small Web Animations wrapper. For close and
 * minimize the animator passes `ctx.done`; `ctx.play` calls it automatically
 * when its animation finishes. A fallback timer in the animator keeps a bad
 * script from leaving a window frozen on screen.
 */

export type CustomAnimationPhase = "open" | "close" | "minimize" | "restore";

export type CustomAnimationContext = {
  phase: CustomAnimationPhase;
  duration: number;
  easing: string;
  /** Complete a close/minimize after the script's animation. */
  done: () => void;
  /** Animate the window with the shell's duration/easing defaults. */
  play: (
    frames: Keyframe[] | PropertyIndexedKeyframes | null,
    options?: KeyframeAnimationOptions,
  ) => Animation;
  now: () => number;
};

type AnimateFunction = (
  element: HTMLElement,
  phase: CustomAnimationPhase,
  ctx: CustomAnimationContext,
) => void;

export type CompiledCustomAnimation = {
  animate: AnimateFunction | null;
  error: string;
};

const CACHE = new Map<string, CompiledCustomAnimation>();

export function compileCustomAnimation(
  source: string,
  enabled: boolean,
): CompiledCustomAnimation | null {
  const text = source.trim();
  if (!enabled || text === "") return null;
  const cached = CACHE.get(text);
  if (cached !== undefined) return cached;

  let compiled: CompiledCustomAnimation;
  try {
    const factory = new Function(
      '"use strict";\n' +
        text +
        '\n;return { animate: typeof animate === "function" ? animate : null };',
    ) as () => { animate?: AnimateFunction | null };
    const result = factory();
    compiled = {
      animate: typeof result.animate === "function" ? result.animate : null,
      error: "",
    };
  } catch (error) {
    compiled = {
      animate: null,
      error: error instanceof Error ? error.message : String(error),
    };
  }
  CACHE.set(text, compiled);
  return compiled;
}

export function validateCustomAnimation(source: string): { ok: boolean; error: string } {
  const text = source.trim();
  if (text === "") return { ok: false, error: "Код пуст" };
  const compiled = compileCustomAnimation(text, true);
  if (compiled === null) return { ok: false, error: "Не удалось скомпилировать код" };
  if (compiled.error !== "") return { ok: false, error: compiled.error };
  if (compiled.animate === null) {
    return { ok: false, error: "Определите функцию animate(element, phase, ctx)" };
  }
  return { ok: true, error: "" };
}
