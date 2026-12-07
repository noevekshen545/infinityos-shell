import { h, icon, replace } from "./dom";
import {
  evaluateExpression,
  formatExpression,
  formatNumber,
  type AngleMode,
} from "./calculator";
import "./calculator-app.css";

type Lang = "ru" | "en";

type Options = {
  lang: Lang;
  notify?: (message: string) => void;
  close?: () => void;
};

type HistoryEntry = { expression: string; result: string };

const MAX_HISTORY = 40;

export class CalculatorApp {
  private readonly options: Options;
  private readonly root: HTMLElement;
  private expression = "";
  private result = "0";
  private error = "";
  private history: HistoryEntry[] = [];
  private memory = 0;
  private angle: AngleMode = "deg";
  private justEvaluated = false;
  private status = "";

  constructor(options: Options) {
    this.options = options;
    this.root = h("div", { class: "calc-app" });
    this.root.tabIndex = 0;
    this.root.addEventListener("keydown", (event) => this.onKey(event));
  }

  element(): HTMLElement {
    return this.root;
  }

  open(): void {
    this.render();
    window.setTimeout(() => this.root.focus(), 30);
  }

  close(): void {
    this.options.close?.();
  }

  private l(ru: string, en: string): string {
    return this.options.lang === "ru" ? ru : en;
  }

  private onKey(event: KeyboardEvent): void {
    const key = event.key;
    if (key === "Enter" || key === "=") {
      event.preventDefault();
      this.evaluate();
      return;
    }
    if (key === "Backspace") {
      event.preventDefault();
      this.backspace();
      return;
    }
    if (key === "Escape") {
      event.preventDefault();
      this.clear();
      return;
    }
    if (key === "Delete") {
      event.preventDefault();
      this.clear();
      return;
    }
    if (key === "(" || key === ")" || key === "." || key === "%" || key === "!" || key === "^") {
      event.preventDefault();
      this.input(key);
      return;
    }
    if (/^[0-9]$/.test(key)) {
      event.preventDefault();
      this.input(key);
      return;
    }
    if (key === "+" || key === "-" || key === "*" || key === "/") {
      event.preventDefault();
      this.input(key);
    }
  }

