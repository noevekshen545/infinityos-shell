import { h, icon, replace } from "./dom";
import { formatLap, formatStopwatch, ringProgress } from "./clock-utils";
import "./clock-app.css";

type Lang = "ru" | "en";

type Options = {
  lang: Lang;
  close?: () => void;
};

type Lap = { total: number; split: number };

export class StopwatchApp {
  private readonly options: Options;
  private readonly root: HTMLElement;
  private running = false;
  private startedAt = 0;
  private elapsed = 0;
  private timer: number | undefined;
  private laps: Lap[] = [];

  private digitsEl!: HTMLElement;
  private fractionEl!: HTMLElement;
  private ringEl!: HTMLElement;
  private statusEl!: HTMLElement;
  private lapsEl!: HTMLElement;
  private startBtn!: HTMLButtonElement;
  private lapBtn!: HTMLButtonElement;
  private resetBtn!: HTMLButtonElement;

  constructor(options: Options) {
    this.options = options;
    this.root = h("div", { class: "clock-app stopwatch-app" });
    this.root.tabIndex = 0;
    this.root.addEventListener("keydown", (event) => this.onKey(event));
    this.build();
  }

  element(): HTMLElement {
    return this.root;
  }

  open(): void {
    this.update();
    window.setTimeout(() => this.root.focus(), 30);
  }

  close(): void {
    this.stopTimer();
    this.options.close?.();
  }

  destroy(): void {
    this.stopTimer();
  }

  private l(ru: string, en: string): string {
    return this.options.lang === "ru" ? ru : en;
  }

  private build(): void {
    this.digitsEl = h("span", { class: "clock-main", text: "00:00" });
    this.fractionEl = h("span", { class: "clock-fraction", text: ".00" });
    this.statusEl = h("span", { class: "clock-sub", text: this.l("Готов", "Ready") });
    this.ringEl = h(
      "div",
      { class: "clock-ring" },
      h(
        "div",
        { class: "clock-ring-inner" },
        h("span", { class: "clock-kicker", text: this.l("Секундомер", "Stopwatch") }),
        h("div", { class: "clock-digits" }, this.digitsEl, this.fractionEl),
        this.statusEl,
      ),
    );
    this.startBtn = h(
      "button",
      {
        class: "clock-primary",
        attrs: { type: "button" },
        on: { click: () => this.startPause() },
      },
      h("span", { text: this.l("Старт", "Start") }),
    ) as HTMLButtonElement;
    this.lapBtn = h(
      "button",
      {
        class: "clock-secondary",
        attrs: { type: "button" },
        on: { click: () => this.lap() },
      },
      h("span", { text: this.l("Круг", "Lap") }),
    ) as HTMLButtonElement;
    this.resetBtn = h(
      "button",
      {
        class: "clock-secondary",
        attrs: { type: "button" },
        on: { click: () => this.reset() },
      },
      h("span", { text: this.l("Сброс", "Reset") }),
    ) as HTMLButtonElement;
    this.lapsEl = h("div", { class: "clock-laps" });
    replace(
      this.root,
      h(
        "header",
        { class: "clock-head" },
        h(
          "div",
          { class: "clock-brand" },
          h("span", { class: "clock-mark" }, icon("clock", 20)),
          h(
            "div",
            {},
            h("b", { text: this.l("Секундомер", "Stopwatch") }),
            h("span", { text: "InfinityOS" }),
          ),
        ),
        h("span", { class: "clock-chip", text: this.l("Точность 0.01 с", "0.01 s precision") }),
      ),
      h("div", { class: "clock-stage" }, this.ringEl),
      h("div", { class: "clock-actions" }, this.startBtn, this.lapBtn, this.resetBtn),
      h(
        "section",
        { class: "clock-panel" },
        h(
          "div",
          { class: "clock-panel-head" },
          h("b", { text: this.l("Круги", "Laps") }),
          h("span", { class: "clock-count", text: "0" }),
        ),
        this.lapsEl,
      ),
      h("p", {
        class: "clock-hint",
        text: this.l(this.hintRu(), this.hintEn()),
      }),
    );
    this.renderLaps();
  }

