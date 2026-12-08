import { describe, expect, it } from "vitest";
import { moveLayer } from "./layer-order";

const items = [{ id: "a" }, { id: "b" }, { id: "c" }];
const ids = (list: { id: string }[]) => list.map((item) => item.id);

describe("moveLayer", () => {
  it("moves an item to the target index", () => {
    expect(ids(moveLayer(items, "a", 2))).toEqual(["b", "c", "a"]);
    expect(ids(moveLayer(items, "c", 0))).toEqual(["c", "a", "b"]);
  });

  it("clamps an out-of-range target", () => {
    expect(ids(moveLayer(items, "a", 99))).toEqual(["b", "c", "a"]);
    expect(ids(moveLayer(items, "c", -5))).toEqual(["c", "a", "b"]);
  });

  it("returns the same array for an unknown id", () => {
    expect(moveLayer(items, "zzz", 1)).toBe(items);
  });

  it("returns the same array for a no-op move", () => {
    expect(moveLayer(items, "b", 1)).toBe(items);
    expect(moveLayer(items, "c", 99)).toBe(items);
  });

  it("does not mutate the input", () => {
    moveLayer(items, "a", 2);
    expect(ids(items)).toEqual(["a", "b", "c"]);
  });
});