  private input(token: string): void {
    if (this.justEvaluated) {
      if (/^[0-9.(]/.test(token) || token.endsWith("(") || token === "pi" || token === "e") {
        this.expression = "";
      } else {
        this.expression = this.result === "Ошибка" ? "" : this.result;
      }
      this.justEvaluated = false;
      this.error = "";
    }
    this.expression += token;
    this.status = "";
    this.render();
  }

  private function(name: string): void {
    if (this.justEvaluated) {
      this.expression = "";
      this.justEvaluated = false;
    }
    this.expression += `${name}(`;
    this.error = "";
    this.status = "";
    this.render();
  }

  private backspace(): void {
    if (this.justEvaluated) {
      this.clear();
      return;
    }
    const match = this.expression.match(/(sin|cos|tan|asin|acos|atan|sqrt|ln|log|abs|exp)\($/);
    if (match !== null) {
      this.expression = this.expression.slice(0, -match[0].length);
    } else {
      this.expression = this.expression.slice(0, -1);
    }
    this.error = "";
    this.render();
  }

  private clear(): void {
    this.expression = "";
    this.result = "0";
    this.error = "";
    this.justEvaluated = false;
    this.status = "";
    this.render();
  }

  private toggleSign(): void {
    if (this.justEvaluated) {
      this.expression = this.result === "Ошибка" ? "" : this.result;
      this.justEvaluated = false;
    }
    const match = this.expression.match(/(\d+(?:\.\d*)?(?:e[+-]?\d+)?)$/i);
    if (match === null || match.index === undefined) {
      this.expression += "-";
      this.render();
      return;
    }
    const start = match.index;
    const before = this.expression.slice(0, start);
    const previous = before.slice(0, -1);
    if (before.endsWith("-") && (before.length === 1 || /[+\-*/(^]$/.test(previous))) {
      this.expression = before.slice(0, -1) + match[0];
    } else {
      this.expression = `${before}-${match[0]}`;
    }
    this.error = "";
    this.render();
  }

  private evaluate(): void {
    const expression = this.expression.trim();
    if (expression === "") return;
    try {
      const value = evaluateExpression(expression, this.angle);
      const result = formatNumber(value);
      this.result = result;
      this.error = "";
      this.justEvaluated = true;
      this.history = [
        { expression, result },
        ...this.history.filter((entry) => entry.expression !== expression || entry.result !== result),
      ].slice(0, MAX_HISTORY);
      this.status = "";
    } catch (error) {
      this.error = error instanceof Error ? error.message : String(error);
      this.result = "Ошибка";
      this.justEvaluated = false;
    }
    this.render();
  }

  private currentValue(): number {
    if (this.justEvaluated && this.result !== "Ошибка") {
      const value = Number(this.result);
      if (Number.isFinite(value)) return value;
    }
    try {
      return evaluateExpression(this.expression, this.angle);
    } catch {
      return 0;
    }
  }

  private memoryAction(kind: "clear" | "recall" | "add" | "subtract"): void {
    if (kind === "clear") {
      this.memory = 0;
      this.status = this.l("Память очищена", "Memory cleared");
    } else if (kind === "recall") {
      if (this.justEvaluated) {
        this.expression = "";
        this.justEvaluated = false;
      }
      this.expression += formatNumber(this.memory);
      this.status = `${this.l("Из памяти", "From memory")}: ${formatNumber(this.memory)}`;
    } else {
      this.memory += (kind === "add" ? 1 : -1) * this.currentValue();
      this.status = `${this.l("В памяти", "In memory")}: ${formatNumber(this.memory)}`;
    }
    this.render();
  }

  private preview(): string {
    if (this.justEvaluated) return this.error !== "" ? this.error : this.result;
    if (this.error !== "") return this.error;
    if (this.expression.trim() === "") return "0";
    try {
      return formatNumber(evaluateExpression(this.expression, this.angle));
    } catch {
      return "";
    }
  }

  private render(): void {
    const preview = this.preview();
    const display = this.justEvaluated ? this.result : (preview || "0");
    const expression = formatExpression(this.expression);
    const history = this.history.length === 0
      ? h(
          "div",
          { class: "calc-history-empty" },
          icon("clock", 24),
          h("b", { text: this.l("История пуста", "History is empty") }),
          h("span", { text: this.l("Здесь появятся вычисления.", "Calculations appear here.") }),
        )
      : h(
          "div",
          { class: "calc-history-list" },
          ...this.history.map((entry) =>
            h(
              "button",
              {
                class: "calc-history-item",
                attrs: { type: "button", title: entry.expression },
                on: {
                  click: () => {
                    this.expression = entry.result;
                    this.result = entry.result;
                    this.justEvaluated = true;
                    this.error = "";
                    this.render();
                    this.root.focus();
                  },
                },
              },
              h("span", { text: formatExpression(entry.expression) }),
              h("b", { text: entry.result }),
            ),
          ),
        );
    const key = (
      label: string,
      action: () => void,
      kind = "",
      title?: string,
    ): HTMLButtonElement =>
      h(
        "button",
        {
          class: `calc-key ${kind}`.trim(),
          attrs: { type: "button", ...(title === undefined ? {} : { title }) },
          on: {
            click: () => {
              action();
              this.root.focus();
            },
          },
        },
        h("span", { text: label }),
      ) as HTMLButtonElement;
    const sci = (
      label: string,
      action: () => void,
      title?: string,
    ): HTMLButtonElement => key(label, action, "calc-key--sci", title);
    const memory = (
      label: string,
      action: () => void,
    ): HTMLButtonElement => key(label, action, "calc-key--memory");

    replace(
      this.root,
      h(
        "div",
        { class: "calc-layout" },
        h(
          "section",
          { class: "calc-main" },
          h(
            "header",
            { class: "calc-head" },
            h(
              "div",
              { class: "calc-brand" },
              h("span", { class: "calc-mark", text: "∑" }),
              h(
                "div",
                {},
                h("b", { text: this.l("Калькулятор", "Calculator") }),
                h("span", { text: "InfinityOS" }),
              ),
            ),
            h(
              "div",
              { class: "calc-head-actions" },
              h(
                "button",
                {
                  class: `calc-mode ${this.angle === "deg" ? "on" : ""}`.trim(),
                  attrs: { type: "button", title: this.l("Градусы", "Degrees") },
                  on: {
                    click: () => {
                      this.angle = this.angle === "deg" ? "rad" : "deg";
                      this.render();
                      this.root.focus();
                    },
                  },
                },
                this.angle === "deg" ? "DEG" : "RAD",
              ),
              h(
                "button",
                {
                  class: "calc-ghost",
                  attrs: { type: "button", title: this.l("Копировать результат", "Copy result") },
                  on: {
                    click: () => {
                      const clipboard = navigator.clipboard;
                      if (clipboard === undefined) {
                        this.status = this.l("Буфер обмена недоступен", "Clipboard unavailable");
                        this.render();
                        return;
                      }
                      void clipboard.writeText(display).then(() => {
                        this.status = this.l("Скопировано", "Copied");
                        this.render();
                      }).catch(() => undefined);
                    },
                  },
                },
                icon("clipboard", 14),
              ),
            ),
          ),
          h(
            "div",
            { class: "calc-display" },
            h(
              "div",
              { class: "calc-badges" },
              h("span", { class: "calc-badge", text: this.angle === "deg" ? "DEG" : "RAD" }),
              this.memory === 0
                ? null
                : h("span", { class: "calc-badge calc-badge--mem", text: `M ${formatNumber(this.memory)}` }),
              this.error === "" ? null : h("span", { class: "calc-badge calc-badge--error", text: this.error }),
            ),
            h("div", { class: "calc-expression", text: expression || " " }),
            h("div", { class: `calc-result ${this.error === "" ? "" : "is-error"}`.trim(), text: display }),
          ),
          h(
            "div",
            { class: "calc-memory-row" },
            memory("MC", () => this.memoryAction("clear")),
            memory("MR", () => this.memoryAction("recall")),
            memory("M+", () => this.memoryAction("add")),
            memory("M−", () => this.memoryAction("subtract")),
          ),
          h(
            "div",
            { class: "calc-scientific" },
            sci("sin", () => this.function("sin")),
            sci("cos", () => this.function("cos")),
            sci("tan", () => this.function("tan")),
            sci("√", () => this.function("sqrt")),
            sci("ln", () => this.function("ln")),
            sci("log", () => this.function("log")),
            sci("x²", () => this.input("^2")),
            sci("xʸ", () => this.input("^")),
            sci("π", () => this.input("pi")),
            sci("e", () => this.input("e")),
            sci("n!", () => this.input("!")),
            sci("1/x", () => this.input("^(-1)")),
          ),
          h(
            "div",
            { class: "calc-keypad" },
            key("C", () => this.clear(), "calc-key--danger"),
            key("(", () => this.input("("), "calc-key--fn"),
            key(")", () => this.input(")"), "calc-key--fn"),
            key("⌫", () => this.backspace(), "calc-key--fn"),
            key("7", () => this.input("7")),
            key("8", () => this.input("8")),
            key("9", () => this.input("9")),
            key("÷", () => this.input("/"), "calc-key--op"),
            key("4", () => this.input("4")),
            key("5", () => this.input("5")),
            key("6", () => this.input("6")),
            key("×", () => this.input("*"), "calc-key--op"),
            key("1", () => this.input("1")),
            key("2", () => this.input("2")),
            key("3", () => this.input("3")),
            key("−", () => this.input("-"), "calc-key--op"),
            key("0", () => this.input("0")),
            key(".", () => this.input(".")),
            key("±", () => this.toggleSign(), "calc-key--fn"),
            key("+", () => this.input("+"), "calc-key--op"),
            key("=", () => this.evaluate(), "calc-key--eq"),
          ),
          h(
            "p",
            { class: "calc-status", text: this.status || this.l("Enter — вычислить · Esc — очистить", "Enter — evaluate · Esc — clear") },
          ),
        ),
        h(
          "aside",
          { class: "calc-history" },
          h(
            "div",
            { class: "calc-history-head" },
            h("b", { text: this.l("История", "History") }),
            h(
              "button",
              {
                class: "calc-ghost",
                attrs: { type: "button", title: this.l("Очистить историю", "Clear history") },
                on: {
                  click: () => {
                    this.history = [];
                    this.render();
                    this.root.focus();
                  },
                },
              },
              icon("trash", 13),
            ),
          ),
          history,
        ),
      ),
    );
  }
}
