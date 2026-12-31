import { Link } from "@tanstack/react-router";
import { IoChevronForward, IoSparkles } from "react-icons/io5";

import { Row, RowContent, RowTitle } from "#/components/row.tsx";
import { Card, CardContent } from "#/components/ui/card.tsx";
import { useScreens, wrappedLink } from "#/hooks/use-screens.ts";
import { LABS } from "@aqmoney/core/lib/layout.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

/** The screens a phone's bar has no room for. */
const ELSEWHERE = new Set(["networth", "schedule", ...LABS]);

/** At the end of a phone's Breakdown, the way to them. */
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
    <Card role="navigation" aria-label={m.nav_more()}>
      <CardContent className="list-bleed -my-3 flex flex-col">
        {links.map(({ id, icon: Icon, label, render }) => (
          <Row key={id} density="compact" className="min-h-13" render={render}>
            <Icon aria-hidden className="size-5 shrink-0 text-muted-foreground" />
            <RowContent>
              <RowTitle>{label}</RowTitle>
            </RowContent>
            <IoChevronForward aria-hidden className="size-4 shrink-0 text-faint" />
          </Row>
        ))}
      </CardContent>
    </Card>
  );
}
