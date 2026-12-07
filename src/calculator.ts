/**
 * Safe expression evaluator for the InfinityOS calculator.
 *
 * The Qwen calculator used a browser `eval`; this parser evaluates the same
 * arithmetic without executing arbitrary JavaScript.  Supported operators:
 * + - * / ^, postfix % and !, parentheses, constants pi/e and the common
 * scientific functions.
 */

export type AngleMode = "deg" | "rad";

const FUNCTIONS: Record<string, (value: number, mode: AngleMode) => number> = {
  sin: (value, mode) => Math.sin(mode === "deg" ? (value * Math.PI) / 180 : value),
  cos: (value, mode) => Math.cos(mode === "deg" ? (value * Math.PI) / 180 : value),
  tan: (value, mode) => Math.tan(mode === "deg" ? (value * Math.PI) / 180 : value),
  asin: (value, mode) => (mode === "deg" ? (Math.asin(value) * 180) / Math.PI : Math.asin(value)),
  acos: (value, mode) => (mode === "deg" ? (Math.acos(value) * 180) / Math.PI : Math.acos(value)),
  atan: (value, mode) => (mode === "deg" ? (Math.atan(value) * 180) / Math.PI : Math.atan(value)),
  sqrt: (value) => {
    if (value < 0) throw new Error("Корень из отрицательного числа");
    return Math.sqrt(value);
  },
  cbrt: (value) => Math.cbrt(value),
  ln: (value) => {
    if (value <= 0) throw new Error("Логарифм не положителен");
    return Math.log(value);
  },
  log: (value) => {
    if (value <= 0) throw new Error("Логарифм не положителен");
    return Math.log10(value);
  },
  abs: (value) => Math.abs(value),
  exp: (value) => Math.exp(value),
};

const normalize = (input: string): string =>
  input
    .replace(/[×·]/g, "*")
    .replace(/÷/g, "/")
    .replace(/[−–]/g, "-")
    .replace(/π/g, "pi")
    .replace(/√/g, "sqrt")
    .replace(/,/g, ".")
    .trim();

const isDigit = (char: string): boolean => char >= "0" && char <= "9";
const isLetter = (char: string): boolean =>
  (char >= "a" && char <= "z") || (char >= "A" && char <= "Z");

const factorial = (value: number): number => {
  if (!Number.isInteger(value) || value < 0 || value > 170) {
    throw new Error("Факториал только для целых 0…170");
  }
  let result = 1;
  for (let index = 2; index <= value; index += 1) result *= index;
  return result;
};

class Parser {
  private position = 0;

  constructor(
    private readonly input: string,
    private readonly mode: AngleMode,
  ) {}

  parse(): number {
    const value = this.expression();
    this.skip();
    if (this.position < this.input.length) {
      throw new Error(`Лишний символ «${this.input[this.position]}»`);
    }
    return value;
  }

  private expression(): number {
    let value = this.term();
    for (;;) {
      this.skip();
      const char = this.peek();
      if (char !== "+" && char !== "-") return value;
      this.position += 1;
      const right = this.term();
      value = char === "+" ? value + right : value - right;
    }
  }

  private term(): number {
    let value = this.factor();
    for (;;) {
      this.skip();
      const char = this.peek();
      if (char !== "*" && char !== "/") return value;
      this.position += 1;
      const right = this.factor();
      if (char === "/" && right === 0) throw new Error("Деление на ноль");
      value = char === "*" ? value * right : value / right;
    }
  }

  private factor(): number {
    const base = this.unary();
    this.skip();
    if (this.peek() !== "^") return base;
    this.position += 1;
    return Math.pow(base, this.factor());
  }

  private unary(): number {
    this.skip();
    const char = this.peek();
    if (char === "+" || char === "-") {
      this.position += 1;
      const value = this.unary();
      return char === "-" ? -value : value;
    }
    return this.postfix();
  }

