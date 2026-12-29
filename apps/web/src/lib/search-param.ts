import { z } from "zod/mini";

/**
 * A value from outside that may be missing, such as a search param: one that cannot be read counts as
 * missing, so an old or mistyped link still opens its page.
 */
export const optionalParam = <T extends z.core.SomeType>(schema: T) =>
  z.catch(z.optional(schema), undefined);
