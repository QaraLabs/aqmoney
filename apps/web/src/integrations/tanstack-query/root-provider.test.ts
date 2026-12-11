import { onlineManager } from "@tanstack/react-query";
import { afterEach, expect, it } from "vite-plus/test";

import { getContext } from "./root-provider.tsx";

afterEach(() => onlineManager.setOnline(true));

it("runs a mutation while offline, so a save reaches the outbox", async () => {
  onlineManager.setOnline(false);
  const { queryClient } = getContext();
  const mutation = queryClient
    .getMutationCache()
    .build(queryClient, { mutationFn: async () => "ran" });
  await expect(mutation.execute(undefined)).resolves.toBe("ran");
});
