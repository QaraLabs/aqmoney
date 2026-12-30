import { useState } from "react";
import { View } from "react-native";

import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { evaluateAmount } from "@aqmoney/core/lib/money.ts";
import type { InstrumentId } from "@aqmoney/core/lib/money.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { useMoneyText } from "#/components/amount.tsx";
import { Button } from "#/components/button.tsx";
import { CARD_RADIUS } from "#/components/group.tsx";
import { Icon } from "#/components/icon.tsx";
import { AppText } from "#/components/text.tsx";
import { useTheme } from "#/lib/theme.ts";
import { useAnnounce } from "#/lib/use-announce.ts";

/**
 * An amount typed for an account in one currency means something else on an account in another: the reader says it is
 * right, or types the one that is, before it can be saved. `hold` goes before a change that may move the amount to
 * another currency, `settle` where the reader has said what it is, and `retype` with each change of the text.
 */
export function useUnsure(amount: string, instrument: InstrumentId) {
  const [typedIn, setTypedIn] = useState<InstrumentId | null>(null);
  /** The number in question; null while its sum is unfinished. */
  const [number, setNumber] = useState(() => evaluateAmount(amount));
  const typed = amount.trim() !== "";
  return {
    unsure: typed && typedIn !== null && typedIn !== instrument,
    hold: () => {
      if (typed && typedIn === null) {
        setTypedIn(instrument);
        setNumber(evaluateAmount(amount));
      }
    },
    settle: () => setTypedIn(null),
    // "=" and keys that leave the number as it was say nothing about its currency, nor does a sum still being typed
    retype: (next: string) => {
      const units = evaluateAmount(next);
      if (next.trim() === "" || (units !== null && number !== null && units !== number)) {
        setTypedIn(null);
      } else if (number === null) {
        setNumber(units);
      }
    },
  };
}

/** Asks whether the number still stands, now that it is in another currency. */
export function UnsureNotice({
  amount,
  instrument,
  ledger,
  onKeep,
}: {
  amount: string;
  instrument: InstrumentId;
  ledger: Ledger;
  onKeep: () => void;
}) {
  const theme = useTheme();
  const text = useMoneyText(ledger);
  const units = evaluateAmount(amount);
  const question = m.editor_amount_unsure({
    currency: ledger.currencyOf(instrument).shortTitle,
    amount: units === null ? amount : text({ units, instrument }),
  });
  useAnnounce(question);
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        marginHorizontal: 16,
        paddingLeft: 16,
        paddingRight: 8,
        paddingVertical: 8,
        borderRadius: CARD_RADIUS,
        borderCurve: "continuous",
        backgroundColor: theme.sheetCell,
      }}
    >
      <Icon name="alert-circle" size={20} color={theme.caution} />
      <AppText size="label" style={{ flex: 1 }}>
        {question}
      </AppText>
      <Button small onPress={onKeep}>
        {m.editor_amount_keep()}
      </Button>
    </View>
  );
}
