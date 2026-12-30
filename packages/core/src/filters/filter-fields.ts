// Every filter a list or a report can take, and which of them each screen offers.

export const VALUE_FIELDS = ["accounts", "categories", "payees", "types"] as const;
export type ValueField = (typeof VALUE_FIELDS)[number];

const transactionFlags = ["inBalance", "uncategorised", "refunds", "receipts"] as const;
export const FLAG_FIELDS = [...transactionFlags, "optional"] as const;
export type FlagField = (typeof FLAG_FIELDS)[number];

export type FilterField = ValueField | FlagField;

/** Every filter: the screens that list transactions. */
export const ALL_FILTERS: ReadonlyArray<FilterField> = [...VALUE_FIELDS, ...transactionFlags];
/** The filters a report takes: Overview, Breakdown and the budget. */
export const REPORT_FILTERS: ReadonlyArray<FilterField> = ["accounts", "categories"];
/** The filters a planned operation can pass: it has no receipt yet and is never a refund. */
export const SCHEDULE_FILTERS: ReadonlyArray<FilterField> = [...VALUE_FIELDS, "uncategorised"];

/** The values of a field are included, or left out: an account or a category offers both. */
export const EXCLUDE_KEYS = {
  accounts: "excludeAccounts",
  categories: "excludeCategories",
} as const;
export type ExcludableField = keyof typeof EXCLUDE_KEYS;
export const isExcludable = (field: FilterField): field is ExcludableField => field in EXCLUDE_KEYS;