  private postfix(): number {
    let value = this.primary();
    for (;;) {
      this.skip();
      if (this.peek() === "!") {
        this.position += 1;
        value = factorial(value);
        continue;
      }
      if (this.peek() === "%") {
        this.position += 1;
        value /= 100;
        continue;
      }
      return value;
    }
  }

  private primary(): number {
    this.skip();
    const char = this.peek();
    if (char === "(") {
      this.position += 1;
      const value = this.expression();
      this.expect(")");
      return value;
    }
    if (isDigit(char) || char === ".") return this.number();
    if (isLetter(char)) return this.identifier();
    throw new Error("Ожидалось число");
  }

  private number(): number {
    const start = this.position;
    let seenDot = false;
    while (this.position < this.input.length) {
      const char = this.input[this.position] ?? "";
      if (isDigit(char)) {
        this.position += 1;
        continue;
      }
      if (char === "." && !seenDot) {
        seenDot = true;
        this.position += 1;
        continue;
      }
      break;
    }
    // Scientific notation: 1e12, 2.5E-7. The letter `e` alone still parses as
    // Euler's constant because an exponent must be followed by digits.
    const marker = this.input[this.position] ?? "";
    if (marker === "e" || marker === "E") {
      let cursor = this.position + 1;
      const sign = this.input[cursor] ?? "";
      if (sign === "+" || sign === "-") cursor += 1;
      if (isDigit(this.input[cursor] ?? "")) {
        while (isDigit(this.input[cursor] ?? "")) cursor += 1;
        this.position = cursor;
      }
    }
    const raw = this.input.slice(start, this.position);
    const value = Number(raw);
    if (!Number.isFinite(value)) throw new Error(`Некорректное число «${raw}»`);
    return value;
  }

  private identifier(): number {
    const start = this.position;
    while (isLetter(this.peek())) this.position += 1;
    const name = this.input.slice(start, this.position).toLowerCase();
    if (name === "pi") return Math.PI;
    if (name === "e") return Math.E;
    const fn = FUNCTIONS[name];
    if (fn === undefined) throw new Error(`Неизвестная функция «${name}»`);
    this.skip();
    this.expect("(");
    const argument = this.expression();
    this.expect(")");
    const value = fn(argument, this.mode);
    if (!Number.isFinite(value)) throw new Error("Результат не является числом");
    return value;
  }

  private expect(char: string): void {
    this.skip();
    if (this.peek() !== char) throw new Error(`Ожидалось «${char}»`);
    this.position += 1;
  }

  private skip(): void {
    while (this.position < this.input.length && /\s/.test(this.input[this.position] ?? "")) {
      this.position += 1;
    }
  }

  private peek(): string {
    return this.input[this.position] ?? "";
  }
}

export const evaluateExpression = (input: string, mode: AngleMode = "deg"): number => {
  const normalized = normalize(input);
  if (normalized === "") throw new Error("Введите выражение");
  const value = new Parser(normalized, mode).parse();
  if (!Number.isFinite(value)) throw new Error("Результат не является числом");
  return value;
};

export const formatNumber = (value: number): string => {
  if (!Number.isFinite(value)) return "Ошибка";
  if (Object.is(value, -0)) value = 0;
  const absolute = Math.abs(value);
  if (absolute !== 0 && (absolute >= 1e12 || absolute < 1e-6)) {
    return value
      .toExponential(8)
      .replace(/(\.\d*?[1-9])0+e/, "$1e")
      .replace(/\.0+e/, "e")
      .replace("e+", "e");
  }
  const precision = value.toPrecision(12);
  const text = precision.includes(".") ? precision.replace(/\.?0+$/, "") : precision;
  return text === "" || text === "-0" ? "0" : text;
};

export const formatExpression = (input: string): string =>
  input
    .replace(/\*/g, " × ")
    .replace(/\//g, " ÷ ")
    .replace(/(?<![eE])\+/g, " + ")
    .replace(/(?<![eE])-/g, " − ")
    .replace(/\s+/g, " ")
    .trim();
