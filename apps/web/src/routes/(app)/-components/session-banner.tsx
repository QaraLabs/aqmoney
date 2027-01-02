import { IoAlertCircle, IoCloudOffline, IoFlask, IoRefresh } from "react-icons/io5";
import { Link, useLocation } from "@tanstack/react-router";
import { cn } from "cn";

import { Button } from "#/components/ui/button.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { applyUpdate, useOnline, useUpdateReady } from "#/lib/pwa.ts";
import { useBackend, useSession, useSignOut } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

// A slim row above the screen while the session is not an ordinary one, or the app is not as usual:
// an edit postponed a reload into a new version, or the device is offline, when the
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
  if (update) {
    return <UpdateBanner />;
  }
  if (session === "demo") {
    return <DemoBanner />;
  }
  if (session === "expired") {
    return <ExpiredBanner />;
  }
  if (!online) {
    return (
      <Row
        icon={<IoCloudOffline />}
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
      // A modal traps focus and intercepts clicks. Offer reload once the editor is closed.
      className="in-[body:has(:is([role=dialog],[role=alertdialog])[data-open])]:hidden"
      icon={<IoRefresh />}
      note={m.pwa_update_banner()}
      shortNote={m.pwa_update_banner_short()}
    >
      <Button type="button" variant="ghost" size="sm" onClick={applyUpdate}>
        {m.pwa_update_reload()}
      </Button>
    </Row>
  );
}

function DemoBanner() {
  const leave = useSignOut();
  return (
    <Row icon={<IoFlask />} note={m.demo_banner()} shortNote={m.demo_banner_short()}>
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
  const backend = useBackend();
  return (
    <Row
      icon={<IoAlertCircle className="text-negative" />}
      note={m.session_expired_banner()}
      shortNote={m.session_expired_banner_short()}
    >
      <Button
        variant="ghost"
        size="sm"
        render={
          <Link
            to="/connect"
            search={{ redirect: href, backend: backend === "zenmoney" ? backend : undefined }}
          />
        }
        nativeButton={false}
      >
        <span className="max-sm:hidden">{m.session_expired_sign_in()}</span>
        <span className="sm:hidden">{m.session_expired_sign_in_short()}</span>
      </Button>
    </Row>
  );
}

function Row({
  className,
  icon,
  note,
  shortNote,
  children,
}: {
  className?: string;
  icon: React.ReactElement;
  note: string;
  shortNote: string;
  children?: React.ReactNode;
}) {
  return (
    <div
      role="note"
      className={cn(
        "flex min-h-12 items-center gap-3 py-1.5 pr-3 pl-4 type-label font-normal text-foreground sm:rounded-panel sm:bg-surface glass:sm:mx-2 glass:sm:mt-2 glass:sm:rounded-full glass:sm:material max-sm:min-h-10 max-sm:gap-2 max-sm:py-0.5 max-sm:pr-2 max-sm:pl-4",
        className,
      )}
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
