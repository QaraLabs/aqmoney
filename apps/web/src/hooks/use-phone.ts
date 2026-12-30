import { useMediaQuery } from "#/hooks/use-media-query.ts";

/** Whether the phone layout is on (below `sm`): the bar at the bottom and one column edge to edge. */
export const usePhone = (): boolean => useMediaQuery("(max-width: 639px)");
