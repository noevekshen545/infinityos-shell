/**
 * Shader effects from Domicile 1.4: SkSL programs the engine's GPU process
 * runs over a window, a panel or the workspace layer.
 *
 * The reference effects come from Domicile's `shell-effects-example`
 * (MIT); this module registers the ones the InfinityOS settings offer and
 * plays them through the Web Animations API. When the engine has no
 * `effects` API, or a program fails to compile, the caller falls back to the
 * existing CSS animations.
 */
import { resultOr } from "./core";
import type { ShaderEffectName } from "./core";
import { customShaderToEffect, loadCustomShaders } from "./custom-shaders";

export type { ShaderEffectName } from "./core";

/**
 * The effect shape Domicile 1.4 registers. The published SDK 3.0.0 predates
 * the `desktop/effects` export, so the shell keeps the two types it uses.
 */
type ShaderEffect = {
  readonly sksl: string;
  readonly vertex?: string;
  readonly mesh?:
    | { readonly grid: readonly [columns: number, rows: number] }
    | { readonly instances: number };
  readonly images?: Readonly<Record<string, string>>;
  readonly outset?: number | "screen";
};

type RegisteredEffect = {
  readonly arguments: number;
  readonly update: (
    element: Element,
    arrays: Readonly<Record<string, Float32Array>>,
  ) => unknown;
};

/** The effects a window can open or close with. */
export const SHADER_EFFECTS: readonly ShaderEffectName[] = [
  "none",
  "dissolve",
  "smoke",
  "swarm",
  "cloth",
  "liquid-glass",
  "cube",
  "frost",
  "theme-wipe",
  "slide-blur",
  "depth-of-field",
];

/** The subset of the host this module needs. */
export type EffectsHost = {
  register: (name: string, effect: ShaderEffect) => Promise<unknown>;
  /** Names each effect the GPU dropped after a hang, so it can be registered again. */
  on?: (type: "lost", listener: (name: string) => void) => () => void;
};

const DISSOLVE = `
uniform shader content;
uniform float2 size;
uniform float progress;

float hash(float2 p) {
  return fract(sin(dot(p, float2(127.1, 311.7))) * 43758.5453);
}

half4 main(float2 p) {
  float t = clamp(progress, 0.0, 1.0);
  float2 cell = floor(p / 3.0);
  float noise = hash(cell);
  float edge = t * 1.15 - noise * 0.15;
  float a = smoothstep(edge, edge + 0.08, 1.0);
  half4 c = content.eval(p);
  return half4(float4(float3(c.rgb), float(c.a)) * a);
}
`;

const SMOKE = `
uniform shader content;
uniform shader noise;
uniform float2 size;
uniform float progress;
uniform float scale;

float2 swirl(float2 p, float t) {
  half4 slow = noise.eval(p * 0.35 + float2(0.0, 160.0 * t));
  half4 fine = noise.eval(p * 1.1 - float2(90.0 * t, 0.0));
  return (float2(slow.r, slow.g) * 2.0 - 1.0) +
         0.5 * (float2(fine.g, fine.b) * 2.0 - 1.0);
}

half4 main(float2 p) {
  float t = clamp(progress, 0.0, 1.0);
  float reach = max(size.x, size.y);
  float2 center = size * 0.5;
  float2 css = p / scale;

  float2 from = center + (p - center) / (1.0 + 0.8 * t);
  from += float2(0.0, 0.45 * reach * t * t);
  from -= swirl(css, t) * 0.25 * reach * t;

  float blur = 24.0 * scale * t;
  half4 c = content.eval(from);
  for (int i = 0; i < 6; i++) {
    float angle = float(i) * 1.0471976;
    c += content.eval(from + blur * float2(cos(angle), sin(angle)));
  }
  c /= 7.0;

  float dark = smoothstep(0.0, 0.35, t);
  float3 rgb = mix(float3(c.rgb), float3(0.05, 0.05, 0.06) * float(c.a), dark);
  float density = float(noise.eval(css * 0.6 + float2(0.0, 220.0 * t)).b);
  float alpha = clamp((1.0 - t) * 1.4 - (1.0 - density) * t * 1.2, 0.0, 1.0);
  return half4(float4(rgb, float(c.a)) * alpha);
}
`;

