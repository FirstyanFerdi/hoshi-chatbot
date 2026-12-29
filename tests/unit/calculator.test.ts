import { describe, expect, it } from "vitest";
import { evaluateMath } from "@/server/agent/calculator";

describe("calculator aman tanpa eval", () => {
  it("menghitung aritmetika dasar dan prioritas operator", () => {
    expect(evaluateMath("2 + 3 * 4")).toBe(14);
    expect(evaluateMath("(12 + 8) * sqrt(16)")).toBe(80);
    expect(evaluateMath("10 - 3 - 2")).toBe(5);
    expect(evaluateMath("17 % 5")).toBe(2);
    expect(evaluateMath("20 / 4 * 2")).toBe(10);
  });

  it("mendukung pangkat kanan-asosiatif, unary minus, dan notasi ilmiah", () => {
    expect(evaluateMath("2^3^2")).toBe(512);
    expect(evaluateMath("-5 + 12")).toBe(7);
    expect(evaluateMath("-(2 + 3) * -2")).toBe(10);
    expect(evaluateMath("1.5e2 + 2.5e1")).toBe(175);
    expect(evaluateMath("1e-3 * 1000")).toBeCloseTo(1, 10);
  });

  it("mendukung konstanta dan fungsi matematika", () => {
    expect(evaluateMath("sin(pi / 2)")).toBeCloseTo(1, 10);
    expect(evaluateMath("cos(0)")).toBe(1);
    expect(evaluateMath("ln(e)")).toBeCloseTo(1, 10);
    expect(evaluateMath("log(1000)")).toBeCloseTo(3, 10);
    expect(evaluateMath("abs(-42)")).toBe(42);
    expect(evaluateMath("floor(3.9) + ceil(3.1) + round(2.6)")).toBe(10);
    expect(evaluateMath("min(8, 3, 5) + max(2, 9, 4)")).toBe(12);
    expect(evaluateMath("pow(2, 10)")).toBe(1024);
    expect(evaluateMath("exp(0)")).toBe(1);
  });

  it("menolak ekspresi invalid atau berbahaya", () => {
    expect(() => evaluateMath("")).toThrow(/kosong/i);
    expect(() => evaluateMath("1 + ".repeat(100) + "1")).toThrow(/terlalu panjang/i);
    expect(() => evaluateMath("10 / 0")).toThrow(/nol/i);
    expect(() => evaluateMath("10 % 0")).toThrow(/nol/i);
    expect(() => evaluateMath("sqrt(-4)")).toThrow(/≥ 0/);
    expect(() => evaluateMath("log(0)")).toThrow(/> 0/);
    expect(() => evaluateMath("9^9999")).toThrow(/batas aman/i);
    expect(() => evaluateMath("pow(9, 9999)")).toThrow(/terhingga/i);
    expect(() => evaluateMath("(1 + 2")).toThrow(/kurung tutup/i);
    expect(() => evaluateMath("1 2")).toThrow(/berlebih/i);
    expect(() => evaluateMath("process.exit(1)")).toThrow();
    expect(() => evaluateMath("constructor")).toThrow(/tidak dikenal/i);
    expect(() => evaluateMath("constructor()")).toThrow(/tidak didukung/i);
    expect(() => evaluateMath("toString")).toThrow(/tidak dikenal/i);
    expect(() => evaluateMath("toString()")).toThrow(/tidak didukung/i);
    expect(() => evaluateMath("__proto__")).toThrow(/tidak dikenal/i);
    expect(() => evaluateMath("eval('2+2')")).toThrow(/tidak dikenali/i);
    expect(() => evaluateMath("eval(2+2)")).toThrow(/tidak didukung/i);
  });
});
