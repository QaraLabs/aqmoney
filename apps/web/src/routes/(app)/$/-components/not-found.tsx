import { IoCompass } from "react-icons/io5";
import { Link } from "@tanstack/react-router";
import { useEffect } from "react";

import { Page } from "#/components/page.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card } from "#/components/ui/card.tsx";
import {
  Empty,
  EmptyContent,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "#/components/ui/empty.tsx";
import { documentTitle } from "#/lib/document-title.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

// An address the app does not have (a mistyped or outdated link): said in the main zone, with the
// rail and the accounts around it, and a link to the Overview. The URL stays as typed, so Back
// leaves it like any other page.
export function NotFound() {
  useEffect(() => {
    document.title = documentTitle(m.not_found_title());
  }, []);
  return (
    <Page>
      <Card className="flex-1">
        <Empty className="flex-1">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <IoCompass />
            </EmptyMedia>
            <EmptyTitle>{m.not_found_title()}</EmptyTitle>
          </EmptyHeader>
          <EmptyContent>
            <Button render={<Link to="/overview" />} nativeButton={false}>
              {m.not_found_home()}
            </Button>
          </EmptyContent>
        </Empty>
      </Card>
    </Page>
  );
}
