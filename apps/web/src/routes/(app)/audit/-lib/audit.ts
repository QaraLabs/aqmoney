import { payeeOf } from "@aqmoney/core/lib/breakdown.ts";
import { categoryOf, flowOf } from "@aqmoney/core/lib/ledger.ts";
import { medianMoney, negate, ratio, transactionLegs } from "@aqmoney/core/lib/money.ts";
import type { Money } from "@aqmoney/core/lib/money.ts";
import { shiftDate } from "@aqmoney/core/lib/rates.ts";
import { fold } from "@aqmoney/core/lib/transaction-query.ts";
import type { Lookups } from "@aqmoney/core/lib/transaction-query.ts";
import type { Merchant } from "@aqmoney/core/shared/api/zenmoney/merchants.ts";
import type { Transaction } from "@aqmoney/core/shared/api/zenmoney/transactions.ts";

type Kind = "duplicate" | "transfer" | "refund" | "large" | "payee";
export interface Finding {
  id: string;
  kind: Kind;
  rows: Array<Transaction>;
  merchants?: Array<Merchant>;
  median?: Money;
}

function add<T>(map: Map<string, Array<T>>, key: string, value: T) {
  const list = map.get(key) ?? [];
  list.push(value);
  map.set(key, list);
}

// Only suggest names that differ by punctuation, spacing or a legal form. Keep digits (shop numbers).
function similarPayees(ledger: Lookups) {
  const groups = new Map<string, Array<Merchant>>();
  for (const merchant of ledger.merchantsById.values()) {
    const key = fold(merchant.title.normalize("NFKC"))
      .replace(/^(?:тоо|ооо|ип|жшс|llc)\s+/u, "")
      .replaceAll(/[^\p{L}\p{N}]/gu, "");
    if (key.length >= 3) {
      add(groups, key, merchant);
    }
  }
  return Array.from(groups.values()).filter((group) => group.length > 1);
}

const refundNote =
  /жду возврат|ожидаю возврат|ожидается возврат|возврат ожидается|refund pending|awaiting (?:a )?refund|қайт[ау]руды күтемін|қайтарым күтемін/iu;
const transferNote = /перевод|аударым|transfer|card2card|p2p/iu;

export function audit(
  transactions: ReadonlyArray<Transaction>,
  ledger: Lookups,
  today: string,
  expected: ReadonlyArray<string>,
) {
  const findings: Array<Finding> = [];
  const duplicates = new Map<string, Array<Transaction>>();
  const payments = new Map<string, Array<Transaction>>();
  const receipts = new Map<string, Array<Transaction>>();
  const expenses = new Map<string, Array<Transaction>>();
  const refunds = new Map<string, Array<Transaction>>();
  const waiting: Array<Transaction> = [];
  const tracked = new Set(expected);
  const from = shiftDate(today, -364);
  const refundKey = (t: Transaction, amount: Money) => {
    const name = payeeOf(t, ledger.merchantsById);
    return JSON.stringify([
      name ? fold(name) : t.incomeAccount,
      categoryOf(t, ledger.tagsById)?.id,
      amount.instrument,
      amount.units,
    ]);
  };
  for (const t of transactions) {
    if (t.date > today) {
      continue;
    }
    const flow = flowOf(t, ledger.accountsById, ledger.tagsById);
    if (!flow) {
      continue;
    }
    if (flow.refund) {
      if (flow.side === "expense") {
        add(refunds, refundKey(t, negate(flow.amount)), t);
      }
      continue;
    }
    const { side, amount } = flow;
    if (side === "expense" && (tracked.has(t.id) || refundNote.test(t.comment ?? ""))) {
      waiting.push(t);
    }
    if (t.date < from || t.source === "split" || amount.units <= 0) {
      continue;
    }
    const name = payeeOf(t, ledger.merchantsById);
    const tag = categoryOf(t, ledger.tagsById)?.id;
    const key = [t.date, amount.instrument, amount.units];
    const account = side === "expense" ? t.outcomeAccount : t.incomeAccount;
    add(duplicates, JSON.stringify([...key, account, side, name ? fold(name) : tag]), t);
    if (!tag || transferNote.test([t.comment, name, t.originalPayee].join(" "))) {
      add(side === "expense" ? payments : receipts, JSON.stringify(key), t);
    }
    if (side === "expense" && tag) {
      add(expenses, JSON.stringify([tag, amount.instrument]), t);
    }
  }

  function report(kind: Kind, rows: Array<Transaction>, median?: Money) {
    findings.push({
      kind,
      rows,
      id: [kind, ...rows.map((t) => t.id).sort()].join(":"),
      ...(median && { median }),
    });
  }
  for (const rows of duplicates.values()) {
    if (rows.length < 2) {
      continue;
    }
    // Pieces of one QR receipt can share both date and price.
    if (rows[0]?.qrCode && rows.every((t) => t.qrCode === rows[0]?.qrCode)) {
      continue;
    }
    report("duplicate", rows);
  }
  for (const [key, out] of payments) {
    const incoming = receipts.get(key);
    const a = out[0],
      b = incoming?.[0];
    if (
      a &&
      b &&
      out.length === 1 &&
      incoming?.length === 1 &&
      a.outcomeAccount !== b.incomeAccount
    ) {
      report("transfer", [a, b]);
    }
  }
  for (const rows of expenses.values()) {
    if (rows.length < 6) {
      continue;
    }
    const amounts = rows.map((t) => transactionLegs(t).outcome);
    const first = amounts[0];
    if (!first) {
      continue;
    }
    const median = medianMoney(first.instrument, amounts);
    if (!median) {
      continue;
    }
    for (const t of rows) {
      if ((ratio(transactionLegs(t).outcome, median) ?? 0) >= 5) {
        report("large", [t], median);
      }
    }
  }
  // A matching credit is evidence to inspect, never permission to close a return automatically.
  for (const t of waiting) {
    const matches = refunds.get(refundKey(t, transactionLegs(t).outcome)) ?? [];
    const match = matches.find((r) => r.date >= t.date);
    report("refund", match ? [t, match] : [t]);
  }
  findings.sort((a, b) => (b.rows[0]?.date ?? "").localeCompare(a.rows[0]?.date ?? ""));
  for (const merchants of similarPayees(ledger)) {
    findings.push({
      kind: "payee",
      rows: [],
      merchants,
      id: ["payee", ...merchants.map((x) => x.id).sort()].join(":"),
    });
  }
  return findings;
}
