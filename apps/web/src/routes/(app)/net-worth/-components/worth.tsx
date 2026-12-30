import { useSelector } from "@tanstack/react-store";
import { useMemo } from "react";

import { ChartSwatch } from "#/components/charts/chart-swatch.tsx";
import { money } from "#/components/charts/chart-theme.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { formatPercent } from "@aqmoney/core/lib/format-percent.ts";
import { localeAtom } from "@aqmoney/core/lib/locale.ts";
import type { CurrencyInfo } from "@aqmoney/core/lib/money.ts";
import { accountGroup } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import type { AccountGroup } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { changeBetween, keptOf, moveKinds, spansOf, spanUnit } from "../-lib/wealth.ts";
import type { MoveKind, WealthDays } from "../-lib/wealth.ts";
import { WorthFigure, WorthFigures } from "./worth-figures.tsx";
import { WorthFlow } from "./worth-flow.tsx";
import { changeLabel, changePaint, changeTone } from "./worth-paint.tsx";
import { WorthSteps } from "./worth-steps.tsx";

// Net worth over the page's period, in its two sections (DESIGN.md, Net worth): what changed it, and where
// it was.

const movePaint: Record<MoveKind, string> = {
  saved: money.transfer,
  withdrawn: money.savings,
  borrowed: money.negative,
  repaid: money.transfer,
};

const moveLabel: Record<MoveKind, () => string> = {
  saved: m.worth_moved_saved,
  withdrawn: m.worth_moved_withdrawn,
  borrowed: m.worth_moved_borrowed,
  repaid: m.worth_moved_repaid,
};

function useSpans(days: WealthDays, startDay: number) {
  const unit = spanUnit(days.dates.length - 1);
  const spans = useMemo(() => spansOf(days.dates, unit, startDay), [days, unit, startDay]);
  return { unit, spans };
}

/** The staircase, with its figures under it as its legend. */
export function WorthChange({
  days,
  startDay,
  currency,
  hidden,
}: {
  days: WealthDays;
  startDay: number;
  currency: CurrencyInfo;
  /** A group in it is hidden, so its total is dots. */
  hidden: boolean;
}) {
  const { unit, spans } = useSpans(days, startDay);
  const locale = useSelector(localeAtom);
  const whole = useMemo(() => changeBetween(days, 0, days.dates.length - 1), [days]);
  const kept = keptOf(whole);
  return (
    <div className="flex flex-col gap-4">
      <WorthSteps days={days} spans={spans} unit={unit} currency={currency} hidden={hidden} />
      <WorthFigures>
        {whole.steps.map(({ kind, value }) => (
          <WorthFigure
            key={kind}
            color={changePaint[kind]}
            label={changeLabel[kind]()}
            value={value}
            tone={changeTone(kind, value)}
            currency={currency}
            hidden={hidden}
            signed
          />
        ))}
        {kept && (
          <WorthFigure
            label={m.analytics_kept()}
            value={kept.value}
            detail={kept.share === null || hidden ? undefined : formatPercent(kept.share, locale)}
            tone={kept.value.units < 0 ? "negative" : "income"}
            currency={currency}
            hidden={hidden}
            signed
          />
        )}
      </WorthFigures>
    </div>
  );
}

/** The accounts as lanes. Its legend names the colours only: Savings says the amounts. */
export function WorthLanes({
  days,
  ledger,
  currency,
  concealed,
}: {
  days: WealthDays;
  ledger: Ledger;
  currency: CurrencyInfo;
  concealed: ReadonlySet<AccountGroup>;
}) {
  const { unit, spans } = useSpans(days, ledger.user.monthStartDay);
  const kinds = useMemo(
    () =>
      moveKinds(days, (id) => {
        const account = ledger.accountsById.get(id);
        const group = account && accountGroup(account);
        return !group || concealed.has(group) ? null : group;
      }),
    [days, ledger, concealed],
  );
  return (
    <div className="flex flex-col gap-4">
      <WorthFlow
        days={days}
        spans={spans}
        unit={unit}
        ledger={ledger}
        currency={currency}
        concealed={concealed}
      />
      <ul className="flex flex-wrap gap-x-6 gap-y-2">
        {kinds.map((kind) => (
          <li key={kind} className="flex items-center gap-2 text-muted-foreground">
            <ChartSwatch color={movePaint[kind]} shape="block" />
            {moveLabel[kind]()}
          </li>
        ))}
      </ul>
    </div>
  );
}
