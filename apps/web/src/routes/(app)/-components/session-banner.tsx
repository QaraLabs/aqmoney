import {
  ArrowClockwiseIcon,
  CloudSlashIcon,
  FlaskIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react";
import { Link, useLocation } from "@tanstack/react-router";

import { Button } from "#/components/ui/button.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { applyUpdate, useOnline, useUpdateReady } from "#/lib/pwa.ts";
import { useSession, useSignOut } from "#/shared/api/zenmoney/session.ts";
import { m } from "#/shared/i18n/messages.js";

// A slim row above the screen while the session is not an ordinary one, or the app is not as usual:
// a new version waits to be loaded (never swapped in by itself), or the device is offline, when the
// screens show what it saved and a save cannot reach the server. In the demo: the data is
// made up and changes are not kept, and leaving returns to the connect screen. Expired: ZenMoney
// refused the stored token, so the screens show what this device saved, and signing in again
// replaces the token and comes back here. On a phone the note and the button say it in a word
// each, so the row stays one line, and the note keeps the page's 8px gutter itself, since the main
// zone runs to the screen's sides there (Page).
export function SessionBanner() {
  const session = useSession();
  const update = useUpdateReady();
  const online = useOnline();
  if (session === "demo") return <DemoBanner />;
  if (session === "expired") return <ExpiredBanner />;
  if (update) return <UpdateBanner />;
  if (!online) {
    return (
      <Row
        icon={<CloudSlashIcon />}
        note={m.pwa_offline_banner()}
        shortNote={m.pwa_offline_banner_short()}
      />
    );
  }
  return null;
}

function UpdateBanner() {
  return (
    <Row
      icon={<ArrowClockwiseIcon />}
      note={m.pwa_update_banner()}
      shortNote={m.pwa_update_banner_short()}
    >
      <Button variant="ghost" size="sm" onClick={applyUpdate}>
        {m.pwa_update_reload()}
      </Button>
    </Row>
  );
}

function DemoBanner() {
  const leave = useSignOut();
  return (
    <Row icon={<FlaskIcon />} note={m.demo_banner()} shortNote={m.demo_banner_short()}>
      <Button variant="ghost" size="sm" disabled={leave.isPending} onClick={() => leave.mutate()}>
        {leave.isPending && <Spinner data-icon="inline-start" />}
        <span className="max-sm:hidden">{m.demo_leave()}</span>
        <span className="sm:hidden">{m.demo_leave_short()}</span>
      </Button>
    </Row>
  );
}

function ExpiredBanner() {
  const { href } = useLocation();
  return (
    <Row
      icon={<WarningCircleIcon className="text-negative" />}
      note={m.session_expired_banner()}
      shortNote={m.session_expired_banner_short()}
    >
      <Button
        variant="ghost"
        size="sm"
        render={<Link to="/connect" search={{ redirect: href }} />}
        nativeButton={false}
      >
        <span className="max-sm:hidden">{m.session_expired_sign_in()}</span>
        <span className="sm:hidden">{m.session_expired_sign_in_short()}</span>
      </Button>
    </Row>
  );
}

function Row({
  icon,
  note,
  shortNote,
  children,
}: {
  icon: React.ReactElement;
  note: string;
  shortNote: string;
  children?: React.ReactNode;
}) {
  return (
    <div
      role="note"
      className="flex min-h-12 items-center gap-3 rounded-2xl bg-surface py-1.5 pr-1.5 pl-5 type-label font-normal text-foreground max-sm:mx-2 max-sm:min-h-10 max-sm:gap-2 max-sm:py-0.5 max-sm:pl-3.5"
    >
      <span aria-hidden className="flex shrink-0 text-muted-foreground [&_svg]:size-[18px]">
        {icon}
      </span>
      <span className="min-w-0 flex-1 truncate">
        <span className="max-sm:hidden">{note}</span>
        <span className="sm:hidden">{shortNote}</span>
      </span>
      {children}
    </div>
  );
}
