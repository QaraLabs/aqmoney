/** One field, quoted when it holds a comma, a quote or a line break (RFC 4180). */
const field = (value: string): string =>
  /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;

/** Rows as a CSV file: CRLF as RFC 4180 asks, and a byte order mark so Excel reads it as UTF-8. */
export const csvText = (rows: ReadonlyArray<ReadonlyArray<string>>): string =>
  `﻿${rows.map((row) => row.map(field).join(",")).join("\r\n")}\r\n`;
