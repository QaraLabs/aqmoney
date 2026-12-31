import { MenuView } from "@react-native-menu/menu";
import DateTimePicker from "@react-native-community/datetimepicker";
import { useState } from "react";
import { Keyboard, Pressable, ScrollView, TextInput, View } from "react-native";
import type { TextInputProps } from "react-native";

import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useToday } from "@aqmoney/core/hooks/use-today.ts";
import { isUndated } from "@aqmoney/core/lib/ledger.ts";
import { dateOf, isoDate } from "@aqmoney/core/lib/month.ts";
import { REPEATS } from "@aqmoney/core/lib/schedule.ts";
import type { Repeat } from "@aqmoney/core/lib/schedule.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";
import { offeredCategories } from "@aqmoney/core/transaction-editor/suggest.ts";
import type { SuggestedPayee } from "@aqmoney/core/transaction-editor/suggest.ts";

import { IconButton } from "#/components/button.tsx";
import { CategoryChip, Chip, PayeeGlyph } from "#/components/glyphs.tsx";
import { Icon } from "#/components/icon.tsx";
import type { IconName } from "#/components/icon.tsx";
import { GUTTER } from "#/components/row.tsx";
import { AppText } from "#/components/text.tsx";
import { tick } from "#/lib/haptics.ts";
import { useTheme } from "#/lib/theme.ts";
import { useAnnounce } from "#/lib/use-announce.ts";
import { useLocale } from "#/lib/use-locale.ts";

import { AmountInput } from "./amount-field.tsx";

// The rows of a form, in cards: what each one is on the left, what it is set to on the right, and what is wrong said
// under the row it is about.

export function FormRow({
  mark,
  label,
  value,
  placeholder = false,
  error,
  end,
  onPress,
}: {
  /** Drawn before the value. */
  mark?: React.ReactNode;
  label: string;
  value: string;
  /** Nothing is chosen yet: `value` says so, or is empty. */
  placeholder?: boolean;
  error?: string | undefined;
  /** In place of the arrows that say the row opens a choice. */
  end?: React.ReactNode;
  /** Absent on a row that stands inside a menu, which takes the tap itself. */
  onPress?: () => void;
}) {
  const theme = useTheme();
  return (
    <FormLine error={error}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={placeholder ? label : `${label}: ${value}`}
        onPress={() => {
          Keyboard.dismiss();
          onPress?.();
        }}
        style={({ pressed }) => ({
          flex: 1,
          minHeight: 44,
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          paddingLeft: GUTTER,
          paddingVertical: 9,
          opacity: pressed ? 0.5 : 1,
        })}
      >
        <AppText style={{ maxWidth: value ? "60%" : "100%" }}>{label}</AppText>
        <View style={{ flex: 1 }} />
        {mark}
        <AppText tone={placeholder ? "faint" : "muted"} numberOfLines={1} style={{ flexShrink: 1 }}>
          {value}
        </AppText>
        {end === undefined && (
          <Icon name="chevron-expand" size={13} weight="semibold" color={theme.faint} />
        )}
      </Pressable>
      {end}
    </FormLine>
  );
}

function FormLine({ error, children }: { error?: string | undefined; children: React.ReactNode }) {
  return (
    <View>
      <View style={{ flexDirection: "row", alignItems: "center", paddingRight: GUTTER, gap: 8 }}>
        {children}
      </View>
      {error && <FormError inset>{error}</FormError>}
    </View>
  );
}

export function FormError({ inset = false, children }: { inset?: boolean; children: string }) {
  useAnnounce(children);
  return (
    <AppText
      size="label"
      tone="negative"
      center={!inset}
      style={inset ? { paddingHorizontal: GUTTER, paddingBottom: 8 } : null}
    >
      {children}
    </AppText>
  );
}

/** A second amount of the form: what a card was charged, what arrived. */
export function AmountRow({
  id,
  label,
  lead,
  code,
  value,
  placeholder,
  error,
  onChange,
}: {
  id: string;
  label: string;
  lead: string;
  /** The currency when it is not the main one, or another unit. */
  code?: string;
  value: string;
  placeholder?: string | undefined;
  error?: string | undefined;
  onChange: (text: string) => void;
}) {
  return (
    <FormLine error={error}>
      <View
        style={{
          flex: 1,
          minHeight: 44,
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          paddingLeft: GUTTER,
        }}
      >
        <AppText numberOfLines={1} style={{ flexShrink: 1 }}>
          {lead}
        </AppText>
        <AmountInput
          id={id}
          label={label}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          box={{ flex: 1 }}
          style={{ minHeight: 44, fontSize: 17, textAlign: "right" }}
        />
        {code && <AppText tone="muted">{code}</AppText>}
      </View>
    </FormLine>
  );
}

