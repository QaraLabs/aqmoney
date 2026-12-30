import { Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { useMemo } from "react";
import { IoChevronForward } from "react-icons/io5";

import { Sparkline } from "#/components/charts/sparkline.tsx";
import { money } from "#/components/charts/chart-theme.ts";
import { Amount } from "#/components/money/amount.tsx";
import { Row, RowContent, RowDescription, RowTitle, RowTrailing } from "#/components/row.tsx";
import { Card, CardContent } from "#/components/ui/card.tsx";
import { useAnalyticsData } from "@aqmoney/core/hooks/use-analytics-data.ts";
import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { useCurrentMonth, useToday } from "@aqmoney/core/hooks/use-today.ts";
import { hiddenGroups } from "@aqmoney/core/lib/device-preferences.ts";
import { subtractMoney } from "@aqmoney/core/lib/money.ts";
import { monthOf, monthsBetween, shiftMonth } from "@aqmoney/core/lib/month.ts";
import type { Month } from "@aqmoney/core/lib/month.ts";
import { netWorthByMonth } from "@aqmoney/core/lib/net-worth.ts";
import { NET_WORTH_DEFAULT_PERIOD, resolvePeriod } from "@aqmoney/core/lib/period.ts";
import { shiftDate } from "@aqmoney/core/lib/rates.ts";
import type { Instrument } from "@aqmoney/core/shared/api/zenmoney/instruments.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

/** Net worth over a year, last on a phone's Breakdown and the way to its page, which the bar has no room for. */
export function WorthCard({ ledger, base }: { ledger: Ledger; base: Instrument }) {
  const today = useToday();
  const startDay = ledger.user.monthStartDay;
  const now = useCurrentMonth(startDay);
  // the same year as Net worth opens on: from the evening before its first day
  const before = shiftDate(
    resolvePeriod(NET_WORTH_DEFAULT_PERIOD, { today, first: null }).from,
    -1,
  );
  const opens = monthOf(before, startDay);
  const { all, ctx } = useAnalyticsData(ledger, base, opens, now, today);
  const concealed = useSelector(hiddenGroups.atom);
  const data = useMemo(() => {
    if (!all) {
      return null;
    }
    const accounts = [...ledger.accountsById.values()];
    const at = (months: ReadonlyArray<Month>, end: string) =>
      netWorthByMonth(accounts, all, months, ctx.rates, end, startDay);
    const worth = [...at([opens], before), ...at(monthsBetween(shiftMonth(opens, 1), now), today)];
    return { worth, values: worth.map((month) => month.total) };
  }, [all, ctx, ledger, opens, before, now, startDay, today]);
  const last = data?.values.at(-1);
  const opening = data?.values[0];
  if (!data || !last || !opening) {
    return null;
  }
  const currency = ledger.currencyOf(base.id);
  const change = subtractMoney(last, opening);
  // it sums every group, so it is dots while any group in it is hidden
  const hidden = data.worth.some((month) =>
    [...month.byGroup].some(([group, { units }]) => units !== 0 && concealed.includes(group)),
  );
  return (
    <Card>
      <CardContent className="flex flex-col gap-3">
        <div className="list-bleed -mt-2">
          <Row render={<Link to="/net-worth" />}>
            <RowContent>
              <RowTitle className="text-lg font-semibold">{m.nav_networth()}</RowTitle>
              <RowDescription>{m.period_1y()}</RowDescription>
            </RowContent>
            <RowTrailing>
              <Amount value={last} currency={currency} size="title" hidden={hidden} />
              <Amount
                value={change}
                currency={currency}
                size="label"
                signed
                tone={change.units < 0 ? "negative" : "income"}
                hidden={hidden}
              />
            </RowTrailing>
            <IoChevronForward aria-hidden className="-ml-2 size-4 shrink-0 text-faint" />
          </Row>
        </div>
        <Sparkline values={data.values} color={money.income} width="full" height={88} />
      </CardContent>
    </Card>
  );
}
