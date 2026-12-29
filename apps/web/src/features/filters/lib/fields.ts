import type { FilterField, FlagField } from "@aqmoney/core/filters/filter-fields.ts";
import type { IconType } from "react-icons";
import {
  IoArrowUndo,
  IoGrid,
  IoHelpCircle,
  IoPricetag,
  IoReceipt,
  IoScale,
  IoStorefront,
  IoWallet,
} from "react-icons/io5";
import { SwapIcon } from "#/components/icons.tsx";

import { m } from "@aqmoney/core/shared/i18n/messages.js";

// What each filter is called and marked with in the filter bar and its menus.

export const fieldInfo: Record<FilterField, { label: () => string; icon: IconType }> = {
  accounts: { label: m.search_key_account, icon: IoWallet },
  categories: { label: m.search_key_category, icon: IoGrid },
  payees: { label: m.search_key_payee, icon: IoStorefront },
  types: { label: m.search_key_type, icon: SwapIcon },
  inBalance: { label: m.tx_filter_menu_in_balance, icon: IoScale },
  uncategorised: { label: m.tx_filter_menu_uncategorised, icon: IoHelpCircle },
  refunds: { label: m.tx_filter_menu_refunds, icon: IoArrowUndo },
  optional: { label: m.analytics_optional_only, icon: IoPricetag },
  receipts: { label: m.tx_filter_menu_receipts, icon: IoReceipt },
};

/** A switch that is on, as its pill says it: "Refunds only". */
export const flagLabels: Record<FlagField, () => string> = {
  inBalance: m.tx_filter_in_balance,
  uncategorised: m.tx_filter_uncategorised,
  refunds: m.tx_filter_refunds,
  optional: m.analytics_optional_only,
  receipts: m.tx_filter_receipts,
};
