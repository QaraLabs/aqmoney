import { QueryClient } from "@tanstack/react-query";

export function getContext() {
  // A save must reach the replica while offline, where it waits in the outbox. By default TanStack
  // Query holds a mutation until the browser is online again, and a reload then loses it.
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { networkMode: "always" } },
  });

  return {
    queryClient,
  };
}