const SWARM = "swarm";
const SWARM_COLUMNS = 48;
const SWARM_ROWS = 30;

const SWARM_VERTEX = `
uniform float2 size;
uniform float progress;

float hash(float n) {
  return fract(sin(n * 12.9898) * 43758.5453);
}

Varyings main(const Attributes a) {
  float column = mod(a.index, ${SWARM_COLUMNS.toString()}.0);
  float row = floor(a.index / ${SWARM_COLUMNS.toString()}.0);
  float2 cell = size / float2(${SWARM_COLUMNS.toString()}.0, ${SWARM_ROWS.toString()}.0);
  float2 center = (float2(column, row) + 0.5) * cell;
  float r1 = hash(a.index);
  float r2 = hash(a.index + 17.0);
  float r3 = hash(a.index + 41.0);

  float t = clamp((progress - 0.35 * r1) / 0.65, 0.0, 1.0);
  float e = t * t;

  float angle = r2 * 6.2831853;
  float2 outward = (center - size * 0.5) / max(size.x, size.y);
  float2 direction =
      normalize(outward + 0.6 * float2(cos(angle), sin(angle)) + 0.0001);
  float travel = (0.4 + r3) * max(size.x, size.y);
  float2 drift = direction * travel * e + float2(0.0, 0.3 * size.y * e * e);

  float grow = mix(1.0, 1.5, smoothstep(0.0, 0.15, t)) * (1.0 - 0.5 * e);
  float spin = (r2 - 0.5) * 10.0 * e;
  float2 corner = (a.uv - 0.5) * cell * grow;
  float2 turned = float2(cos(spin) * corner.x - sin(spin) * corner.y,
                         sin(spin) * corner.x + cos(spin) * corner.y);

  Varyings v;
  v.position = center + turned + drift;
  v.uv = center + corner;
  v.data = float4(a.uv, t, r1);
  return v;
}
`;

const SWARM_SKSL = `
uniform shader content;

float2 main(const Varyings v, out half4 color) {
  float2 q = v.data.xy - 0.5;
  float t = v.data.z;
  float edge = 0.5 - 0.12 * (1.0 + sin(atan(q.y, q.x) * 3.0 + v.data.w * 40.0));
  float blob = 1.0 - smoothstep(edge - 0.05, edge, length(q));
  float inside = mix(1.0, blob, smoothstep(0.0, 0.15, t));

  half4 c = content.eval(v.uv);
  float dark = 0.8 * smoothstep(0.0, 0.5, t);
  float alpha = inside * (1.0 - smoothstep(0.7, 1.0, t));
  color = half4(float4(float3(c.rgb) * (1.0 - dark), float(c.a)) * alpha);
  return v.uv;
}
`;

const CLOTH_VERTEX = `
uniform float2 size;
uniform float progress;

Varyings main(const Attributes a) {
  float t = clamp(progress, 0.0, 1.0);
  float2 p = a.uv * size;
  float wave = sin((a.uv.x * 2.0 + a.uv.y * 1.35 + t * 1.7) * 6.2831853);
  float edge = 1.0 - a.uv.y;
  p.y += edge * wave * size.y * 0.075 * t;
  p.x += sin(a.uv.y * 3.1415926 + t * 6.2831853) * size.x * 0.012 * t;
  p.x += edge * cos(a.uv.y * 4.0 + t * 4.0) * size.x * 0.008 * t;

  Varyings v;
  v.position = p;
  v.uv = a.uv * size;
  v.data = float4(a.uv, t, 0.0);
  return v;
}
`;

const CLOTH_SKSL = `
uniform shader content;

float2 main(const Varyings v, out half4 color) {
  half4 c = content.eval(v.uv);
  float shade = 0.78 + 0.22 * cos(v.data.x * 12.5663706 + v.data.z * 6.2831853);
  color = half4(float4(float3(c.rgb) * shade, float(c.a)));
  return v.uv;
}
`;

