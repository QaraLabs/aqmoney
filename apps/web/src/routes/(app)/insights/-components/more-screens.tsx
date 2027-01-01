import { Link } from "@tanstack/react-router";
import { IoChevronForward, IoSparkles } from "react-icons/io5";

import { Row, RowContent, RowTitle } from "#/components/row.tsx";
import { CardLines } from "#/components/ui/card.tsx";
import { useScreens, wrappedLink } from "#/hooks/use-screens.ts";
import { LAB_SCREENS } from "@aqmoney/core/lib/layout.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

/** The screens a phone's bar has no room for. */
const ELSEWHERE = new Set(["analytics", "networth", "schedule", ...LAB_SCREENS]);

/** At the end of Insights, the way to them. */
export function MoreScreens() {
  const screens = useScreens().filter(({ id }) => ELSEWHERE.has(id));
  const wrapped = wrappedLink();
  const links = [
    ...screens.map(({ id, icon, label, link }) => ({
      id,
      icon,
      label,
      render: <Link {...link} />,
    })),
    ...(wrapped
      ? [
          {
            id: "wrapped",
            icon: IoSparkles,
            label: wrapped.label,
            render: <Link to="/wrapped" search={wrapped.search} />,
          },
        ]
      : []),
  ];
  return (
    <CardLines
      role="navigation"
      aria-label={m.nav_more()}
      className="[--line-from:--spacing(13.5)]"
    >
      {links.map(({ id, icon: Icon, label, render }) => (
        <Row key={id} className="min-h-12.5 gap-3.5 rounded-none px-4" render={render}>
          <Icon aria-hidden className="size-6 shrink-0 p-0.5" />
          <RowContent>
            <RowTitle>{label}</RowTitle>
          </RowContent>
          <IoChevronForward aria-hidden className="size-4 shrink-0 text-faint" />
        </Row>
      ))}
    </CardLines>
  );
}