/** The day, in the system's own date button, which opens its calendar over the form. */
export function DateRow({
  value,
  label = m.editor_date(),
  onChange,
}: {
  value: string;
  label?: string;
  onChange: (date: string) => void;
}) {
  const locale = useLocale();
  const theme = useTheme();
  const today = useToday();
  if (isUndated({ date: value })) {
    // the date button always shows a day, so there is none until one is asked for
    return <FormRow label={label} value={m.editor_no_date()} onPress={() => onChange(today)} />;
  }
  return (
    <View
      style={{
        minHeight: 44,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 8,
        paddingLeft: GUTTER,
        paddingRight: 8,
      }}
    >
      <AppText style={{ flexShrink: 1 }}>{label}</AppText>
      <DateTimePicker
        mode="date"
        display="compact"
        accessibilityLabel={label}
        value={dateOf(value)}
        locale={locale === "en" ? "en-GB" : locale}
        themeVariant={theme.dark ? "dark" : "light"}
        accentColor={theme.dark ? theme.brand : theme.text}
        onValueChange={(_, date) => {
          tick();
          onChange(isoDate(date));
        }}
      />
    </View>
  );
}

export function TextRow({
  label,
  value,
  onChange,
  onFocus,
}: {
  label: string;
  value: string;
  onChange: (text: string) => void;
  onFocus?: () => void;
}) {
  const theme = useTheme();
  return (
    <TextInput
      accessibilityLabel={label}
      value={value}
      onChangeText={onChange}
      onFocus={onFocus}
      placeholder={label}
      placeholderTextColor={theme.faint}
      selectionColor={theme.brand}
      maxFontSizeMultiplier={1.6}
      multiline
      scrollEnabled={false}
      submitBehavior="blurAndSubmit"
      returnKeyType="done"
      style={{
        minHeight: 44,
        paddingHorizontal: GUTTER,
        paddingTop: 11,
        paddingBottom: 11,
        fontSize: 17,
        lineHeight: 22,
        color: theme.text,
      }}
    />
  );
}

/** A short text, on the right as other values are. */
export function InputRow({
  label,
  error,
  ...props
}: Pick<
  TextInputProps,
  "value" | "onChangeText" | "onFocus" | "placeholder" | "keyboardType" | "autoCapitalize"
> & { label: string; error?: string | undefined }) {
  const theme = useTheme();
  return (
    <FormLine error={error}>
      <AppText style={{ paddingLeft: GUTTER }}>{label}</AppText>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={theme.faint}
        selectionColor={theme.brand}
        maxFontSizeMultiplier={1.6}
        autoCorrect={false}
        returnKeyType="done"
        {...props}
        style={{ flex: 1, minHeight: 44, fontSize: 17, textAlign: "right", color: theme.muted }}
      />
    </FormLine>
  );
}

export const repeatLabel = (repeat: Repeat, once: () => string): string =>
  ({
    once,
    day: m.plan_repeat_day,
    week: m.plan_repeat_week,
    month: m.plan_repeat_month,
    year: m.plan_repeat_year,
  })[repeat]();

export function RepeatRow({
  value,
  once,
  onChange,
}: {
  value: Repeat;
  /** What "once" is called here. */
  once: () => string;
  onChange: (repeat: Repeat) => void;
}) {
  return (
    <MenuView
      actions={REPEATS.map((repeat) => ({
        id: repeat,
        title: repeatLabel(repeat, once),
        state: repeat === value ? "on" : "off",
      }))}
      onPressAction={({ nativeEvent: { event } }) => {
        const next = REPEATS.find((repeat) => repeat === event);
        if (next) {
          onChange(next);
        }
      }}
    >
      <FormRow label={m.plan_repeat()} value={repeatLabel(value, once)} />
    </MenuView>
  );
}