const CUBE_FACE = "cube-face";

const CUBE_SKSL = `
uniform shader content;
uniform float2 size;
uniform float light;

half4 main(float2 p) {
  half4 c = content.eval(p);
  float2 q = p / size - 0.5;
  float shade = mix(0.3, 1.0, light) * (1.0 - (1.0 - light) * dot(q, q));
  return half4(float4(float3(c.rgb) * shade, float(c.a)));
}
`;

const LIQUID_GLASS_SKSL = `
uniform shader content;
uniform float2 size;
uniform float progress;

float hash(float2 p) {
  return fract(sin(dot(p, float2(127.1, 311.7))) * 43758.5453);
}

half4 main(float2 p) {
  float t = clamp(progress, 0.0, 1.0);
  float2 uv = p / max(size, float2(1.0));
  float2 q = uv - 0.5;
  float d = length(q);
  float2 dir = d > 0.0001 ? q / d : float2(0.0);
  float lens = smoothstep(0.62, 0.02, d);
  float bend = lens * t * 0.035;
  float2 warp = p + dir * bend * max(size.x, size.y);
  float ripple = sin(d * 38.0 - t * 9.0) * 0.006 * lens * t;
  warp += dir * ripple * max(size.x, size.y);

  half4 center = content.eval(warp);
  half4 red = content.eval(warp + dir * (1.0 + 2.0 * t));
  half4 blue = content.eval(warp - dir * (1.0 + 2.0 * t));
  float3 rgb = float3(red.r, center.g, blue.b);
  float edge = smoothstep(0.30, 0.46, d) * (1.0 - smoothstep(0.44, 0.5, d));
  float highlight = edge * (0.18 + 0.22 * t) * (0.5 + 0.5 * sin(d * 24.0 + t * 5.0));
  rgb += highlight;
  float3 tint = float3(0.72, 0.86, 1.0);
  rgb = mix(rgb, tint, 0.08 * t * lens);
  return half4(float4(rgb, float(center.a)));
}
`;

const CUBE_TRANSITION_SKSL = `
uniform shader content;
uniform float2 size;
uniform float progress;

half4 main(float2 p) {
  float t = clamp(progress, 0.0, 1.0);
  float angle = t * 1.5707963;
  float squeeze = max(0.06, cos(angle));
  float2 center = size * 0.5;
  float2 q = p - center;
  float perspective = 1.0 / (1.0 + 0.55 * t);
  float2 warped = center + float2(q.x / squeeze, q.y * perspective);
  half4 c = content.eval(warped);
  float shade = mix(1.0, 0.28, t) * (1.0 - 0.28 * abs((p.x / max(size.x, 1.0)) - 0.5));
  float edge = smoothstep(0.0, 0.06, squeeze) * (1.0 - smoothstep(0.94, 1.0, squeeze));
  float3 rgb = float3(c.rgb) * shade;
  rgb += float3(0.32, 0.42, 0.55) * (1.0 - smoothstep(0.0, 0.015, abs(squeeze - 0.06))) * t;
  return half4(float4(rgb, float(c.a) * edge));
}
`;

const FROST_SKSL = `
uniform shader content;
uniform float2 size;
uniform float progress;

float hash(float2 p) {
  return fract(sin(dot(p, float2(127.1, 311.7))) * 43758.5453);
}

half4 main(float2 p) {
  float t = clamp(progress, 0.0, 1.0);
  float2 uv = p / max(size, float2(1.0));
  float grain = hash(floor(uv * 160.0));
  float crystal = hash(floor(uv * 42.0) + 3.7);
  half4 sum = half4(0.0);
  float radius = 2.0 + 7.0 * t;
  for (int i = 0; i < 7; i++) {
    float a = float(i) * 0.8975979;
    float r = radius * (0.35 + 0.65 * fract(float(i) * 0.618));
    sum += content.eval(p + float2(cos(a), sin(a)) * r);
  }
  half4 c = sum / 7.0;
  float ice = clamp((grain * 0.6 + crystal * 0.7 - 0.4) * t, 0.0, 1.0);
  float3 tint = mix(float3(0.72, 0.88, 1.0), float3(1.0), crystal);
  float3 rgb = mix(float3(c.rgb), tint, ice * 0.42);
  float sparkle = smoothstep(0.92, 1.0, hash(floor(uv * 210.0))) * t;
  rgb += sparkle * 0.35;
  return half4(float4(rgb, float(c.a)));
}
`;

