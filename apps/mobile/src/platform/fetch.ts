type Fetch = typeof globalThis.fetch;

/**
 * Expo's `fetch` made to fail as a browser's does, which packages/core tells the reasons apart by: a TypeError when
 * the server cannot be reached, the signal's own reason when that ended the request. No cookie is kept or sent.
 */
export const browserFetch =
  (native: Fetch): Fetch =>
  async (input, init) => {
    try {
      return await native(input, { credentials: "omit", ...init });
    } catch (error) {
      if (init?.signal?.aborted) {
        throw init.signal.reason;
      }
      throw new TypeError("Network request failed", { cause: error });
    }
  };
