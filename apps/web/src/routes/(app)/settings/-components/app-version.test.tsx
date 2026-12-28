// @vitest-environment happy-dom
import { createRootRoute, createRouter, HeadContent, RouterProvider } from "@tanstack/react-router";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vite-plus/test";

import { RailMark } from "#/components/blocks/app-rail/index.ts";
import { qaraAqsha } from "#/lib/device-preferences.ts";
import { documentTitle } from "#/lib/document-title.ts";

import { AppVersion } from "./app-version.tsx";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

afterEach(() => {
  vi.useRealTimers();
  qaraAqsha.set(false);
  localStorage.clear();
  document.body.replaceChildren();
});

test("seven quick taps on the version switch the displayed name and tab title both ways", async () => {
  vi.useFakeTimers({ toFake: ["performance"] });
  const routeTree = createRootRoute({
    head: () => ({ meta: [{ title: documentTitle("Settings") }] }),
    component: () => (
      <>
        <HeadContent />
        <RailMark labelled />
        <AppVersion />
      </>
    ),
  });
  const router = createRouter({ routeTree });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(<RouterProvider router={router} />);
  });
  const version = document.querySelector("button");
  if (!version) throw new Error("Missing version");
  const tap = (count: number) =>
    act(async () => {
      for (let i = 0; i < count; i++) version.click();
    });

  await tap(6);
  vi.advanceTimersByTime(1000);
  await tap(6);
  expect(document.title).toBe("Settings · AqMoney");
  expect(version.textContent).not.toContain("QaraAqsha");
  await tap(1);
  expect(document.title).toBe("Settings · QaraAqsha");
  expect(container.querySelector("a")?.textContent).toBe("QaraAqsha");
  expect(container.querySelector("a")?.getAttribute("aria-label")).toContain("QaraAqsha");
  expect(version.textContent).toContain("QaraAqsha");
  expect(qaraAqsha.stored()).toBe(true);

  await tap(7);
  expect(document.title).toBe("Settings · AqMoney");
  expect(container.querySelector("a")?.textContent).toBe("AqMoney");
  expect(qaraAqsha.stored()).toBe(false);
  await act(async () => root.unmount());
});
