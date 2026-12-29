import { createFileRoute } from "@tanstack/react-router";

import { SettingsLayout } from "./-components/settings-layout.tsx";

export const Route = createFileRoute("/(app)/settings")({ component: SettingsLayout });
