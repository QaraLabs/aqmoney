import { describe, expect, it } from "vite-plus/test";

import {
  decideStep,
  detailChange,
  isMonthStep,
  readEntry,
  sameHref,
  STEP_WINDOW_MS,
  stepsOut,
} from "./navigation";
import type { EntryState } from "./navigation";

const DOC = "this-page";
const step = (
  href: string,
  target: string,
  {
    entry = {},
    action = "push",
    now = 10_000,
    overlay,
    filtering,
  }: {
    entry?: EntryState;
    action?: "push" | "replace";
    now?: number;
    overlay?: "accounts" | "palette";
    filtering?: string;
  } = {},
) =>
  decideStep({
    current: { href, entry },
    target: { href: target, overlay, filtering },
    action,
    now,
    doc: DOC,
  });

describe("hrefs", () => {
  it("are the same whatever the order of their search params", () => {
    expect(sameHref("/transactions?month=2026-12&q=a", "/transactions?q=a&month=2026-12")).toBe(
      true,
    );
    expect(sameHref("/transactions/", "/transactions")).toBe(true);
    expect(sameHref("/transactions?q=a", "/transactions")).toBe(false);
    expect(sameHref("/overview", "/net-worth")).toBe(false);
  });

  it("tell a detail opening, switching and closing apart from other changes", () => {
    expect(detailChange("/transactions?month=2026-12", "/transactions?month=2026-12&open=a")).toBe(
      "open",
    );
    expect(detailChange("/transactions?open=a", "/transactions?open=b")).toBe("switch");
    expect(detailChange("/transactions?open=a", "/transactions?open=new&copy=a")).toBe("switch");
    expect(detailChange("/transactions?open=new&copy=a", "/transactions")).toBe("close");
    expect(detailChange("/overview?day=2026-12-01", "/overview")).toBe("close");
    expect(detailChange("/transactions?open=a", "/transactions?open=b&q=x")).toBeNull();
    expect(detailChange("/transactions", "/transactions")).toBeNull();
  });

  it("tell a detail apart from another that stays as it was", () => {
    const day = "/schedule?day=2026-12-16";
    expect(detailChange(day, `${day}&plan=a`)).toBe("open");
    expect(detailChange(`${day}&plan=a`, `${day}&occurrence=c`)).toBe("switch");
    expect(detailChange(`${day}&occurrence=c`, `${day}&record=b`)).toBe("switch");
    expect(detailChange(`${day}&record=b`, day)).toBe("close");
    expect(detailChange(day, "/schedule")).toBe("close");
  });

  it("know a month step, with the day it clears", () => {
    expect(isMonthStep("/overview?month=2026-11&day=2026-11-03", "/overview?month=2026-10")).toBe(
      true,
    );
    expect(isMonthStep("/overview", "/overview?month=2026-11")).toBe(true);
    expect(isMonthStep("/overview?month=2026-11", "/overview?month=2026-11&account=a")).toBe(false);
  });
});

