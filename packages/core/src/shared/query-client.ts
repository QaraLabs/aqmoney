import { QueryClient } from "@tanstack/react-query";

/** The query client of an app, which its session belongs to (sessionFor). */
export const createQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      mutations: {
        // A save must reach the replica while offline, where it waits in the outbox. By default TanStack Query holds a
        // mutation until the device is online again, and a reload then loses it.
        networkMode: "always",
        // What a mutation was given or came back with may be a key or a password: it leaves memory with its screen.
        gcTime: 1000,
      },
    },
  });
