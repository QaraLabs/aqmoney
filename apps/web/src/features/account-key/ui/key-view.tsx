import { lazy, Suspense, useState } from "react";
import { IoDownload, IoQrCode } from "react-icons/io5";

import { CopyButton } from "#/components/copy-button.tsx";
import { Button } from "#/components/ui/button.tsx";
import { downloadFile } from "#/lib/download.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

const KeyCode = lazy(() => import("./key-code.tsx"));

/** An account key to keep or to enter elsewhere: as text, as a file, and as a code for another device's camera. */
export function KeyView({ text }: { text: string }) {
  const [coded, setCoded] = useState(false);
  const [key = "", server] = text.split("@");
  return (
    <div className="flex flex-col gap-3">
      <p
        aria-label={m.account_key()}
        className="rounded-xl bg-muted px-4 py-3 text-center font-mono text-base leading-7 select-all"
      >
        {/* three groups a line; what is selected and copied so is read all the same */}
        {key.match(/.{14}(?=-|$)/g)?.map((line) => (
          <span key={line} className="block">
            {line}
          </span>
        ))}
        {server && <span className="block text-sm break-all">@{server}</span>}
      </p>
      <div className="flex flex-wrap gap-2">
        <CopyButton variant="secondary" text={text} failed={m.account_key_copy_failed()} />
        <Button
          type="button"
          variant="secondary"
          onClick={() =>
            downloadFile(
              "aqmoney-account-key.txt",
              `${m.account_key()}\n\n${text}\n\n${m.account_key_warning()}\n`,
              "text/plain;charset=utf-8",
            )
          }
        >
          <IoDownload data-icon="inline-start" />
          {m.key_save()}
        </Button>
        <Button
          type="button"
          variant="secondary"
          aria-expanded={coded}
          onClick={() => setCoded((shown) => !shown)}
        >
          <IoQrCode data-icon="inline-start" />
          {m.account_key_code()}
        </Button>
      </div>
      {coded && (
        <Suspense fallback={null}>
          <KeyCode text={text} />
        </Suspense>
      )}
    </div>
  );
}