describe("history steps", () => {
  it("push a move to another screen and record where it came from", () => {
    expect(step("/overview", "/net-worth")).toEqual({
      kind: "push",
      entry: { from: "/overview", doc: DOC, stepAt: undefined },
    });
  });

  it("push a move back to the previous screen: Back returns to where the reader just was", () => {
    expect(step("/net-worth", "/overview", { entry: { from: "/overview", doc: DOC } }).kind).toBe(
      "push",
    );
  });

  it("push a detail opening and replace a switch to another, whatever the caller asked", () => {
    expect(step("/net-worth", "/net-worth?bucket=interest", { action: "replace" }).kind).toBe(
      "push",
    );
    expect(
      step("/transactions?open=a", "/transactions?open=b", {
        entry: { from: "/transactions", doc: DOC },
      }),
    ).toEqual({
      kind: "replace",
      entry: { from: "/transactions", doc: DOC },
    });
  });

  it("step back when closing a detail opened from this screen", () => {
    const entry = { from: "/transactions?month=2026-12", doc: DOC };
    expect(
      step("/transactions?open=a&month=2026-12", "/transactions?month=2026-12", { entry }),
    ).toEqual({ kind: "back" });
  });

  it("replace when closing a detail that was opened cold or from another screen", () => {
    expect(step("/transactions?open=a", "/transactions").kind).toBe("replace");
    expect(
      step("/transactions?open=a", "/transactions", { entry: { from: "/net-worth", doc: DOC } }),
    ).toEqual({
      kind: "replace",
      entry: { from: "/net-worth", doc: DOC },
    });
  });

  it("never step back into a page from before a reload", () => {
    const entry = { from: "/transactions", doc: "an-earlier-page" };
    expect(step("/transactions?open=a", "/transactions", { entry }).kind).toBe("replace");
  });

  it("make rapid month steps one entry and a step after a pause its own", () => {
    const first = step("/overview", "/overview?month=2026-11");
    expect(first).toEqual({ kind: "push", entry: { from: "/overview", doc: DOC, stepAt: 10_000 } });
    const entry = { from: "/overview", doc: DOC, stepAt: 10_000 };
    expect(
      step("/overview?month=2026-11", "/overview?month=2026-10", { entry, now: 10_300 }),
    ).toEqual({
      kind: "replace",
      entry: { from: "/overview", doc: DOC, stepAt: 10_300 },
    });
    expect(
      step("/overview?month=2026-11", "/overview?month=2026-10", {
        entry,
        now: 10_000 + STEP_WINDOW_MS,
      }).kind,
    ).toBe("push");
  });

  it("step back when the month returns to the one before", () => {
    const entry = { from: "/overview", doc: DOC, stepAt: 10_000 };
    expect(step("/overview?month=2026-11", "/overview", { entry, now: 99_000 })).toEqual({
      kind: "back",
    });
  });

  it("keep a replaced view on the same entry, with where it came from", () => {
    const entry = { from: "/overview", doc: DOC };
    expect(step("/analytics", "/analytics?kind=income", { entry, action: "replace" })).toEqual({
      kind: "replace",
      entry: { from: "/overview", doc: DOC, stepAt: undefined },
    });
  });

  it("make the filters of one opening of the menu one entry", () => {
    const first = step("/overview", '/overview?accounts=["a"]', { filtering: "1" });
    expect(first).toMatchObject({ kind: "push", entry: { from: "/overview", filtering: "1" } });
    const entry = { from: "/overview", doc: DOC, filtering: "1" };
    const more = { from: '/overview?accounts=["a"]', to: '/overview?accounts=["a","b"]' };
    expect(step(more.from, more.to, { entry, filtering: "1" })).toEqual({ kind: "replace", entry });
    // another opening, or a chip, is an entry of its own
    expect(step(more.from, more.to, { entry, filtering: "2" }).kind).toBe("push");
    expect(step(more.from, more.to, { entry }).kind).toBe("push");
  });

  it("step back when the menu takes off the only filter it set", () => {
    const entry = { from: "/overview", doc: DOC, filtering: "1" };
    expect(step('/overview?accounts=["a"]', "/overview", { entry, filtering: "1" }).kind).toBe(
      "back",
    );
  });

  it("give an overlay an entry of its own, closed by stepping back", () => {
    const opened = step("/overview", "/overview", { overlay: "palette" });
    expect(opened).toEqual({
      kind: "push",
      entry: { from: "/overview", doc: DOC, overlay: "palette" },
    });
    const entry = { from: "/overview", doc: DOC, overlay: "palette" as const };
    expect(step("/overview", "/overview", { entry })).toEqual({ kind: "back" });
  });

  it("replace an overlay with the place picked in it, so Back does not reopen it", () => {
    const entry = { from: "/overview", doc: DOC, overlay: "palette" as const };
    expect(step("/overview", "/net-worth", { entry })).toEqual({
      kind: "replace",
      entry: { from: "/overview", doc: DOC, stepAt: undefined },
    });
    expect(step("/overview", "/overview", { entry, overlay: "accounts" })).toEqual({
      kind: "replace",
      entry: { from: "/overview", doc: DOC, overlay: "accounts" },
    });
  });
});

describe("a screen's back arrow", () => {
  it("steps back only to another screen of this page load", () => {
    const from = (href: string, doc = DOC) => ({ from: href, doc });
    expect(stepsOut({ href: "/net-worth", entry: from("/overview") }, DOC)).toBe(true);
    // another period of the same screen is not a way out of it
    expect(stepsOut({ href: "/schedule?view=list", entry: from("/schedule") }, DOC)).toBe(false);
    expect(stepsOut({ href: "/net-worth", entry: from("/overview", "earlier") }, DOC)).toBe(false);
    expect(stepsOut({ href: "/net-worth", entry: {} }, DOC)).toBe(false);
  });
});

describe("entry state", () => {
  it("reads only what it recognises", () => {
    expect(readEntry({ qm: { overlay: "palette", from: "/overview" } })).toEqual({
      overlay: "palette",
      from: "/overview",
    });
    expect(readEntry({ qm: { overlay: "nope", stepAt: "x" } })).toEqual({});
    expect(readEntry(null)).toEqual({});
    expect(readEntry({ __TSR_index: 3 })).toEqual({});
  });
});
