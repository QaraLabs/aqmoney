import { useSelector } from "@tanstack/react-store";
import { useCallback, useMemo, useState } from "react";

import type { Ledger } from "#/hooks/use-ledger.ts";
import { useMerchantUsage } from "#/hooks/use-merchant-usage.ts";
import { localeAtom } from "#/lib/locale.ts";
import { foldPayee, payeeMatch, websiteDomain } from "#/lib/merchant-usage.ts";
import type { Money } from "#/lib/money.ts";
import { isoDate } from "#/lib/month.ts";
import { useReceiptDetails, useTransactions } from "#/shared/api/zenmoney/transactions.ts";

import { isDebtKind, payeeValue } from "./draft.ts";
import type { EditorValues } from "./draft.ts";
import { frequentAccounts, payeeScores, suggestCategories, suggestPayees } from "./suggest.ts";
import type { SuggestedPayee } from "./suggest.ts";

/** As many category suggestions as the pills can ever show. */
const SUGGESTIONS = 8;
/** As many one-tap payee suggestions as the editor shows under the payee field. */
const PAYEE_SUGGESTIONS = 3;
/** History older than a year no longer says what the reader buys: its votes have faded to nothing. */
const suggestionsSince = (now: Date) =>
  new Date(now.getFullYear() - 1, now.getMonth(), now.getDate());

interface Option {
  value: string;
  label: string;
}

/** An option's label; a payee typed by hand (`payee:<text>`) is its own text. */
export const labelOf = (options: ReadonlyArray<Option>, value: string) =>
  options.find((option) => option.value === value)?.label ??
  (value.startsWith("payee:") ? value.slice("payee:".length) : "");

/**
 * What the editor offers from this reader's own history for what is typed so far: the likely categories, the usual
 * accounts, and the payee list with its one-tap suggestion.
 */
