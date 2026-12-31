import { createBrowserHistory, useRouter } from "@tanstack/react-router";
import { useCallback, useSyncExternalStore } from "react";
import { z } from "zod/mini";

import { optionalParam } from "@aqmoney/core/lib/search-param.ts";

// How the app moves through the browser's history (DESIGN.md, Navigation and history). The policy
// lives here, in the history the router writes through, so a link or a `navigate` call anywhere
// gets it without saying so:
//
// - Moving to another screen pushes an entry.
// - A detail the reader goes into (`open`, `plan`, `day`, `bucket`) pushes when it opens. Switching to
//   another one replaces it. Closing it steps back when the entry before is this screen without it,
//   so Forward opens it again and nothing repeats; otherwise closing replaces it.
// - Stepping the month pushes, but steps within `STEP_WINDOW_MS` of the last one replace it, so
//   paging through a year is one entry and a month picked after a pause is its own.
// - Filters set in one opening of a filter's menu are one entry: the first pushes and the rest
//   replace it, so Back undoes them together. A chip's remove button is an entry of its own.
// - A sheet, menu or palette that Back should close (an overlay) is an entry of its own with the
//   same URL. Closing it steps back; going anywhere from it replaces it, so Back never reopens it.
// - Adjusting the view (search text, chart, period, currency) replaces, as the call site asks.
//
// Every navigation to the entry the current one was pushed from, on the same screen, steps back
// to it instead of adding a copy: the entry before keeps its scroll position and Forward still works.

/**
 * Search params that open a detail on a screen, those of one place together: what one of them opens
 * takes the place of another (`copy` rides with `open`, a duplicate's source).
 */
const DETAILS = [["open", "copy"], ["plan", "record", "occurrence"], ["day", "to"], ["bucket"]];
/** A month change on Overview also clears the day picked in the old month. */
const MONTH_PARAMS = new Set(["month", "day", "to"]);
/** Month steps closer together than this make one entry. */
export const STEP_WINDOW_MS = 1500;

export const OVERLAYS = [
  "accounts",
  "palette",
  "new-transaction",
  "scan-receipt",
  "arrange",
  "arrange-menu",
  "new-account",
] as const;
export type Overlay = (typeof OVERLAYS)[number];

// This app's part of an entry's `history.state`, beside the router's own keys. The browser keeps it
// across reloads, so it is parsed like any other outside data.
const entrySchema = z.object({
  /** The overlay this entry shows. */
  overlay: optionalParam(z.enum(OVERLAYS)),
  /** The href of the entry this one was pushed from. */
  from: optionalParam(z.string()),
  /** The document that pushed it: an entry from before a reload belongs to a page now gone. */
  doc: optionalParam(z.string()),
  /** When the month last changed in this entry. */
  stepAt: optionalParam(z.number()),
  /** The opening of a filter's menu that made this entry. */
  filtering: optionalParam(z.string()),
});
export type EntryState = z.infer<typeof entrySchema>;

declare module "@tanstack/react-router" {
  interface HistoryState {
    /** This app's part of the state; a navigation asks for `filtering`, the rest is written here. */
    qm?: Pick<EntryState, "filtering">;
  }
}

export const readEntry = (state: unknown): EntryState => {
  const parsed = z.object({ qm: entrySchema }).safeParse(state);
  return parsed.success ? parsed.data.qm : {};
};

const path = (u: URL) => u.pathname.replace(/\/+$/, "");

const params = (u: URL) =>
  [...u.searchParams].sort(([k1, v1], [k2, v2]) =>
    k1 === k2 ? v1.localeCompare(v2) : k1.localeCompare(k2),
  );

/** Paths compare without a trailing slash; search params compare as a set, in any order. */
export function sameHref(a: string, b: string): boolean {
  const x = new URL(a, "http://x");
  const y = new URL(b, "http://x");
  return (
    path(x) === path(y) &&
    x.hash === y.hash &&
    JSON.stringify(params(x)) === JSON.stringify(params(y))
  );
}

const samePath = (a: string, b: string) =>
  new URL(a, "http://x").pathname.replace(/\/+$/, "") ===
  new URL(b, "http://x").pathname.replace(/\/+$/, "");

/** The keys whose values differ between two hrefs' search params. */
function changedParams(a: string, b: string): Array<{ key: string; from?: string; to?: string }> {
  const x = new URL(a, "http://x").searchParams;
  const y = new URL(b, "http://x").searchParams;
  const keys = new Set([...x.keys(), ...y.keys()]);
  return [...keys].flatMap((key) => {
    const change = { key, from: x.get(key) ?? undefined, to: y.get(key) ?? undefined };
    return change.from === change.to ? [] : change;
  });
}

/**
 * What a change between two hrefs on the same screen does to its detail: opens one, switches to
 * another, closes it, or `null` when anything besides the detail changes too.
 */
export function detailChange(from: string, to: string): "open" | "switch" | "close" | null {
  const changes = changedParams(from, to);
  // only the places that change: a plan opened over a picked day opens, the day stays as it was
  const places = DETAILS.filter((keys) => changes.some((c) => keys.includes(c.key))).flat();
  if (changes.length === 0 || changes.some((c) => !places.includes(c.key))) {
    return null;
  }
  const had = places.some((key) => new URL(from, "http://x").searchParams.has(key));
  const has = places.some((key) => new URL(to, "http://x").searchParams.has(key));
  if (!had) {
    return "open";
  }
  if (!has) {
    return "close";
  }
  return "switch";
}

/** A change of the month, alone or with the day it clears. */
export const isMonthStep = (from: string, to: string): boolean => {
  const changes = changedParams(from, to);
  return changes.some((c) => c.key === "month") && changes.every((c) => MONTH_PARAMS.has(c.key));
};

