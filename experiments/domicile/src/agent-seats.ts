/**
 * Agents beside the user: Domicile 1.4 gives each agent its own seat with a
 * pointer, keyboard and clipboard. The shell draws the agent's pointer where
 * it is and lets the user take a window back from it.
 */
import { h, icon } from "./dom";
import type { AgentSeatLike, DomicileLike } from "./core";
import "./agent-seats.css";

type Options = {
  host: HTMLElement;
  domicile: DomicileLike;
  lang: () => "ru" | "en";
};

export class AgentSeatsOverlay {
  private readonly options: Options;
  private readonly root: HTMLElement;
  private readonly cursors = new Map<string, HTMLElement>();
  private popover: HTMLElement | null = null;
  private backdrop: HTMLElement | null = null;
  private openSeat = "";
  private unsubscribe: (() => void) | null = null;
  private renderFrame: number | null = null;

  constructor(options: Options) {
    this.options = options;
    this.root = h("div", {
      class: "agent-seats-layer",
      attrs: { "aria-hidden": "true" },
    });
    options.host.append(this.root);
    const seats = options.domicile.seats;
    if (seats !== undefined) {
      this.unsubscribe = seats.on("change", () => this.scheduleRender());
    }
    this.render();
  }

  destroy(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    if (this.renderFrame !== null) {
      cancelAnimationFrame(this.renderFrame);
      this.renderFrame = null;
    }
    this.closePopover();
    this.root.remove();
  }

  /** Seat updates can arrive once per frame; coalesce DOM writes to one. */
  private scheduleRender(): void {
    if (this.renderFrame !== null) return;
    this.renderFrame = requestAnimationFrame(() => {
      this.renderFrame = null;
      this.render();
    });
  }

  private render(): void {
    const seats = this.options.domicile.seats?.list ?? [];
    const seen = new Set<string>();
    for (const seat of seats) {
      seen.add(seat.id);
      const cursor = this.cursorFor(seat);
      if (seat.pointer === undefined) {
        if (!cursor.hidden) cursor.hidden = true;
      } else {
        if (cursor.hidden) cursor.hidden = false;
        cursor.style.transform = `translate3d(${seat.pointer.x}px, ${seat.pointer.y}px, 0)`;
      }
      const holding = seat.holds.length > 0 ? "true" : "";
      if (cursor.dataset.holding !== holding) cursor.dataset.holding = holding;
      const title =
        seat.holds.length > 0
          ? this.text(
              `${seat.name}: ${String(seat.holds.length)} окон`,
              `${seat.name}: ${String(seat.holds.length)} windows`,
            )
          : seat.name;
      if (cursor.title !== title) cursor.title = title;
      const label = cursor.querySelector(".agent-seat-label");
      if (label !== null && label.textContent !== seat.name) label.textContent = seat.name;
    }
    for (const [id, cursor] of this.cursors) {
      if (!seen.has(id)) {
        cursor.remove();
        this.cursors.delete(id);
      }
    }
    if (this.openSeat !== "" && !seen.has(this.openSeat)) this.closePopover();
  }

  private cursorFor(seat: AgentSeatLike): HTMLElement {
    const existing = this.cursors.get(seat.id);
    if (existing !== undefined) return existing;
    const cursor = h(
      "button",
      {
        class: "agent-seat-cursor",
        attrs: { type: "button", tabindex: "-1" },
        on: {
          click: (event: Event) => {
            event.stopPropagation();
            this.togglePopover(seat);
          },
        },
      },
      h("span", { class: "agent-seat-dot", html: icon("pointer", 14) }),
      h("span", { class: "agent-seat-label", text: seat.name }),
    );
    this.cursors.set(seat.id, cursor);
    this.root.append(cursor);
    return cursor;
  }

  private togglePopover(seat: AgentSeatLike): void {
    if (this.openSeat === seat.id) {
      this.closePopover();
      return;
    }
    this.closePopover();
    this.openSeat = seat.id;
    const cursor = this.cursors.get(seat.id);
    const rect = cursor?.getBoundingClientRect();
    const backdrop = h("div", {
      class: "agent-seat-backdrop",
      on: { click: () => this.closePopover() },
    });
    const popover = h("div", {
      class: "agent-seat-popover",
      attrs: { role: "dialog", "aria-label": seat.name },
    });
    popover.style.left = `${Math.max(12, Math.min(rect?.left ?? 12, window.innerWidth - 300))}px`;
    popover.style.top = `${Math.max(12, Math.min((rect?.top ?? 80) + 24, window.innerHeight - 240))}px`;
    const windows = this.options.domicile.windows.list ?? [];
    popover.append(
      h(
        "div",
        { class: "agent-seat-head" },
        h("span", {
          class: "agent-seat-avatar",
          text: (seat.name || "A").slice(0, 1).toUpperCase(),
        }),
        h(
          "div",
          {},
          h("b", { text: seat.name }),
          h("small", {
            text:
              seat.holds.length === 0
                ? this.text("не держит окон", "holds no windows")
                : this.text(
                    `держит окон: ${String(seat.holds.length)}`,
                    `windows held: ${String(seat.holds.length)}`,
                  ),
          }),
        ),
      ),
    );
    if (seat.holds.length === 0) {
      popover.append(
        h("p", {
          class: "agent-seat-note",
          text: this.text(
            "Агент работает, но сейчас не держит ни одного окна.",
            "The agent is running but holds no windows right now.",
          ),
        }),
      );
    }
    for (const appId of seat.holds) {
      const held = windows.find((window) => window.appId === appId);
      popover.append(
        h(
          "div",
          { class: "agent-seat-row" },
          h(
            "span",
            { class: "agent-seat-row-title" },
            h("b", { text: held?.title || appId }),
            h("small", { text: appId }),
          ),
          h("button", {
            class: "browser-panel-action",
            attrs: { type: "button" },
            text: this.text("Забрать", "Take over"),
            on: {
              click: () => {
                this.options.domicile.seats?.takeOver(appId);
                this.closePopover();
              },
            },
          }),
        ),
      );
    }
    for (const appId of seat.taken) {
      popover.append(
        h(
          "div",
          { class: "agent-seat-row" },
          h(
            "span",
            { class: "agent-seat-row-title" },
            h("b", { text: windows.find((window) => window.appId === appId)?.title || appId }),
            h("small", { text: this.text("забрано у агента", "taken from the agent") }),
          ),
          h("button", {
            class: "browser-panel-action",
            attrs: { type: "button" },
            text: this.text("Вернуть", "Give back"),
            on: {
              click: () => {
                this.options.domicile.seats?.giveBack(appId);
                this.closePopover();
              },
            },
          }),
        ),
      );
    }
    popover.append(
      h(
        "div",
        { class: "agent-seat-actions" },
        h("button", {
          class: "browser-panel-action",
          attrs: { type: "button" },
          text: this.text("Закрыть", "Close"),
          on: { click: () => this.closePopover() },
        }),
      ),
    );
    this.root.append(backdrop, popover);
    this.backdrop = backdrop;
    this.popover = popover;
  }

  private text(ru: string, en: string): string {
    return this.options.lang() === "ru" ? ru : en;
  }

  private closePopover(): void {
    this.popover?.remove();
    this.backdrop?.remove();
    this.popover = null;
    this.backdrop = null;
    this.openSeat = "";
  }
}
