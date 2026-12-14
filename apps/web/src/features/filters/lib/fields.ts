import {
  ArrowUUpLeftIcon,
  ArrowsLeftRightIcon,
  QuestionIcon,
  TagIcon,
  ReceiptIcon,
  ScalesIcon,
  SquaresFourIcon,
  StorefrontIcon,
  WalletIcon,
  type Icon,
} from "@phosphor-icons/react";

import { m } from "#/shared/i18n/messages.js";

import type { ExcludableField, FilterField, FlagField } from "./use-filters.ts";

// What each filter is called and marked with in the menu, and on its chip.

export const fieldInfo: Record<FilterField, { label: () => string; icon: Icon }> = {
  accounts: { label: m.search_key_account, icon: WalletIcon },
  categories: { label: m.search_key_category, icon: SquaresFourIcon },
  payees: { label: m.search_key_payee, icon: StorefrontIcon },
  types: { label: m.search_key_type, icon: ArrowsLeftRightIcon },
  inBalance: { label: m.tx_filter_menu_in_balance, icon: ScalesIcon },
  uncategorised: { label: m.tx_filter_menu_uncategorised, icon: QuestionIcon },
  refunds: { label: m.tx_filter_menu_refunds, icon: ArrowUUpLeftIcon },
  optional: { label: m.analytics_optional_only, icon: TagIcon },
  receipts: { label: m.tx_filter_menu_receipts, icon: ReceiptIcon },
};

/** A switch on its chip, where no field's name leads it: "Refunds only". */
export const flagLabels: Record<FlagField, () => string> = {
  inBalance: m.tx_filter_in_balance,
  uncategorised: m.tx_filter_uncategorised,
  refunds: m.tx_filter_refunds,
  optional: m.analytics_optional_only,
  receipts: m.tx_filter_receipts,
};

/** The field's name on the chip of a value left out: "Except account". */
export const exceptLabels: Record<ExcludableField, () => string> = {
  accounts: m.filter_except_account,
  categories: m.filter_except_category,
};
