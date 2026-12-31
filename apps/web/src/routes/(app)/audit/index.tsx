import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/mini";
import { documentTitle } from "#/lib/document-title.ts";
import { optionalParam } from "@aqmoney/core/lib/search-param.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { requireLab } from "../-lib/require-lab.ts";
import { AuditPage } from "./-components/audit-page.tsx";

export const Route = createFileRoute("/(app)/audit/")({
  validateSearch: z.object({ dismissed: optionalParam(z.boolean()) }),
  beforeLoad: () => requireLab("audit"),
  head: () => ({ meta: [{ title: documentTitle(m.nav_audit()) }] }),
  component: AuditPage,
});
