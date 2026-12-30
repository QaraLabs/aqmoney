import { parseAmount } from "#/lib/money.ts";
import type { Units } from "#/lib/money.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

// A fiscal receipt's QR code, as ZenMoney keeps it in `transaction.qrCode`. Russian receipts
// encode a query string (`t=20240101T1200&s=1234.00&fn=…&i=…&fp=…&n=1`); Kazakh ones a link to
// the fiscal data operator's page (`https://consumer.wofd.kz/?i=…&f=…&s=4240.00&t=20261103T200341`).
// Both carry the total in `s`, the time in `t` and the cash register's number (`f`, in Russia its
// fiscal drive's, `fn`), which is all a browser can read: the line items and the seller's name live behind the operators' and ZenMoney's APIs, which do not allow browser requests.

export interface Receipt {
  /** The QR text, kept verbatim. */
  readonly code: string;
  /** The receipt's total, in the currency of the country that issued it. */
  readonly total: Units | null;
  /** 'YYYY-MM-DD'. */
  readonly date: string | null;
  /** 'HH:MM'. */
  readonly time: string | null;
  /** The cash register that printed it: the same one is the same shop. */
  readonly register: string | null;
  /** The operator's page for this receipt, when the QR is a link. */
  readonly url: string | null;
}

// Operators whose receipt pages may be framed, with the hosts they redirect to. The others refuse it
// (ofd1.kz, ofd.beeline.kz) or are unknown. The Content-Security-Policy's `frame-src`
// (public/_headers, src/server.ts) lists the same hosts.
export const FRAME_HOSTS = [
  "consumer.oofd.kz",
  "consumer.wofd.kz",
  "cabinet.wofd.kz",
  "consumer.kofd.kz",
  "cabinet.kofd.kz",
];

/**
 * The receipt's page to show in a frame, or null when it can only be a link. Always `https:`: some
 * QRs say `http:`, which a browser blocks inside the app.
 */
export function receiptFrameUrl({ url }: Receipt): string | null {
  if (url === null) {
    return null;
  }
  const page = new URL(url);
  page.protocol = "https:";
  return FRAME_HOSTS.includes(page.host) ? page.href : null;
}

const TIME = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})/;

/** What a scanned QR says about the receipt, or null when it is not a fiscal receipt's QR. */
export function parseReceipt(code: string): Receipt | null {
  const text = code.trim();
  let url: string | null = null;
  let params: URLSearchParams;
  if (/^https?:\/\//i.test(text)) {
    try {
      const parsed = new URL(text);
      url = parsed.href;
      params = parsed.searchParams;
    } catch {
      return null;
    }
  } else {
    params = new URLSearchParams(text);
  }

  const s = params.get("s");
  const t = params.get("t");
  // a receipt QR always names its total and its time; anything else is some other QR
  if (s === null || t === null) {
    return null;
  }
  const time = TIME.exec(t);
  const total = parseAmount(s);
  return {
    code: text,
    total: total !== null && total > 0 ? total : null,
    date: time ? `${time[1]}-${time[2]}-${time[3]}` : null,
    time: time ? `${time[4]}:${time[5]}` : null,
    register: params.get("f") || params.get("fn") || null,
    url,
  };
}

/**
 * The latest transaction, with a payee, whose receipt came from the same cash register: its payee is
 * this receipt's too, under the name the reader gave it.
 */
export function sameRegister(
  { register }: Receipt,
  history: ReadonlyArray<Transaction>,
): Transaction | null {
  if (register === null) {
    return null;
  }
  let latest: Transaction | null = null;
  for (const t of history) {
    if (t.deleted || !t.qrCode || !(t.merchant || t.payee)) {
      continue;
    }
    if (
      latest &&
      (t.date < latest.date || (t.date === latest.date && t.created <= latest.created))
    ) {
      continue;
    }
    if (parseReceipt(t.qrCode)?.register === register) {
      latest = t;
    }
  }
  return latest;
}

const magnitude = (t: Transaction) => Math.max(t.outcome, t.income);

/**
 * Every live transaction that shares the same fiscal receipt QR code, largest amount first (then
 * earliest created, then id) so a split receipt's parts appear in one stable order.
 */
export function sameReceipt(code: string, history: ReadonlyArray<Transaction>): Array<Transaction> {
  const needle = code.trim();
  if (needle === "") {
    return [];
  }
  return history
    .filter((t) => !t.deleted && t.qrCode?.trim() === needle)
    .sort(
      (a, b) => magnitude(b) - magnitude(a) || a.created - b.created || a.id.localeCompare(b.id),
    );
}
