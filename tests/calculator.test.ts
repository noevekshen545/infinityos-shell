import assert from "node:assert/strict";
import { test } from "node:test";
import {
  evaluateExpression,
  formatExpression,
  formatNumber,
} from "../src/calculator";

const close = (actual: number, expected: number, epsilon = 1e-9): void => {
  assert.ok(Math.abs(actual - expected) < epsilon, `${actual} != ${expected}`);
};

test("calculator keeps operator precedence and parentheses", () => {
  assert.equal(evaluateExpression("2+3*4"), 14);
  assert.equal(evaluateExpression("(2+3)*4"), 20);
  assert.equal(evaluateExpression("-5+2"), -3);
  assert.equal(evaluateExpression("2^3^2"), 512);
  assert.equal(evaluateExpression("10/4"), 2.5);
});

test("calculator supports percentages, factorial and constants", () => {
  close(evaluateExpression("50%"), 0.5);
  assert.equal(evaluateExpression("5!"), 120);
  close(evaluateExpression("pi"), Math.PI);
  close(evaluateExpression("e"), Math.E);
});

test("calculator supports scientific functions and angle modes", () => {
  close(evaluateExpression("sin(30)", "deg"), 0.5);
  close(evaluateExpression("cos(60)", "deg"), 0.5);
  close(evaluateExpression("sqrt(9)"), 3);
  close(evaluateExpression("ln(e)"), 1);
  close(evaluateExpression("log(100)"), 2);
  close(evaluateExpression("sin(pi/2)", "rad"), 1);
});

test("calculator rejects invalid input instead of executing it", () => {
  assert.throws(() => evaluateExpression("1/0"), /Деление на ноль/);
  assert.throws(() => evaluateExpression("sqrt(-1)"), /Корень/);
  assert.throws(() => evaluateExpression("2+"), /Ожидалось число/);
  assert.throws(() => evaluateExpression("alert(1)"), /Неизвестная функция/);
  assert.throws(() => evaluateExpression(""), /Введите выражение/);
});

test("calculator formats long and tiny results", () => {
  assert.equal(formatNumber(56), "56");
  assert.equal(formatNumber(-0), "0");
  assert.equal(formatNumber(1000000000000), "1e12");
  assert.equal(formatNumber(0.0000000001), "1e-10");
  assert.equal(formatNumber(1 / 3), "0.333333333333");
  assert.equal(formatExpression("2*3+4"), "2 × 3 + 4");
});
