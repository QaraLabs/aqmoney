/**
 * A form field's first error, once the reader has left the field or tried to submit, so nothing turns red while
 * they are still typing for the first time.
 */
export function shownError(
  meta: { readonly errors: ReadonlyArray<unknown>; readonly isBlurred: boolean },
  submissionAttempts: number,
): string | undefined {
  if (!meta.isBlurred && submissionAttempts === 0) {
    return undefined;
  }
  const [first] = meta.errors;
  return typeof first === "string" ? first : undefined;
}