export function useSuggestions({
  ledger,
  values,
  side,
  amount,
  receiptCode,
  now,
}: {
  ledger: Ledger;
  values: EditorValues;
  /** The kind, except that a refund is an expense: the side its categories are on. */
  side: EditorValues["kind"];
  /** The typed amount, when it is a positive one. */
  amount: Money | null;
  receiptCode: string | null;
  now: Date;
}) {
  const locale = useSelector(localeAtom);
  const kind = values.kind;
  const debt = isDebtKind(kind);
  // the amount is a new object each render; its parts are what the memos below depend on
  const units = amount?.units;
  const instrument = amount?.instrument;

  // the pills under the amount: this reader's usual categories, re-ranked by what has been typed
  const history = useTransactions({ from: isoDate(suggestionsSince(now)) }).data;
  // a shop's last receipt may be older than what the reader still buys
  const everything = useTransactions().data;
  const [payeeQuery, setPayeeQuery] = useState("");
  const query = payeeQuery.trim();
  const payeeLabel = values.payee.startsWith("merchant:")
    ? ledger.merchantsById.get(values.payee.slice("merchant:".length))?.title
    : values.payee.slice("payee:".length);
  const context = useMemo(
    () => ({
      kind: side === "income" || side === "expense" ? side : ("debt" as const),
      amount: units === undefined || instrument === undefined ? null : { units, instrument },
      account: values.account,
      today: now,
    }),
    [side, units, instrument, values.account, now],
  );
  const suggestionPayee = query && query !== payeeLabel ? payeeValue.text(query) : values.payee;
  const likely = useMemo(
    () =>
      history && (side === "expense" || side === "income")
        ? suggestCategories(history, ledger, { ...context, payee: suggestionPayee }, SUGGESTIONS)
        : [],
    [history, ledger, side, context, suggestionPayee],
  );
  const category = values.categories[0];
  // the accounts this payee or category usually goes through, for the account list to lead with
  const usual = useMemo(
    () =>
      history && (kind === "expense" || kind === "income")
        ? frequentAccounts(
            history,
            ledger,
            { kind, today: now },
            { payee: suggestionPayee, category },
          )
        : [],
    [history, ledger, kind, now, suggestionPayee, category],
  );
  const scores = useMemo(
    () => payeeScores(history ?? [], ledger, context, category),
    [history, ledger, context, category],
  );
  const payees = useMemo(() => {
    const list = ledger.merchants
      .map((merchant) => ({ value: payeeValue.merchant(merchant.id), label: merchant.title }))
      .sort((a, b) => a.label.localeCompare(b.label, locale));
    if (values.payee.startsWith("payee:")) {
      list.unshift({ value: values.payee, label: values.payee.slice("payee:".length) });
    }
    return list;
  }, [ledger, values.payee, locale]);

  // The payee list as the reader types. A payee is found by its name first, then by how the bank
  // words it on its transactions; a name that is neither is offered as a new one, last, so Enter
  // takes a match. With nothing typed the ones that fit the kind come first: people owed for a
  // debt, everyone else otherwise.
  const { usage } = useMerchantUsage(ledger);
  const usageOf = useCallback(
    (value: string) =>
      value.startsWith("merchant:") ? usage.get(value.slice("merchant:".length)) : undefined,
    [usage],
  );
  /** A payee only ever named on debts, or a name typed for one: drawn as a person. */
  const isPerson = useCallback(
    (value: string) => {
      const used = usageOf(value);
      return used ? used.person && !used.place : debt;
    },
    [usageOf, debt],
  );
  // the seller a receipt names, by its legal name; the items under the form come with it
  const seller = useReceiptDetails(receiptCode).data?.payee?.trim();
  /** One-tap suggested payees when the field is blank: a receipt's seller, else the likeliest from history. */
  const suggestedPayees = useMemo((): ReadonlyArray<SuggestedPayee> => {
    if (debt || values.payee || query) {
      return [];
    }
    if (receiptCode !== null) {
      if (!seller) {
        return [];
      }
      const known = payees.find((p) => foldPayee(p.label) === foldPayee(seller));
      return [known ?? { value: payeeValue.text(seller), label: seller }];
    }
    if (!history || (side !== "expense" && side !== "income")) {
      return [];
    }
    return suggestPayees(
      history,
      ledger,
      {
        kind: side,
        category,
        account: values.account,
        amount: context.amount,
        today: now,
      },
      PAYEE_SUGGESTIONS,
    );
  }, [
    debt,
    values.payee,
    query,
    receiptCode,
    seller,
    payees,
    history,
    side,
    ledger,
    category,
    values.account,
    context.amount,
    now,
  ]);
  const payeeItems = useMemo(() => {
    // The field displays the selected name until the reader types over it.
    const folded = foldPayee(query);
    const words = query === payeeLabel ? [] : folded.split(" ").filter(Boolean);
    const score = (value: string) => scores.get(value.slice("merchant:".length)) ?? 0;
    const byScore = (a: string, b: string) => score(b) - score(a);
    if (words.length === 0) {
      // Keep the current payee first, then the suggested ones, then the rest that fit this kind.
      const suggestedRank = new Map(suggestedPayees.map((p, index) => [p.value, index]));
      const rankOf = (value: string) => suggestedRank.get(value) ?? Number.POSITIVE_INFINITY;
      const fits = (value: string) =>
        !value.startsWith("merchant:") ||
        (debt ? usageOf(value)?.person === true : !isPerson(value));
      return payees
        .map((p) => p.value)
        .sort(
          (a, b) =>
            Number(b === values.payee) - Number(a === values.payee) ||
            rankOf(a) - rankOf(b) ||
            Number(fits(b)) - Number(fits(a)) ||
            byScore(a, b),
        );
    }
    const matches = payees
      .flatMap((p) => {
        const rank = payeeMatch(p.label, usageOf(p.value), words);
        if (rank === null) {
          return [];
        }
        return [{ value: p.value, rank, exact: foldPayee(p.label) === folded }];
      })
      .sort(
        (a, b) => Number(b.exact) - Number(a.exact) || a.rank - b.rank || byScore(a.value, b.value),
      );
    const matched = matches.map((match) => match.value);
    return matches[0]?.exact ? matched : [...matched, payeeValue.text(query)];
  }, [payees, query, payeeLabel, values.payee, usageOf, isPerson, debt, scores, suggestedPayees]);

  /** The website a payee option's logo comes from: the record's, or one a typed text names. */
  const payeeDomain = (value: string) =>
    value.startsWith("merchant:") ? usageOf(value)?.domain : websiteDomain(labelOf(payees, value));

  return {
    /** Every transaction; undefined while they load. */
    everything,
    isPerson,
    likely,
    payeeDomain,
    payeeItems,
    payees,
    setPayeeQuery,
    suggestedPayees,
    usual,
  };
}
