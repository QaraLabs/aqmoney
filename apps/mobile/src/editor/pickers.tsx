import { useSelector } from "@tanstack/react-store";
import { useMemo, useState } from "react";
import { FlatList, Pressable, SectionList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { bankChoices } from "@aqmoney/core/accounts-panel/new-account.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { currencyName } from "@aqmoney/core/lib/currency-name.ts";
import { hiddenGroups } from "@aqmoney/core/lib/device-preferences.ts";
import { foldPayee } from "@aqmoney/core/lib/merchant-usage.ts";
import type { InstrumentId } from "@aqmoney/core/lib/money.ts";
import type { Company } from "@aqmoney/core/shared/api/zenmoney/companies.ts";
import { buildTag, useSaveTag } from "@aqmoney/core/shared/api/zenmoney/tags.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { categoryOptions, groupOf } from "@aqmoney/core/transaction-editor/options.ts";
import type { AccountOption } from "@aqmoney/core/transaction-editor/options.ts";
import { labelOf } from "@aqmoney/core/transaction-editor/use-suggestions.ts";
import type { useSuggestions } from "@aqmoney/core/transaction-editor/use-suggestions.ts";

import { groupTitle } from "#/components/account-groups.tsx";
import { Amount } from "#/components/amount.tsx";
import { Button } from "#/components/button.tsx";
import { AccountGlyph, BankGlyph, CategoryChip, PayeeGlyph } from "#/components/glyphs.tsx";
import { GroupHeading, GroupRow } from "#/components/group.tsx";
import { Icon } from "#/components/icon.tsx";
import { GUTTER, PressRow, RowText } from "#/components/row.tsx";
import { SearchField } from "#/components/search-field.tsx";
import { PickerSheet } from "#/components/sheet.tsx";
import { AppText } from "#/components/text.tsx";
import { showToast } from "#/components/toast.tsx";
import { shownBalance } from "#/lib/data.ts";
import { tick } from "#/lib/haptics.ts";
import { useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";

const ROW = { paddingVertical: 6, minHeight: 48 } as const;
/** Where the text starts beside a mark this wide, and the hairlines with it. */
const beside = (mark: number) => GUTTER + mark + 14;

function Tick({ on }: { on: boolean }) {
  const theme = useTheme();
  return (
    <View style={{ width: 22 }}>
      {on && <Icon name="checkmark" size={16} weight="semibold" color={theme.text} />}
    </View>
  );
}

function Search({ children }: { children: React.ReactNode }) {
  return (
    <View style={{ flexDirection: "row", paddingHorizontal: GUTTER, paddingBottom: 8 }}>
      {children}
    </View>
  );
}

const Nothing = ({ children }: { children: string }) => (
  <AppText tone="muted" center style={{ padding: 40 }}>
    {children}
  </AppText>
);

/** The accounts a side can use: the usual ones for this payee or category first, then by group. */
export function AccountPicker({
  open,
  title,
  options,
  value,
  ledger,
  onChange,
  onClose,
}: {
  open: boolean;
  title: string;
  options: ReadonlyArray<AccountOption>;
  value: string;
  ledger: Ledger;
  onChange: (id: string) => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const hidden = useSelector(hiddenGroups.atom);
  const sections = useMemo(() => {
    const byTitle = new Map<string, Array<AccountOption>>();
    for (const option of options) {
      const name = option.frequent ? m.editor_accounts_frequent() : groupTitle[groupOf(option)]();
      byTitle.set(name, [...(byTitle.get(name) ?? []), option]);
    }
    return [...byTitle].map(([name, data]) => ({ title: name, data }));
  }, [options]);
  const pick = (id: string) => {
    tick();
    onChange(id);
    onClose();
  };
  return (
    <PickerSheet open={open} title={title} onClose={onClose}>
      <SectionList
        sections={sections}
        keyExtractor={(option) => option.value}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}
        renderSectionHeader={({ section }) => (
          <View style={{ paddingTop: 14 }}>
            <GroupHeading title={section.title} />
          </View>
        )}
        renderItem={({ item: option, index, section }) => {
          const on = option.value === value;
          const balance = option.account && shownBalance(option.account, ledger).balance;
          return (
            <GroupRow
              sheet
              first={index === 0}
              last={index === section.data.length - 1}
              inset={beside(32)}
            >
              <PressRow
                accessibilityState={{ selected: on }}
                onPress={() => pick(option.value)}
                style={ROW}
              >
                <AccountGlyph account={option.account} savings={groupOf(option) === "savings"} />
                <RowText title={option.label} />
                {balance && (
                  <Amount
                    value={balance}
                    currency={ledger.currencyOf(balance.instrument)}
                    size="label"
                    tone="muted"
                    hidden={hidden.includes(groupOf(option))}
                    style={{ maxWidth: "40%" }}
                  />
                )}
                <Tick on={on} />
              </PressRow>
              {option.currencies && (
                <View
                  style={{
                    flexDirection: "row",
                    flexWrap: "wrap",
                    gap: 8,
                    paddingLeft: GUTTER + 46,
                    paddingBottom: 8,
                  }}
                >
                  {option.currencies.map((currency) => (
                    <Pressable
                      key={currency.value}
                      accessibilityRole="button"
                      accessibilityState={{
                        selected: currency.value === value,
                        disabled: currency.taken,
                      }}
                      disabled={currency.taken}
                      onPress={() => pick(currency.value)}
                      style={{
                        minHeight: 36,
                        justifyContent: "center",
                        paddingHorizontal: 14,
                        borderRadius: 18,
                        opacity: currency.taken ? 0.4 : 1,
                        backgroundColor: currency.value === value ? theme.primary : theme.raised,
                      }}
                    >
                      <AppText
                        size="label"
                        weight="medium"
                        tone={currency.value === value ? "onPrimary" : "text"}
                      >
                        {currency.code}
                      </AppText>
                    </Pressable>
                  ))}
                </View>
              )}
            </GroupRow>
          );
        }}
      />
    </PickerSheet>
  );
}

/**
 * Every category on this side, each with its own under it. Several can be chosen: ZenMoney keeps them all and counts
 * the transaction under the first.
 */
export function CategoryPicker({
  open,
  side,
  value,
  ledger,
  top,
  creates = true,
  onChange,
  onClose,
}: {
  open: boolean;
  side: "expense" | "income";
  value: ReadonlyArray<string>;
  ledger: Ledger;
  /** Stands over the list: the switch between an income and a refund. */
  top?: React.ReactNode;
  /** A name nobody has yet is offered as a new category. */
  creates?: boolean;
  onChange: (ids: Array<string>) => void;
  onClose: () => void;
}) {
  const locale = useLocale();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const saveTag = useSaveTag();
  const [query, setQuery] = useState("");
  const options = useMemo(
    () => categoryOptions(ledger, side, value, locale),
    [ledger, side, value, locale],
  );
  const words = foldPayee(query);
  const shown = words ? options.filter((o) => foldPayee(o.label).includes(words)) : options;
  const name = query.trim();
  const exact = options.some((o) => foldPayee(o.title) === words);
  const close = () => {
    setQuery("");
    onClose();
  };
  const add = () => {
    const tag = buildTag({ title: name, income: side === "income" }, { user: ledger.user.id });
    // the form may be closed by the time it is refused, so not a callback of `mutate`
    saveTag
      .mutateAsync(tag)
      .catch(() => showToast({ title: m.editor_category_save_failed(), tone: "error" }));
    onChange([...value, tag.id]);
    close();
  };
  return (
    <PickerSheet
      open={open}
      title={m.editor_category()}
      onClose={close}
      header={
        <Button small variant="primary" onPress={close}>
          {m.editor_category_done()}
        </Button>
      }
    >
      <Search>
        <SearchField value={query} onChange={setQuery} placeholder={m.editor_category_search()} />
      </Search>
      <FlatList
        data={shown}
        keyExtractor={(option) => option.value}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}
        ListHeaderComponent={top && !words ? <View style={{ padding: GUTTER }}>{top}</View> : null}
        ListEmptyComponent={name && creates ? null : <Nothing>{m.editor_category_empty()}</Nothing>}
        ListFooterComponent={
          creates && name && !exact ? (
            <View style={{ paddingTop: shown.length > 0 ? 14 : 0 }}>
              <GroupRow sheet first last>
                <PressRow onPress={add} style={ROW}>
                  <View style={{ width: 32, alignItems: "center" }}>
                    <Icon name="add" size={22} color={theme.muted} />
                  </View>
                  <RowText title={m.editor_payee_new({ name })} />
                </PressRow>
              </GroupRow>
            </View>
          ) : null
        }
        renderItem={({ item: option, index }) => {
          const tag = ledger.tagsById.get(option.value);
          const on = value.includes(option.value);
          const under = option.parent !== null && !words;
          return (
            <GroupRow
              sheet
              first={index === 0}
              last={index === shown.length - 1}
              inset={beside(32) + (under ? 34 : 0)}
            >
              <PressRow
                accessibilityLabel={option.label}
                accessibilityState={{ selected: on }}
                onPress={() => {
                  tick();
                  onChange(
                    on ? value.filter((id) => id !== option.value) : [...value, option.value],
                  );
                }}
                style={[ROW, under && { paddingLeft: GUTTER + 34 }]}
              >
                {tag && <CategoryChip tag={tag} ledger={ledger} size={32} />}
                <RowText title={words ? option.label : option.title} />
                <Tick on={on} />
              </PressRow>
            </GroupRow>
          );
        }}
      />
    </PickerSheet>
  );
}

type Suggestions = ReturnType<typeof useSuggestions>;

/** Payees, or people for a debt: the likely ones first, and a name nobody has yet is offered as a new one. */
export function PayeePicker({
  open,
  title,
  value,
  suggestions,
  onChange,
  onClose,
}: {
  open: boolean;
  title: string;
  value: string;
  suggestions: Pick<
    Suggestions,
    "payeeItems" | "payees" | "payeeDomain" | "isPerson" | "setPayeeQuery"
  >;
  onChange: (value: string) => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState("");
  const { payeeItems, payees, payeeDomain, isPerson, setPayeeQuery } = suggestions;
  const type = (next: string) => {
    setQuery(next);
    setPayeeQuery(next);
  };
  const pick = (next: string) => {
    tick();
    onChange(next);
    type("");
    onClose();
  };
  return (
    <PickerSheet
      open={open}
      title={title}
      onClose={() => {
        type("");
        onClose();
      }}
    >
      <Search>
        <SearchField autoFocus value={query} onChange={type} placeholder={m.editor_payee_empty()} />
      </Search>
      <FlatList
        data={payeeItems}
        keyExtractor={(item) => item}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}
        renderItem={({ item, index }) => {
          const known = payees.some((payee) => payee.value === item);
          const name = labelOf(payees, item);
          return (
            <GroupRow
              sheet
              first={index === 0}
              last={index === payeeItems.length - 1}
              inset={beside(28)}
            >
              <PressRow
                accessibilityState={{ selected: item === value }}
                onPress={() => pick(item)}
                style={ROW}
              >
                {known ? (
                  <PayeeGlyph domain={payeeDomain(item)} person={isPerson(item)} />
                ) : (
                  <View style={{ width: 28, alignItems: "center" }}>
                    <Icon name="add" size={24} color={theme.muted} />
                  </View>
                )}
                <RowText title={known ? name : m.editor_payee_new({ name })} />
                <Tick on={item === value} />
              </PressRow>
            </GroupRow>
          );
        }}
      />
    </PickerSheet>
  );
}

/** Every currency ZenMoney knows: the account's own first, then those of the reader's accounts. */
export function CurrencyPicker({
  open,
  account,
  value,
  ledger,
  onChange,
  onClose,
}: {
  open: boolean;
  /** The account's own currency: the way back. */
  account: InstrumentId;
  value: InstrumentId;
  ledger: Ledger;
  onChange: (instrument: InstrumentId) => void;
  onClose: () => void;
}) {
  const locale = useLocale();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState("");
  const items = useMemo(() => {
    const used = new Set(ledger.accounts.map((a) => a.instrument));
    const rank = (id: number) => (id === account ? 0 : used.has(id) ? 1 : 2);
    return [...ledger.instruments.values()]
      .sort((a, b) => rank(a.id) - rank(b.id) || a.shortTitle.localeCompare(b.shortTitle, locale))
      .map((i) => ({ id: i.id, code: i.shortTitle, name: currencyName(i, locale) }));
  }, [ledger, account, locale]);
  const words = foldPayee(query);
  const shown = items.filter((i) => foldPayee(`${i.code} ${i.name}`).includes(words));
  const close = () => {
    setQuery("");
    onClose();
  };
  return (
    <PickerSheet open={open} title={m.editor_currency()} onClose={close}>
      <Search>
        <SearchField value={query} onChange={setQuery} placeholder={m.editor_currency()} />
      </Search>
      <FlatList
        data={shown}
        keyExtractor={(item) => String(item.id)}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}
        ListEmptyComponent={<Nothing>{m.editor_currency_empty()}</Nothing>}
        renderItem={({ item, index }) => (
          <GroupRow sheet first={index === 0} last={index === shown.length - 1} inset={beside(56)}>
            <PressRow
              accessibilityState={{ selected: item.id === value }}
              onPress={() => {
                tick();
                onChange(item.id);
                close();
              }}
              style={ROW}
            >
              <AppText weight="medium" numberOfLines={1} style={{ width: 56 }}>
                {item.code}
              </AppText>
              <RowText title={item.name} />
              <Tick on={item.id === value} />
            </PressRow>
          </GroupRow>
        )}
      />
    </PickerSheet>
  );
}

