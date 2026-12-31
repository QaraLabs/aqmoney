/** How many of the last calls with one first argument are remembered. */
const REMEMBERED = 12;

interface Call<Args, Result> {
  readonly args: Args;
  readonly result: Result;
}

/**
 * `fn`, computed once for the same arguments whoever asks: every component of every screen gets the same result, as
 * the same object, where a `useMemo` would work it out again in each. For what is read off the whole ledger.
 *
 * Arguments are compared by identity, so pass rows and tables as they come from the hooks. Results belong to the first
 * argument and go with it: make it the data itself, so that nothing of it outlives signing out.
 */
export function shared<Args extends readonly [object, ...ReadonlyArray<unknown>], Result>(
  fn: (...args: Args) => Result,
): (...args: Args) => Result {
  const calls = new WeakMap<object, Array<Call<Args, Result>>>();
  return (...args) => {
    const past = calls.get(args[0]) ?? [];
    const known = past.find(
      (call) =>
        call.args.length === args.length && call.args.every((arg, i) => Object.is(arg, args[i])),
    );
    if (known) {
      return known.result;
    }
    const result = fn(...args);
    calls.set(args[0], [{ args, result }, ...past.slice(0, REMEMBERED - 1)]);
    return result;
  };
}
