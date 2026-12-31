import { describe, expect, it, vi } from "vite-plus/test";

import { shared } from "./shared.ts";

describe("shared", () => {
  it("computes once for the same arguments and gives everyone the same object", () => {
    const fn = vi.fn((rows: ReadonlyArray<number>, from: number) => rows.filter((n) => n >= from));
    const above = shared(fn);
    const rows = [1, 2, 3];

    const two = above(rows, 2);
    expect(two).toEqual([2, 3]);
    expect(above(rows, 3)).toEqual([3]);
    expect(above(rows, 2)).toBe(two);
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("computes again for other data, however alike", () => {
    const copy = shared((rows: ReadonlyArray<number>) => [...rows]);
    expect(copy([1])).not.toBe(copy([1]));
  });

  it("forgets the oldest calls of one argument", () => {
    const fn = vi.fn((_rows: ReadonlyArray<number>, n: number) => n);
    const call = shared(fn);
    const rows = [1];
    for (let n = 0; n < 40; n++) {
      call(rows, n);
    }
    call(rows, 39);
    expect(fn).toHaveBeenCalledTimes(40);
    call(rows, 0);
    expect(fn).toHaveBeenCalledTimes(41);
  });
});