  private hintRu(): string {
    return "Space — старт/пауза · L — круг · R — сброс";
  }

  private hintEn(): string {
    return "Space — start/pause · L — lap · R — reset";
  }

  private onKey(event: KeyboardEvent): void {
    if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      this.startPause();
    } else if (event.key.toLowerCase() === "l") {
      event.preventDefault();
      this.lap();
    } else if (event.key.toLowerCase() === "r") {
      event.preventDefault();
      this.reset();
    }
  }

  private currentElapsed(): number {
    return this.running ? this.elapsed + (performance.now() - this.startedAt) : this.elapsed;
  }

  private startTimer(): void {
    this.stopTimer();
    this.timer = window.setInterval(() => this.update(), 31);
  }

  private stopTimer(): void {
    if (this.timer !== undefined) {
      window.clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  private startPause(): void {
    if (this.running) {
      this.elapsed = this.currentElapsed();
      this.running = false;
      this.stopTimer();
    } else {
      this.startedAt = performance.now();
      this.running = true;
      this.startTimer();
    }
    this.update();
  }

  private reset(): void {
    this.stopTimer();
    this.running = false;
    this.elapsed = 0;
    this.laps = [];
    this.update();
    this.renderLaps();
  }

  private lap(): void {
    if (!this.running) return;
    const total = this.currentElapsed();
    const previous = this.laps[0]?.total ?? 0;
    this.laps = [{ total, split: total - previous }, ...this.laps];
    this.renderLaps();
    this.update();
  }

  private update(): void {
    if (this.running && !this.root.isConnected) {
      this.elapsed = this.currentElapsed();
      this.running = false;
      this.stopTimer();
    }
    const parts = formatStopwatch(this.currentElapsed());
    this.digitsEl.textContent = parts.main;
    this.fractionEl.textContent = `.${parts.fraction}`;
    const progress = ringProgress(this.currentElapsed() % 60_000, 60_000);
    this.ringEl.style.setProperty("--progress", `${progress * 360}deg`);
    this.statusEl.textContent = this.running
      ? this.l("Идёт", "Running")
      : this.elapsed > 0
        ? this.l("Пауза", "Paused")
        : this.l("Готов", "Ready");
    this.startBtn.textContent = this.running
      ? this.l("Пауза", "Pause")
      : this.elapsed > 0
        ? this.l("Продолжить", "Resume")
        : this.l("Старт", "Start");
    this.lapBtn.disabled = !this.running;
    this.resetBtn.disabled = this.elapsed === 0 && !this.running;
  }

  private renderLaps(): void {
    const count = this.root.querySelector<HTMLElement>(".clock-count");
    if (count !== null) count.textContent = String(this.laps.length);
    if (this.laps.length === 0) {
      replace(
        this.lapsEl,
        h(
          "div",
          { class: "clock-empty" },
          icon("clock", 22),
          h("b", { text: this.l("Кругов пока нет", "No laps yet") }),
          h("span", { text: this.l("Нажмите «Круг» во время работы.", "Press Lap while the stopwatch runs.") }),
        ),
      );
      return;
    }
    const splits = this.laps.map((lap) => lap.split);
    const fastest = Math.min(...splits);
    const slowest = Math.max(...splits);
    replace(
      this.lapsEl,
      ...this.laps.map((lap, index) =>
        h(
          "div",
          {
            class: `clock-lap ${
              splits.length > 1 && lap.split === fastest
                ? "is-fastest"
                : splits.length > 1 && lap.split === slowest
                  ? "is-slowest"
                  : ""
            }`.trim(),
          },
          h("b", { text: `#${this.laps.length - index}` }),
          h("span", { text: formatLap(lap.split) }),
          h("span", { class: "clock-lap-total", text: formatLap(lap.total) }),
        ),
      ),
    );
  }
}
