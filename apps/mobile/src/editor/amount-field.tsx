import { createContext, use, useEffect, useRef, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import type { TextStyle, ViewStyle } from "react-native";

import { pressKey } from "@aqmoney/core/lib/keypad.ts";
import type { KeypadKey } from "@aqmoney/core/lib/keypad.ts";

import { weights } from "#/components/text.tsx";
import { useTheme } from "#/lib/theme.ts";

// Amounts are typed on the form's own keypad. A field takes the focus, so its caret shows and a keyboard plugged in
// works, but iOS brings no keyboard up for it; the keypad types into whichever field had the focus last.

interface Field {
  readonly text: string;
  readonly onChange: (text: string) => void;
}

interface Typing {
  readonly fields: Map<string, Field>;
  readonly carets: Map<string, { start: number; end: number }>;
  readonly setTyping: (id: string | null) => void;
}

const TypingContext = createContext<Typing | null>(null);
export const TypingProvider = TypingContext.Provider;

/** The amount every form starts with. */
export const AMOUNT = "amount";

export function useTyping(first: string | null) {
  const [typing, setTyping] = useState(first);
  const [context] = useState((): Typing => ({ fields: new Map(), carets: new Map(), setTyping }));
  const press = (key: KeypadKey) => {
    const { fields, carets } = context;
    // a change of kind can take the field away; every kind has the first one
    const id = typing !== null && fields.has(typing) ? typing : AMOUNT;
    const field = fields.get(id);
    if (!field) {
      return;
    }
    const at = carets.get(id) ?? { start: field.text.length, end: field.text.length };
    const next = pressKey(field.text, at.start, at.end, key);
    // two keys can go down before the first is drawn: the second types after it
    fields.set(id, { ...field, text: next.text });
    carets.set(id, { start: next.caret, end: next.caret });
    field.onChange(next.text);
  };
  return { typing, setTyping, press, context };
}

export function AmountInput({
  id,
  label,
  value,
  onChange,
  placeholder = "0",
  autoFocus = id === AMOUNT,
  active = false,
  box,
  style,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (text: string) => void;
  placeholder?: string | undefined;
  autoFocus?: boolean;
  /** Takes the focus when this turns true: another control moved on to it. */
  active?: boolean;
  /** Where the field stands; `style` is its text's. */
  box?: ViewStyle;
  style?: TextStyle;
}) {
  const theme = useTheme();
  const typing = use(TypingContext);
  const input = useRef<TextInput>(null);
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    typing?.fields.set(id, { text: value, onChange });
  }, [typing, id, value, onChange]);
  useEffect(() => () => void typing?.fields.delete(id), [typing, id]);
  useEffect(() => {
    if (active) {
      input.current?.focus();
    }
  }, [active]);
  // the caret stays where the key typed, not at the end
  useEffect(() => {
    const caret = typing?.carets.get(id);
    if (caret && caret.start === caret.end && caret.end < value.length) {
      input.current?.setSelection(caret.start, caret.end);
    }
  }, [typing, id, value]);
  return (
    // iOS offers its menu (AutoFill) on an empty field that was touched, and closing it takes the first key's touch. So
    // the first tap is taken here and the field is focused for it; once it has text, a tap moves the caret as usual.
    <Pressable accessible={false} onPress={() => input.current?.focus()} style={box}>
      <TextInput
        ref={input}
        accessibilityLabel={label}
        showSoftInputOnFocus={false}
        autoFocus={autoFocus}
        pointerEvents={focused && value !== "" ? "auto" : "none"}
        spellCheck={false}
        autoCorrect={false}
        value={value}
        placeholder={placeholder}
        placeholderTextColor={theme.faint}
        selectionColor={theme.brand}
        maxFontSizeMultiplier={1.2}
        onFocus={() => {
          setFocused(true);
          typing?.setTyping(id);
        }}
        onBlur={() => setFocused(false)}
        onChangeText={(text) => {
          typing?.carets.delete(id);
          onChange(text);
        }}
        onSelectionChange={({ nativeEvent: { selection } }) => typing?.carets.set(id, selection)}
        style={[
          {
            color: theme.text,
            fontVariant: ["tabular-nums"],
            padding: 0,
          },
          style,
        ]}
      />
    </Pressable>
  );
}

/** The amount across the form, its currency beside it. It gets smaller as it gets longer, and never wraps. */
export function BigAmount({
  label,
  value,
  onChange,
  autoFocus = true,
  children,
}: {
  label: string;
  value: string;
  onChange: (text: string) => void;
  autoFocus?: boolean;
  /** The currency. */
  children: React.ReactNode;
}) {
  const size = value.length <= 9 ? 52 : Math.max(24, 52 * (9 / value.length) ** 0.9);
  const figure: TextStyle = {
    fontWeight: weights.semibold,
    fontSize: size,
    fontVariant: ["tabular-nums"],
  };
  return (
    <View
      style={{
        height: 64,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 8,
        paddingHorizontal: 16,
      }}
    >
      {/* the same text gives the field its width: a field on its own is drawn a key behind */}
      <View style={{ flexShrink: 1 }}>
        <Text
          aria-hidden
          numberOfLines={1}
          maxFontSizeMultiplier={1.2}
          style={[figure, { opacity: 0, paddingHorizontal: 4 }]}
        >
          {value || "0"}
        </Text>
        <AmountInput
          id={AMOUNT}
          label={label}
          value={value}
          onChange={onChange}
          autoFocus={autoFocus}
          box={{ position: "absolute", inset: 0 }}
          style={{ ...figure, flex: 1, textAlign: "right" }}
        />
      </View>
      {children}
    </View>
  );
}
