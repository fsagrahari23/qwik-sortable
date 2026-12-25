import { describe, expect, it } from "vitest";
import { distanceTo, edgeSpeed, indexAt, shiftOf, slotStart, type Span } from "../src/lib/geometry";
import { reorder } from "../src/lib/helpers";

/** Lays out sizes one after another with a gap. */
const layout = (sizes: number[], gap: number): Span[] => {
  let at = 0;
  return sizes.map((size) => {
    const span = { start: at, end: at + size };
    at += size + gap;
    return span;
  });
};

const sizes = [40, 90, 20, 60];
const gap = 10;

describe("predicted layout", () => {
  // For every possible move, the shifted items must sit exactly where a real re-layout puts them.
  for (let from = 0; from < sizes.length; from++) {
    for (let to = 0; to < sizes.length; to++) {
      it(`matches the real layout for ${from} -> ${to}`, () => {
        const spans = layout(sizes, gap);
        const others = spans.filter((_, i) => i !== from);
        const size = sizes[from];
        const real = layout(reorder(sizes, from, to), gap);
        const realOthers = real.filter((_, i) => i !== to);
        others.forEach((span, i) => {
          expect(span.start + shiftOf(i, from, to, size + gap)).toBe(realOthers[i].start);
        });
        expect(slotStart(others, spans[from], from, to, size, gap, 0)).toBe(real[to].start);
      });
      it(`keeps index ${to} when the item rests in its slot (from ${from})`, () => {
        const spans = layout(sizes, gap);
        const others = spans.filter((_, i) => i !== from);
        const start = slotStart(others, spans[from], from, to, sizes[from], gap, 0);
        expect(indexAt(others, { start, end: start + sizes[from] }, from)).toBe(to);
      });
    }
  }
});

describe("entering another list", () => {
  const others = layout([40, 40], 10);
  it("picks an index from the middle of the dragged item", () => {
    expect(indexAt(others, { start: -30, end: 10 }, -1)).toBe(0);
    expect(indexAt(others, { start: 20, end: 60 }, -1)).toBe(1);
    expect(indexAt(others, { start: 80, end: 120 }, -1)).toBe(2);
  });
  it("handles empty lists and the end of a list", () => {
    expect(indexAt([], { start: 0, end: 10 }, -1)).toBe(0);
    expect(slotStart([], undefined, -1, 0, 40, 10, 7)).toBe(7);
    expect(slotStart(others, undefined, -1, 2, 40, 10, 0)).toBe(100);
  });
});

describe("pointer maths", () => {
  it("measures the distance to a box", () => {
    const box = { left: 0, top: 0, right: 10, bottom: 10 };
    expect(distanceTo(box, 5, 5)).toBe(0);
    expect(distanceTo(box, 13, 14)).toBe(5);
  });
  it("scrolls only near the edges", () => {
    expect(edgeSpeed(400, 0, 800)).toBe(0);
    expect(edgeSpeed(5, 0, 800)).toBeLessThan(0);
    expect(edgeSpeed(900, 0, 800)).toBe(14);
  });
});
