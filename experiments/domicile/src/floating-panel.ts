/**
 * Drag and resize support for the floating Domicile palettes.
 *
 * The mini agent and quick notes palette are absolutely positioned inside the
 * shell overlay. This helper converts their centered CSS geometry to explicit
 * left/top/width/height on the first interaction, keeps them inside the host,
 * and remembers the result per palette.
 */

type Geometry = {
  left: number;
  top: number;
  width: number;
  height: number;
};

type Options = {
  element: HTMLElement;
  handle: HTMLElement;
  host: HTMLElement;
  storageKey: string;
  minWidth?: number;
  minHeight?: number;
};

type Interaction = {
  mode: "drag" | "resize";
  pointerId: number;
  startX: number;
  startY: number;
  geometry: Geometry;
};

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), Math.max(min, max));

const isGeometry = (value: unknown): value is Geometry => {
  if (value === null || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return ["left", "top", "width", "height"].every(
    (key) => typeof record[key] === "number" && Number.isFinite(record[key]),
  );
};

export class FloatingPanel {
  private readonly options: Options;
  private readonly minWidth: number;
  private readonly minHeight: number;
  private readonly resizeHandle: HTMLElement;
  private geometry: Geometry | null;
  private interaction: Interaction | null = null;

  private readonly move = (event: PointerEvent): void => {
    if (this.interaction === null || event.pointerId !== this.interaction.pointerId) return;
    event.preventDefault();
    const host = this.hostRect();
    const start = this.interaction.geometry;
    const dx = event.clientX - this.interaction.startX;
    const dy = event.clientY - this.interaction.startY;
    if (this.interaction.mode === "drag") {
      this.apply({
        left: clamp(start.left + dx, 8, host.width - start.width - 8),
        top: clamp(start.top + dy, 8, host.height - start.height - 8),
        width: start.width,
        height: start.height,
      });
      return;
    }
    this.apply({
      left: start.left,
      top: start.top,
      width: clamp(start.width + dx, this.minWidth, host.width - start.left - 8),
      height: clamp(start.height + dy, this.minHeight, host.height - start.top - 8),
    });
  };

  private readonly end = (event: PointerEvent): void => {
    if (this.interaction === null || event.pointerId !== this.interaction.pointerId) return;
    this.interaction = null;
    this.options.element.classList.remove("is-dragging", "is-resizing");
    window.removeEventListener("pointermove", this.move);
    window.removeEventListener("pointerup", this.end);
    window.removeEventListener("pointercancel", this.end);
    this.save();
  };

  private readonly reflow = (): void => {
    if (this.geometry !== null) this.prepare();
  };

  constructor(options: Options) {
    this.options = options;
    this.minWidth = options.minWidth ?? 360;
    this.minHeight = options.minHeight ?? 300;
    this.geometry = this.read();
    this.resizeHandle = document.createElement("span");
    this.resizeHandle.className = "floating-resize";
    this.resizeHandle.setAttribute("aria-hidden", "true");
    options.element.append(this.resizeHandle);
    options.handle.addEventListener("pointerdown", this.dragStart);
    this.resizeHandle.addEventListener("pointerdown", this.resizeStart);
    window.addEventListener("resize", this.reflow);
  }

  /** Apply the saved geometry after the palette becomes visible. */
  prepare(): void {
    const element = this.options.element;
    if (!element.isConnected || element.hidden) return;
    if (this.geometry === null) return;
    const host = this.hostRect();
    const width = clamp(this.geometry.width, this.minWidth, host.width - 16);
    const height = clamp(this.geometry.height, this.minHeight, host.height - 16);
    this.geometry = {
      left: clamp(this.geometry.left, 8, host.width - width - 8),
      top: clamp(this.geometry.top, 8, host.height - height - 8),
      width,
      height,
    };
    this.apply(this.geometry);
  }

  destroy(): void {
    this.options.handle.removeEventListener("pointerdown", this.dragStart);
    this.resizeHandle.removeEventListener("pointerdown", this.resizeStart);
    window.removeEventListener("resize", this.reflow);
    window.removeEventListener("pointermove", this.move);
    window.removeEventListener("pointerup", this.end);
    window.removeEventListener("pointercancel", this.end);
    this.resizeHandle.remove();
  }

  private readonly dragStart = (event: PointerEvent): void => {
    if (event.button !== 0) return;
    const target = event.target;
    if (
      target instanceof Element &&
      target.closest("button, select, input, textarea, a, [data-no-drag]") !== null
    ) {
      return;
    }
    this.begin("drag", event);
  };

  private readonly resizeStart = (event: PointerEvent): void => {
    if (event.button !== 0) return;
    this.begin("resize", event);
  };

  private begin(mode: "drag" | "resize", event: PointerEvent): void {
    event.preventDefault();
    const geometry = this.explicitGeometry();
    this.interaction = {
      mode,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      geometry,
    };
    this.options.element.classList.add(mode === "drag" ? "is-dragging" : "is-resizing");
    window.addEventListener("pointermove", this.move);
    window.addEventListener("pointerup", this.end);
    window.addEventListener("pointercancel", this.end);
  }

  private explicitGeometry(): Geometry {
    const host = this.hostRect();
    if (this.geometry !== null) {
      const width = clamp(this.geometry.width, this.minWidth, host.width - 16);
      const height = clamp(this.geometry.height, this.minHeight, host.height - 16);
      const geometry = {
        left: clamp(this.geometry.left, 8, host.width - width - 8),
        top: clamp(this.geometry.top, 8, host.height - height - 8),
        width,
        height,
      };
      this.apply(geometry);
      return geometry;
    }
    const rect = this.options.element.getBoundingClientRect();
    const width = clamp(rect.width, this.minWidth, host.width - 16);
    const height = clamp(rect.height, this.minHeight, host.height - 16);
    const geometry = {
      left: clamp(rect.left - host.left, 8, host.width - width - 8),
      top: clamp(rect.top - host.top, 8, host.height - height - 8),
      width,
      height,
    };
    this.apply(geometry);
    return geometry;
  }

  private apply(geometry: Geometry): void {
    this.geometry = geometry;
    this.options.element.style.left = `${Math.round(geometry.left)}px`;
    this.options.element.style.top = `${Math.round(geometry.top)}px`;
    this.options.element.style.width = `${Math.round(geometry.width)}px`;
    this.options.element.style.height = `${Math.round(geometry.height)}px`;
    this.options.element.style.bottom = "auto";
    this.options.element.style.transform = "none";
    this.options.element.style.animation = "none";
  }

  private hostRect(): { left: number; top: number; width: number; height: number } {
    const rect = this.options.host.getBoundingClientRect();
    const width = rect.width > 0 ? rect.width : window.innerWidth;
    const height = rect.height > 0 ? rect.height : window.innerHeight;
    return { left: rect.left, top: rect.top, width, height };
  }

  private read(): Geometry | null {
    try {
      const parsed = JSON.parse(localStorage.getItem(this.options.storageKey) ?? "null") as unknown;
      return isGeometry(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  private save(): void {
    if (this.geometry === null) return;
    try {
      localStorage.setItem(this.options.storageKey, JSON.stringify(this.geometry));
    } catch {
      // A full or unavailable localStorage only loses the remembered geometry.
    }
  }
}