const THEME_WIPE_SKSL = `
uniform shader content;
uniform float2 size;
uniform float progress;

half4 main(float2 p) {
  float t = clamp(progress, 0.0, 1.0);
  float2 uv = p / max(size, float2(1.0));
  float wave = uv.y + 0.10 * sin(uv.x * 6.2831853 + t * 4.0)
             + 0.035 * sin(uv.x * 17.0 - t * 7.0);
  float cut = smoothstep(t - 0.05, t + 0.05, wave);
  float band = smoothstep(t - 0.16, t, wave) * (1.0 - smoothstep(t, t + 0.02, wave));
  half4 c = content.eval(p);
  float3 glow = mix(float3(0.35, 0.62, 1.0), float3(1.0, 0.82, 0.55), uv.x);
  float3 rgb = mix(float3(c.rgb), glow, band * 0.55 * t);
  return half4(float4(rgb, float(c.a) * cut));
}
`;

const SLIDE_BLUR_SKSL = `
uniform shader content;
uniform float2 size;
uniform float progress;

half4 main(float2 p) {
  float t = clamp(progress, 0.0, 1.0);
  float shift = max(size.x, size.y) * 0.12 * t;
  half4 sum = half4(0.0);
  for (int i = 0; i < 9; i++) {
    float k = float(i) / 8.0 - 0.5;
    sum += content.eval(p + float2(shift * k, 0.0));
  }
  half4 c = sum / 9.0;
  float2 uv = p / max(size, float2(1.0));
  float edge = smoothstep(0.0, 0.08, uv.x) * (1.0 - smoothstep(0.92, 1.0, uv.x));
  return half4(float4(float3(c.rgb), float(c.a) * edge));
}
`;

const DEPTH_OF_FIELD_SKSL = `
uniform shader content;
uniform float2 size;
uniform float progress;

half4 main(float2 p) {
  float t = clamp(progress, 0.0, 1.0);
  float2 center = size * 0.5;
  float2 q = (p - center) / max(size, float2(1.0));
  float focus = smoothstep(0.18, 0.72, length(q));
  float radius = (1.5 + 13.0 * t) * (0.25 + 0.75 * focus);
  half4 sum = half4(0.0);
  float weight = 0.0;
  for (int i = 0; i < 25; i++) {
    float a = float(i) * 2.5132741;
    float r = sqrt(float(i) / 25.0) * radius;
    half4 c = content.eval(p + float2(cos(a), sin(a)) * r);
    sum += c;
    weight += 1.0;
  }
  half4 c = sum / weight;
  float vignette = 1.0 - 0.12 * t * smoothstep(0.3, 0.9, length(q));
  return half4(float4(float3(c.rgb) * vignette, float(c.a)));
}
`;

/** The smoke's tiling value noise, as a PNG URL the engine can sample. */
const noiseUrl = async (): Promise<string> => {
  const side = 256;
  const cells = 8;
  const pixels = new Uint8ClampedArray(side * side * 4);
  for (let index = 0; index < pixels.length; index += 1) {
    const channel = index % 4;
    const pixel = Math.floor(index / 4);
    const u = ((pixel % side) / side) * cells;
    const v = (Math.floor(pixel / side) / side) * cells;
    pixels[index] =
      channel === 3
        ? 255
        : Math.round(
            (255 *
              (valueNoise(u, v, cells, channel) +
                0.5 * valueNoise(u * 2, v * 2, cells * 2, channel))) /
              1.5,
          );
  }
  const canvas = new OffscreenCanvas(side, side);
  const context = canvas.getContext("2d");
  if (context === null) throw new Error("no 2D canvas for the smoke noise");
  context.putImageData(new ImageData(pixels, side, side), 0, 0);
  const blob = await canvas.convertToBlob({ type: "image/png" });
  return URL.createObjectURL(blob);
};

