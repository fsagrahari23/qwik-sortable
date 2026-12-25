import { describe, expect, it } from "vitest";
import { applySort, reorder } from "../src/lib/helpers";

describe("reorder", () => {
  it("moves forwards and backwards without changing the input", () => {
    const input = ["a", "b", "c", "d"];
    expect(reorder(input, 0, 2)).toEqual(["b", "c", "a", "d"]);
    expect(reorder(input, 3, 0)).toEqual(["d", "a", "b", "c"]);
    expect(input).toEqual(["a", "b", "c", "d"]);
  });
  it("ignores an index that does not exist", () => {
    expect(reorder(["a"], 4, 0)).toEqual(["a"]);
    expect(reorder(["a"], -1, 0)).toEqual(["a"]);
  });
});

describe("applySort", () => {
  const lists = { todo: ["a", "b"], done: ["c"], other: ["x"] };
  it("moves inside one list", () => {
    const event = { id: "a", from: { list: "todo", index: 0 }, to: { list: "todo", index: 1 } };
    expect(applySort(lists, event).todo).toEqual(["b", "a"]);
  });
  it("moves between lists and leaves the rest alone", () => {
    const event = { id: "a", from: { list: "todo", index: 0 }, to: { list: "done", index: 1 } };
    const next = applySort(lists, event);
    expect(next).toEqual({ todo: ["b"], done: ["c", "a"], other: ["x"] });
    expect(next.other).toBe(lists.other);
    expect(lists.todo).toEqual(["a", "b"]);
  });
  it("returns the input for unknown lists or indexes", () => {
    const at = (list: string, index: number) => ({ list, index });
    expect(applySort(lists, { id: "a", from: at("nope", 0), to: at("done", 0) })).toBe(lists);
    expect(applySort(lists, { id: "a", from: at("todo", 9), to: at("done", 0) })).toBe(lists);
  });
});
