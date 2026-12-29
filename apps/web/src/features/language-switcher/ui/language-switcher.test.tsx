// @vitest-environment happy-dom
import { useSelector } from "@tanstack/react-store";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vite-plus/test";

import { Spinner } from "#/components/ui/spinner.tsx";
import { Toaster } from "#/components/ui/toast.tsx";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";

import { LanguageSwitcher } from "./language-switcher.tsx";

// Tells React this environment flushes updates through act().
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

afterEach(() => {
  document.body.replaceChildren();
  document.cookie = "PARAGLIDE_LOCALE=; max-age=0; path=/";
});

function LocalizedView() {
  const locale = useSelector(localeAtom);
  return (
    <>
      <LanguageSwitcher />
      <Spinner key={locale} />
    </>
  );
}

const notifications = () =>
  document.querySelector("[data-slot=toast-viewport]")?.getAttribute("aria-label");

test("switching languages updates interface text and accessible names without reloading", async () => {
  const reload = vi.spyOn(window.location, "reload").mockImplementation(() => {});
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);

  await act(async () => {
    root.render(
      <Toaster>
        <LocalizedView />
      </Toaster>,
    );
  });
  const title = () => container.querySelector("[data-slot=field-label]")?.textContent;
  const loading = () => container.querySelector('[role="status"]')?.getAttribute("aria-label");
  expect(title()).toBe("Language");
  expect(loading()).toBe("Loading");
  expect(notifications()).toBe("Notifications");

  const russian = [...container.querySelectorAll("button")].find(
    (button) => button.textContent === "Русский",
  );
  if (!russian) {
    throw new Error("The switcher offers no Russian option");
  }
  await act(async () => {
    russian.click();
  });

  expect(title()).toBe("Язык");
  expect(loading()).toBe("Загрузка");
  expect(notifications()).toBe("Уведомления");
  expect(russian.getAttribute("aria-pressed")).toBe("true");
  expect(document.cookie).toContain("PARAGLIDE_LOCALE=ru");

  const english = [...container.querySelectorAll("button")].find(
    (button) => button.textContent === "English",
  );
  if (!english) {
    throw new Error("The switcher offers no English option");
  }
  await act(async () => {
    english.click();
  });

  expect(title()).toBe("Language");
  expect(loading()).toBe("Loading");
  expect(notifications()).toBe("Notifications");
  expect(english.getAttribute("aria-pressed")).toBe("true");
  expect(document.cookie).toContain("PARAGLIDE_LOCALE=en");
  expect(reload).not.toHaveBeenCalled();

  await act(async () => {
    root.unmount();
  });
});