const smooth = (t: number): number => t * t * (3 - 2 * t);

const valueNoise = (
  u: number,
  v: number,
  cells: number,
  channel: number,
): number => {
  const x = Math.floor(u);
  const y = Math.floor(v);
  const fx = smooth(u - x);
  const fy = smooth(v - y);
  const at = (dx: number, dy: number): number =>
    lattice((x + dx) % cells, (y + dy) % cells, channel);
  const top = at(0, 0) + (at(1, 0) - at(0, 0)) * fx;
  const bottom = at(0, 1) + (at(1, 1) - at(0, 1)) * fx;
  return top + (bottom - top) * fy;
};

const lattice = (x: number, y: number, channel: number): number => {
  const mixed =
    Math.imul(x, 374_761_393) ^
    Math.imul(y, 668_265_263) ^
    Math.imul(channel + 1, 2_147_483_647);
  const hashed = Math.imul(mixed ^ (mixed >>> 13), 1_274_126_177);
  return ((hashed ^ (hashed >>> 16)) >>> 0) / 4_294_967_295;
};

/** Registered effects, by the names `domicile-shader()` uses. */
class ShaderEffects {
  private readonly host: EffectsHost | undefined;
  private readonly registered = new Map<string, RegisteredEffect>();
  private readonly lost = new Set<string>();
  private noise: Promise<string | undefined> | null = null;
  private ready = false;
  private failed = false;

  constructor(host: EffectsHost | undefined) {
    this.host = host;
    // A lost effect may have hung the GPU.  Domicile's reference shell keeps
    // it off until the next session instead of immediately re-registering a
    // program that could hang again.
    host?.on?.("lost", (name) => {
      console.warn(`[shader-effects] ${name} was lost; it stays off until the shell restarts`);
      this.lost.add(name);
      this.registered.delete(name);
      this.ready = this.registered.size > 0;
      this.failed = true;
    });
  }

  /** The smoke's noise, generated on the first registration. */
  private noiseUrl(): Promise<string | undefined> {
    if (this.noise === null) {
      this.noise =
        this.host === undefined
          ? Promise.resolve(undefined)
          : noiseUrl().catch((error: unknown) => {
              console.warn("[shader-effects] no smoke noise:", error);
              return undefined;
            });
    }
    return this.noise;
  }

  /** Compiles every effect; safe to call more than once. */
  async register(): Promise<void> {
    if (this.ready || this.failed || this.host === undefined) return;
    try {
      const noise = await this.noiseUrl();
      const definitions: [string, ShaderEffect][] = [
        ["dissolve", { sksl: DISSOLVE }],
        ["swarm", {
          mesh: { instances: SWARM_COLUMNS * SWARM_ROWS },
          outset: "screen",
          sksl: SWARM_SKSL,
          vertex: SWARM_VERTEX,
        }],
        ["cloth", {
          mesh: { grid: [24, 16] },
          outset: 0,
          sksl: CLOTH_SKSL,
          vertex: CLOTH_VERTEX,
        }],
        [CUBE_FACE, { outset: 0, sksl: CUBE_SKSL }],
        ["liquid-glass", { outset: 0, sksl: LIQUID_GLASS_SKSL }],
        ["cube", { outset: 0, sksl: CUBE_TRANSITION_SKSL }],
        ["frost", { outset: 0, sksl: FROST_SKSL }],
        ["theme-wipe", { outset: 0, sksl: THEME_WIPE_SKSL }],
        ["slide-blur", { outset: 0, sksl: SLIDE_BLUR_SKSL }],
        ["depth-of-field", { outset: 0, sksl: DEPTH_OF_FIELD_SKSL }],
      ];
      if (noise !== undefined) {
        definitions.push(["smoke", { images: { noise }, outset: "screen", sksl: SMOKE }]);
      }
      for (const shader of loadCustomShaders()) {
        if (this.lost.has(shader.id)) continue;
        definitions.push([shader.id, customShaderToEffect(shader)]);
      }
      const results = await Promise.all(
        definitions
          .filter(([name]) => !this.lost.has(name))
          .map(async ([name, effect]) => {
            const registered = resultOr<RegisteredEffect | undefined>(
              await this.host?.register(name, effect),
              undefined,
            );
            if (registered === undefined) {
              console.warn(`[shader-effects] ${name} did not compile`);
              return false;
            }
            this.registered.set(name, registered);
            return true;
          }),
      );
      this.ready = results.some(Boolean);
    } catch (error) {
      console.warn("[shader-effects] registration failed:", error);
    } finally {
      this.failed = !this.ready;
    }
  }

