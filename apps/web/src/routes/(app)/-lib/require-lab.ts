import { redirect } from "@tanstack/react-router";
import { labs } from "@aqmoney/core/lib/device-preferences.ts";
import type { Lab } from "@aqmoney/core/lib/layout.ts";

export function requireLab(lab: Lab) {
  if (!labs.atom.get().includes(lab)) {
    redirect({ to: "/settings", search: { section: "labs" }, replace: true, throw: true });
  }
}
