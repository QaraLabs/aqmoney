import { useMediaQuery } from "#/hooks/use-media-query.ts";

/** Below `sm`. */
export const PHONE_QUERY = "(max-width: 639px)";

/** Whether the phone layout is on: the bar at the bottom and one column edge to edge. */
export const usePhone = (): boolean => useMediaQuery(PHONE_QUERY);
