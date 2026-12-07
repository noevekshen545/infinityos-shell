import { h, icon, replace } from "./dom";
import { formatTimer, ringProgress } from "./clock-utils";
import "./clock-app.css";

type Lang = "ru" | "en";

type Options = {
  lang: Lang;
  notify?: (message: string) => void;
  close?: () => void;
};

const PRESETS = [1, 3, 5, 10, 15, 25, 45, 60];

export class TimerApp {
  private readonly options: Options;
  private readonly root: HTMLElement;
  private duration = 5 * 60_000;
  private remaining = this.duration;
  private running = false;
  private finished = false;
  private endAt = 0;
  private timer: number | undefined;
  private audio: AudioContext | null = null;

  private digitsEl!: HTMLElement;
  private ringEl!: HTMLElement;
  private statusEl!: HTMLElement;
  private startBtn!: HTMLButtonElement;
  private resetBtn!: HTMLButtonElement;
  private presetsEl!: HTMLElement;
  private hoursInput!: HTMLInputElement;
  private minutesInput!: HTMLInputElement;
  private secondsInput!: HTMLInputElement;

  constructor(options: Options) {
    this.options = options;
    this.root = h("div", { class: "clock-app timer-app" });
    this.root.tabIndex = 0;
    this.root.addEventListener("keydown", (event) => this.onKey(event));
    this.build();
  }

  element(): HTMLElement {
    return this.root;
  }

  open(): void {
    this.syncInputs();
    this.update();
    window.setTimeout(() => this.root.focus(), 30);
  }

  close(): void {
    this.destroy();
    this.options.close?.();
  }

  destroy(): void {
    this.stopTimer();
    this.closeAudio();
  }

  private closeAudio(): void {
    if (this.audio !== null) {
      void this.audio.close().catch(() => undefined);
      this.audio = null;
    }
  }

  private l(ru: string, en: string): string {
    return this.options.lang === "ru" ? ru : en;
  }