export type Step = { kind: "push" | "replace"; entry: EntryState } | { kind: "back" };

/**
 * Whether a navigation from the current entry to `target` pushes, replaces, or steps back to the
 * entry before, and what the new entry records. `action` is what the caller asked for.
 */
export function decideStep({
  current,
  target,
  action,
  now,
  doc,
}: {
  current: { href: string; entry: EntryState };
  target: { href: string; overlay?: Overlay; filtering?: string };
  action: "push" | "replace";
  now: number;
  doc: string;
}): Step {
  const { entry } = current;
  const kept = { from: entry.from, doc: entry.doc };

  // Opening an overlay: an entry of its own, or in place of the overlay already open.
  if (target.overlay) {
    return entry.overlay || action === "replace"
      ? { kind: "replace", entry: { ...kept, overlay: target.overlay } }
      : { kind: "push", entry: { from: current.href, doc, overlay: target.overlay } };
  }

  const screen = samePath(current.href, target.href);
  // Back to where this entry came from, on this screen: step back rather than add a copy. Only
  // within this document; stepping back into a page from before a reload would load it again.
  if (
    screen &&
    entry.from !== undefined &&
    entry.doc === doc &&
    sameHref(entry.from, target.href)
  ) {
    return { kind: "back" };
  }

  const { filtering } = target;
  if (filtering !== undefined && entry.filtering === filtering) {
    return { kind: "replace", entry: { ...kept, filtering } };
  }

  const month = screen && isMonthStep(current.href, target.href);
  const stepAt = month ? now : undefined;
  // Going anywhere from an overlay closes it in place, so Back never brings it back.
  if (entry.overlay) {
    return { kind: "replace", entry: { ...kept, stepAt } };
  }

  if (screen) {
    const detail = detailChange(current.href, target.href);
    if (detail === "open") {
      return { kind: "push", entry: { from: current.href, doc } };
    }
    if (detail === "switch" || detail === "close") {
      return { kind: "replace", entry: kept };
    }
    if (
      month &&
      action === "push" &&
      entry.stepAt !== undefined &&
      now - entry.stepAt >= 0 &&
      now - entry.stepAt < STEP_WINDOW_MS
    ) {
      return { kind: "replace", entry: { ...kept, stepAt } };
    }
  }

  return action === "replace"
    ? { kind: "replace", entry: { ...kept, stepAt } }
    : {
        kind: "push",
        entry: { from: current.href, doc, stepAt, ...(filtering !== undefined && { filtering }) },
      };
}

/** Identifies this page load, so entries pushed before a reload are told apart. */
const DOCUMENT = Math.random().toString(36).slice(2);

/** The first part of a path: Settings and its Categories are one place. */
const place = (href: string) => new URL(href, "http://x").pathname.split("/")[1];

/**
 * Whether the entry before is another place of the app, opened by this page load: where the back arrow
 * of a phone's screen (`PageBack`) steps, instead of adding an entry for its parent.
 */
export const stepsOut = ({ href, entry }: { href: string; entry: EntryState }, doc = DOCUMENT) =>
  entry.from !== undefined && entry.doc === doc && place(entry.from) !== place(href);

/**
 * The browser history the router writes through, with the policy above applied to every push and
 * replace. Browser only: on the server the router keeps its memory history.
 */
export function createAppHistory() {
  const history = createBrowserHistory();
  const push = history.push.bind(history);
  const replace = history.replace.bind(history);
  // The location a step back left from, until the browser lands. A detail can be closed twice in
  // one moment (deleting a row closes its editor, and so does the editor finding the row gone);
  // both closes see the same location, and a second step back would leave the screen.
  let leaving: typeof history.location | null = null;
  const route =
    (action: "push" | "replace") =>
    (path: string, state?: unknown, navigateOpts?: Parameters<typeof push>[2]) => {
      const step = decideStep({
        current: { href: history.location.href, entry: readEntry(history.location.state) },
        target: {
          href: path,
          overlay: readEntry(state).overlay,
          filtering: readEntry(state).filtering,
        },
        action,
        now: Date.now(),
        doc: DOCUMENT,
      });
      if (step.kind === "back") {
        if (leaving === history.location) {
          return;
        }
        leaving = history.location;
        return history.back(navigateOpts);
      }
      const next = { ...(typeof state === "object" ? state : null), qm: step.entry };
      (step.kind === "push" ? push : replace)(path, next, navigateOpts);
    };
  history.push = route("push");
  history.replace = route("replace");
  return history;
}

/**
 * An overlay's open state, kept in history: opening it adds an entry, so Back (the button, the
 * gesture, Alt+Left) closes it, and closing it with Esc or its × steps back. Accepts an updater,
 * like a state setter.
 */
export function useOverlay(
  name: Overlay,
): [boolean, (next: boolean | ((open: boolean) => boolean)) => void] {
  const router = useRouter();
  const { history } = router;
  // History owns overlays independently of the route's asynchronous render.
  const open = useSyncExternalStore(
    history.subscribe,
    () => readEntry(history.location.state).overlay === name,
    () => false,
  );
  const setOpen = useCallback(
    (next: boolean | ((open: boolean) => boolean)) => {
      const { history } = router;
      const isOpen = readEntry(history.location.state).overlay === name;
      const want = typeof next === "function" ? next(isOpen) : next;
      if (want === isOpen) {
        return;
      }
      if (want) {
        history.push(history.location.href, { qm: { overlay: name } });
        return;
      }
      // After the current event: a link inside the overlay that closes it on click also navigates,
      // which already replaced this entry, and then there is nothing to step back from.
      setTimeout(() => {
        if (readEntry(history.location.state).overlay === name) {
          history.push(history.location.href, {});
        }
      });
    },
    [router, name],
  );
  return [open, setOpen];
}