  /**
   * Re-arm registration after the GPU dropped an effect or after an effect
   * was disabled. `register()` refuses to run while `failed` is set, so the
   * settings master switch calls this when shader effects are turned on.
   */
  retry(): void {
    this.failed = false;
    this.ready = false;
    this.lost.clear();
  }

  /**
   * Register shaders the user added or edited while the shell is running.
   * Built-ins keep their state; deleted custom names stop drawing at once and
   * newly saved ones become available without a restart.
   */
  async reloadCustom(): Promise<void> {
    if (this.host === undefined) return;
    const wanted = new Map(loadCustomShaders().map((shader) => [shader.id, shader]));
    for (const name of [...this.registered.keys()]) {
      if (name.startsWith("custom-") && !wanted.has(name)) this.registered.delete(name);
    }
    const pending = [...wanted.values()].filter((shader) => !this.lost.has(shader.id));
    if (pending.length > 0) {
      await Promise.all(
        pending.map(async (shader) => {
          const registered = resultOr<RegisteredEffect | undefined>(
            await this.host?.register(shader.id, customShaderToEffect(shader)),
            undefined,
          );
          if (registered === undefined) {
            console.warn(`[shader-effects] custom shader ${shader.id} did not compile`);
            return;
          }
          this.registered.set(shader.id, registered);
        }),
      );
    }
    this.ready = this.registered.size > 0;
    this.failed = !this.ready;
  }

  /** Whether `name` is compiled and ready to draw. */
  has(name: ShaderEffectName): boolean {
    return name !== "none" && this.registered.has(name);
  }

  /** The CSS filter that draws `name` at `progress`. */
  filter(name: ShaderEffectName, progress: number): string {
    if (!this.has(name)) return "none";
    const scale =
      typeof devicePixelRatio === "number" && devicePixelRatio > 0
        ? devicePixelRatio
        : 1;
    const args = name === "smoke"
      ? `${progress.toFixed(3)}, ${scale}`
      : progress.toFixed(3);
    return `domicile-shader(${name}, ${args})`;
  }

  /**
   * Plays `name` on `element`. Resolves when the animation ends; `false`
   * when the effect is unavailable, so the caller can use the CSS preset.
   */
  async play(
    element: HTMLElement,
    name: ShaderEffectName,
    direction: "open" | "close",
    duration: number,
    easing: string,
  ): Promise<boolean> {
    if (!this.has(name)) return false;
    const frames =
      direction === "close"
        ? [{ filter: this.filter(name, 0) }, { filter: this.filter(name, 1) }]
        : [{ filter: this.filter(name, 1) }, { filter: this.filter(name, 0) }];
    let animation: Animation;
    try {
      animation = element.animate(frames, {
        duration,
        easing,
        fill: "both",
      });
    } catch {
      return false;
    }
    try {
      await animation.finished;
      return true;
    } catch {
      return true;
    } finally {
      try {
        animation.cancel();
      } catch {
        // The element may already be gone.
      }
    }
  }
}

export { ShaderEffects };