  private build(): void {
    this.digitsEl = h("span", { class: "clock-main", text: formatTimer(this.remaining) });
    this.statusEl = h("span", { class: "clock-sub", text: this.l("Готов", "Ready") });
    this.ringEl = h(
      "div",
      { class: "clock-ring" },
      h(
        "div",
        { class: "clock-ring-inner" },
        h("span", { class: "clock-kicker", text: this.l("Осталось", "Remaining") }),
        h("div", { class: "clock-digits" }, this.digitsEl),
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
    this.resetBtn = h(
      "button",
      {
        class: "clock-secondary",
        attrs: { type: "button" },
        on: { click: () => this.reset() },
      },
      h("span", { text: this.l("Сброс", "Reset") }),
    ) as HTMLButtonElement;
    this.hoursInput = this.numberInput(0, 23);
    this.minutesInput = this.numberInput(0, 59);
    this.secondsInput = this.numberInput(0, 59);
    this.hoursInput.addEventListener("input", () => this.applyInputs());
    this.minutesInput.addEventListener("input", () => this.applyInputs());
    this.secondsInput.addEventListener("input", () => this.applyInputs());
    this.presetsEl = h(
      "div",
      { class: "clock-presets" },
      ...PRESETS.map((minutes) =>
        h(
          "button",
          {
            class: "clock-preset",
            attrs: { type: "button", "data-minutes": String(minutes) },
            on: { click: () => this.setDuration(minutes * 60_000) },
          },
          `${minutes} ${this.l("мин", "min")}`,
        ),
      ),
    );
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
            h("b", { text: this.l("Таймер", "Timer") }),
            h("span", { text: "InfinityOS" }),
          ),
        ),
        h("span", { class: "clock-chip", text: this.l("Обратный отсчёт", "Countdown") }),
      ),
      h("div", { class: "clock-stage" }, this.ringEl),
      h("div", { class: "clock-presets-wrap" }, this.presetsEl),
      h(
        "div",
        { class: "clock-inputs" },
        this.inputField(this.l("Часы", "Hours"), this.hoursInput),
        this.inputField(this.l("Минуты", "Minutes"), this.minutesInput),
        this.inputField(this.l("Секунды", "Seconds"), this.secondsInput),
      ),
      h("div", { class: "clock-actions" }, this.startBtn, this.resetBtn),
      h("p", {
        class: "clock-hint",
        text: this.l(
          "Space — старт/пауза · R — сброс. По завершении будет звуковой сигнал и уведомление.",
          "Space — start/pause · R — reset. A sound and notification fire at zero.",
        ),
      }),
    );
    this.syncInputs();
    this.update();
  }

  private numberInput(min: number, max: number): HTMLInputElement {
    const input = h("input", {
      class: "clock-input",
      attrs: { type: "number", min: String(min), max: String(max), step: "1", value: "0" },
    }) as HTMLInputElement;
    return input;
  }

  private inputField(label: string, input: HTMLInputElement): HTMLElement {
    return h(
      "label",
      { class: "clock-field" },
      h("span", { text: label }),
      input,
    );
  }

  private onKey(event: KeyboardEvent): void {
    if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      this.startPause();
    } else if (event.key.toLowerCase() === "r") {
      event.preventDefault();
      this.reset();
    }
  }

  private applyInputs(): void {
    if (this.running) return;
    const hours = Math.max(0, Math.min(23, Number(this.hoursInput.value) || 0));
    const minutes = Math.max(0, Math.min(59, Number(this.minutesInput.value) || 0));
    const seconds = Math.max(0, Math.min(59, Number(this.secondsInput.value) || 0));
    this.setDuration(Math.max(1, hours * 3600 + minutes * 60 + seconds) * 1000);
  }

  private syncInputs(): void {
    const total = Math.max(0, Math.floor(this.duration / 1000));
    this.hoursInput.value = String(Math.floor(total / 3600));
    this.minutesInput.value = String(Math.floor(total / 60) % 60);
    this.secondsInput.value = String(total % 60);
  }

  private setDuration(milliseconds: number): void {
    this.stopTimer();
    this.running = false;
    this.finished = false;
    this.duration = Math.max(1000, Math.round(milliseconds));
    this.remaining = this.duration;
    this.root.classList.remove("is-finished");
    this.syncInputs();
    this.update();
  }

  private startTimer(): void {
    this.stopTimer();
    this.timer = window.setInterval(() => this.update(), 200);
  }

  private stopTimer(): void {
    if (this.timer !== undefined) {
      window.clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  private ensureAudio(): void {
    if (this.audio !== null) {
      void this.audio.resume().catch(() => undefined);
      return;
    }
    try {
      const AudioCtor = window.AudioContext
        ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtor !== undefined) {
        this.audio = new AudioCtor();
        void this.audio.resume().catch(() => undefined);
      }
    } catch {
      this.audio = null;
    }
  }

  private beep(): void {
    this.ensureAudio();
    const context = this.audio;
    if (context !== null) {
      try {
        for (let index = 0; index < 3; index += 1) {
          const start = context.currentTime + index * 0.36;
          const oscillator = context.createOscillator();
          const gain = context.createGain();
          oscillator.type = "sine";
          oscillator.frequency.value = 880;
          gain.gain.setValueAtTime(0.0001, start);
          gain.gain.exponentialRampToValueAtTime(0.18, start + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.26);
          oscillator.connect(gain);
          gain.connect(context.destination);
          oscillator.start(start);
          oscillator.stop(start + 0.3);
        }
      } catch {
        // The notification is still useful without audio.
      }
    }
    this.options.notify?.(this.l("Таймер завершён", "Timer finished"));
  }

  private startPause(): void {
    if (this.running) {
      this.remaining = Math.max(0, this.endAt - performance.now());
      this.running = false;
      this.stopTimer();
      this.update();
      return;
    }
    if (this.remaining <= 0 || this.finished) {
      this.remaining = this.duration;
    }
    this.ensureAudio();
    this.endAt = performance.now() + this.remaining;
    this.running = true;
    this.finished = false;
    this.root.classList.remove("is-finished");
    this.startTimer();
    this.update();
  }

  private reset(): void {
    this.stopTimer();
    this.running = false;
    this.finished = false;
    this.remaining = this.duration;
    this.root.classList.remove("is-finished");
    this.update();
  }

  private update(): void {
    if (this.running) {
      this.remaining = Math.max(0, this.endAt - performance.now());
      if (this.remaining <= 0) {
        this.remaining = 0;
        this.running = false;
        this.finished = true;
        this.stopTimer();
        this.root.classList.add("is-finished");
        this.renderState();
        this.beep();
        return;
      }
    }
    if (!this.root.isConnected && this.running) {
      this.remaining = Math.max(0, this.endAt - performance.now());
      this.running = false;
      this.stopTimer();
    }
    this.renderState();
  }

  private renderState(): void {
    this.digitsEl.textContent = formatTimer(this.remaining);
    const progress = ringProgress(this.remaining, this.duration);
    this.ringEl.style.setProperty("--progress", `${progress * 360}deg`);
    this.statusEl.textContent = this.running
      ? this.l("Идёт", "Running")
      : this.finished
        ? this.l("Готово", "Finished")
        : this.remaining < this.duration
          ? this.l("Пауза", "Paused")
          : this.l("Готов", "Ready");
    this.startBtn.textContent = this.running
      ? this.l("Пауза", "Pause")
      : this.finished
        ? this.l("Повторить", "Repeat")
        : this.remaining < this.duration
          ? this.l("Продолжить", "Resume")
          : this.l("Старт", "Start");
    this.resetBtn.disabled = this.running || (this.remaining === this.duration && !this.finished);
    this.hoursInput.disabled = this.running;
    this.minutesInput.disabled = this.running;
    this.secondsInput.disabled = this.running;
    for (const button of this.presetsEl.querySelectorAll<HTMLButtonElement>(".clock-preset")) {
      const minutes = Number(button.dataset.minutes ?? "0");
      button.classList.toggle("on", minutes * 60_000 === this.duration);
      button.disabled = this.running;
    }
  }
}