/** Payee (or person for a debt), with one-tap suggestions from history under it while blank. */
export function PayeeRow({
  label,
  value,
  mark,
  error,
  suggestions,
  domainOf,
  onPick,
  onClear,
  onSelect,
}: {
  label: string;
  value: string;
  mark?: React.ReactNode;
  error?: string | undefined;
  suggestions: ReadonlyArray<SuggestedPayee>;
  domainOf: (value: string) => string | null | undefined;
  onPick: () => void;
  onClear: () => void;
  onSelect: (value: string) => void;
}) {
  const theme = useTheme();
  return (
    <View collapsable={false}>
      <FormRow
        mark={mark}
        label={label}
        value={value}
        placeholder={!value}
        error={error}
        onPress={onPick}
        end={
          value ? (
            <IconButton
              name="close-circle"
              size={18}
              label={m.combobox_clear()}
              color={theme.faint}
              onPress={onClear}
              style={{ marginRight: -12 }}
            />
          ) : undefined
        }
      />
      {!value && suggestions.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          accessibilityLabel={m.editor_payee_suggestions()}
          contentContainerStyle={{
            gap: 8,
            paddingHorizontal: GUTTER,
            paddingBottom: 12,
          }}
        >
          {suggestions.map((item) => (
            <Pressable
              key={item.value}
              accessibilityRole="button"
              accessibilityLabel={item.label}
              onPress={() => {
                tick();
                onSelect(item.value);
              }}
              style={({ pressed }) => ({
                minHeight: 34,
                maxWidth: 200,
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
                paddingLeft: 8,
                paddingRight: 12,
                paddingVertical: 5,
                borderRadius: 17,
                backgroundColor: theme.raised,
                opacity: pressed ? 0.6 : 1,
              })}
            >
              <PayeeGlyph domain={domainOf(item.value)} size={18} />
              <AppText size="label" weight="medium" numberOfLines={1} style={{ flexShrink: 1 }}>
                {item.label}
              </AppText>
            </Pressable>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

/** Side by side they fill the row, so none is hidden: these and the one that opens the rest. */
const CIRCLES = 4;
const DISC = 52;
/** As tall as the circles with their names: what another kind has in their place takes as much. */
export const CIRCLES_HEIGHT = DISC + 28;

/** The likeliest categories as round buttons, and every other one behind the last. */
export function CategoryCircles({
  ledger,
  suggested,
  value,
  onChange,
  onAll,
}: {
  ledger: Ledger;
  suggested: ReadonlyArray<string>;
  value: ReadonlyArray<string>;
  onChange: (ids: Array<string>) => void;
  onAll: () => void;
}) {
  const theme = useTheme();
  // the order holds once one is chosen, so a circle never moves from under the finger
  const [held, setHeld] = useState<ReadonlyArray<string> | null>(null);
  const shown = offeredCategories(held ?? suggested, value, CIRCLES);
  return (
    <CircleRow label={m.editor_category()}>
      {shown.map((id) => {
        const tag = ledger.tagsById.get(id);
        const on = value.includes(id);
        // only a chosen one has its colour, and beside it the others step back, as the accounts on Home do
        const ink = value.length > 0 && !on ? "muted" : "text";
        return (
          tag && (
            <CircleButton
              key={id}
              label={tag.title}
              on={on}
              tone={ink}
              onPress={() => {
                tick();
                setHeld(shown);
                onChange(on ? value.filter((other) => other !== id) : [...value, id]);
              }}
            >
              <CategoryChip tag={tag} ledger={ledger} size={DISC} quiet={on ? undefined : ink} />
            </CircleButton>
          )
        );
      })}
      <CircleButton
        label={m.editor_category_more()}
        hint={m.editor_category_all()}
        onPress={() => {
          setHeld(shown);
          onAll();
        }}
      >
        <Chip size={DISC} color={theme.raised} ink={theme.text} icon="grid" />
      </CircleButton>
    </CircleRow>
  );
}

/** One of a few, as round buttons: what an account is. */
export function ChoiceCircles<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: ReadonlyArray<{ readonly value: T; readonly label: string; readonly icon: IconName }>;
  value: T;
  onChange: (value: T) => void;
}) {
  const theme = useTheme();
  return (
    <CircleRow label={label}>
      {options.map((option) => {
        const on = option.value === value;
        return (
          <CircleButton
            key={option.value}
            label={option.label}
            on={on}
            tone={on ? "text" : "muted"}
            onPress={() => {
              tick();
              onChange(option.value);
            }}
          >
            <Chip
              size={DISC}
              color={on ? theme.primary : theme.raised}
              ink={on ? theme.onPrimary : theme.muted}
              icon={option.icon}
            />
          </CircleButton>
        );
      })}
    </CircleRow>
  );
}

function CircleRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View
      accessibilityLabel={label}
      style={{ flexDirection: "row", paddingHorizontal: GUTTER / 2 }}
    >
      {children}
    </View>
  );
}

function CircleButton({
  label,
  hint = label,
  on,
  tone = "text",
  onPress,
  children,
}: {
  label: string;
  /** What VoiceOver says, where the label is too short to say it. */
  hint?: string;
  /** Absent on one that opens something. */
  on?: boolean;
  tone?: "text" | "muted";
  onPress: () => void;
  children: React.ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={hint}
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={{ flex: 1, alignItems: "center", gap: 6, paddingBottom: 6 }}
    >
      {children}
      <AppText
        size="caption"
        weight={on ? "semibold" : "regular"}
        tone={tone}
        center
        numberOfLines={1}
        style={{ alignSelf: "stretch", paddingHorizontal: 2 }}
      >
        {label}
      </AppText>
    </Pressable>
  );
}