/** The bank an account is with: the reader's own banks first, then those of their country. */
export function BankPicker({
  open,
  companies,
  value,
  ledger,
  onChange,
  onClose,
}: {
  open: boolean;
  companies: ReadonlyMap<number, Company>;
  value: number | null;
  ledger: Ledger;
  onChange: (company: number | null) => void;
  onClose: () => void;
}) {
  const locale = useLocale();
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState("");
  const banks = useMemo(
    () => (open ? bankChoices(companies, ledger, locale) : []),
    [open, companies, ledger, locale],
  );
  const words = foldPayee(query);
  const shown: ReadonlyArray<Company | null> = words
    ? banks.filter((bank) => foldPayee(`${bank.title} ${bank.fullTitle ?? ""}`).includes(words))
    : [null, ...banks];
  const close = () => {
    setQuery("");
    onClose();
  };
  return (
    <PickerSheet open={open} title={m.account_bank()} onClose={close}>
      <Search>
        <SearchField value={query} onChange={setQuery} placeholder={m.account_bank_search()} />
      </Search>
      <FlatList
        data={shown}
        keyExtractor={(bank) => String(bank?.id)}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={{ paddingBottom: insets.bottom + 16 }}
        ListEmptyComponent={<Nothing>{m.account_bank_empty()}</Nothing>}
        renderItem={({ item: bank, index }) => (
          <GroupRow sheet first={index === 0} last={index === shown.length - 1} inset={beside(32)}>
            <PressRow
              accessibilityState={{ selected: (bank?.id ?? null) === value }}
              onPress={() => {
                tick();
                onChange(bank?.id ?? null);
                close();
              }}
              style={ROW}
            >
              <BankGlyph company={bank?.id ?? null} />
              <RowText title={bank?.title ?? m.account_bank_none()} />
              <Tick on={(bank?.id ?? null) === value} />
            </PressRow>
          </GroupRow>
        )}
      />
    </PickerSheet>
  );
}
