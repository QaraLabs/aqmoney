// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vite-plus/test";

import { getLocale, setLocale } from "@aqmoney/core/shared/i18n/runtime.js";

import { RestoreBackup } from "./restore-backup.tsx";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

it("opens the file picker from localized UI and restores a chosen backup on confirmation", async () => {
  const previousLocale = getLocale();
  await setLocale("ru", { reload: false });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const client = new QueryClient();
  const restore = vi.fn().mockResolvedValue(undefined);
  try {
    await act(async () => {
      root.render(
        <QueryClientProvider client={client}>
          <RestoreBackup restore={restore} />
        </QueryClientProvider>,
      );
    });
    const input = container.querySelector<HTMLInputElement>('input[type="file"]');
    const [choose, confirm] = container.querySelectorAll("button");
    if (!input || !choose || !confirm) {
      throw new Error("Missing restore controls");
    }
    expect(input.hidden).toBe(true);
    expect(choose.textContent).toBe("Выбрать файл");
    expect(container.textContent).toContain("Файл не выбран");
    expect(confirm.disabled).toBe(true);
    const openPicker = vi.spyOn(input, "click");
    choose.click();
    expect(openPicker).toHaveBeenCalledOnce();

    const backup = { format: "aqmoney-backup", version: 1, entities: { account: [] } };
    const file = new File([JSON.stringify(backup)], "копия.json", { type: "application/json" });
    const files = new DataTransfer();
    files.items.add(file);
    await act(async () => {
      input.files = files.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(container.textContent).toContain("копия.json");
    expect(confirm.disabled).toBe(false);
    expect(restore).not.toHaveBeenCalled();

    await act(async () => confirm.click());
    expect(restore).toHaveBeenCalledWith(backup, expect.anything());
  } finally {
    await act(async () => root.unmount());
    client.clear();
    container.remove();
    await setLocale(previousLocale, { reload: false });
  }
});
