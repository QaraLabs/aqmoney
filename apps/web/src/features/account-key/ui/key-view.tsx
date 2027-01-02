import { useMutation } from "@tanstack/react-query";
import { IoDownload } from "react-icons/io5";

import { CopyButton } from "#/components/copy-button.tsx";
import { Button } from "#/components/ui/button.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { keyLink } from "@aqmoney/core/connect/account-key.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { keyLines, saveKeyPicture } from "../lib/key-picture.ts";
import { KeyCode } from "./key-code.tsx";

/**
 * An account key: a code that any camera opens the account with, its text, and a picture of both to keep. One that is
 * `given` to someone else is a link to send them.
 */
export function KeyView({
  text,
  given = false,
  onSaved,
}: {
  text: string;
  given?: boolean;
  onSaved?: () => void;
}) {
  const link = keyLink(text, location.origin);
  const save = useMutation({
    mutationFn: () => saveKeyPicture(text),
    networkMode: "always",
    onSuccess: onSaved,
    onError: (error) => {
      // or the reader closed the phone's own sheet
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        toast.add({ title: m.key_save_failed(), type: "error" });
      }
    },
  });
  return (
    <div className="flex flex-col gap-4">
      <KeyCode text={link} />
      <p
        aria-label={m.account_key()}
        className="text-center font-mono text-sm leading-6 break-all select-all"
      >
        {/* what is selected and copied so is read all the same */}
        {keyLines(text).map((line) => (
          <span key={line} className="block">
            {line}
          </span>
        ))}
      </p>
      {given ? (
        <CopyButton
          size="lg"
          text={link}
          label={m.key_copy_link()}
          failed={m.key_copy_link_failed()}
        />
      ) : (
        <div className="flex flex-col gap-3">
          <Button size="lg" onClick={() => save.mutate()}>
            <IoDownload data-icon="inline-start" />
            {m.key_save()}
          </Button>
          <CopyButton
            variant="outline"
            size="lg"
            text={text}
            label={m.key_copy()}
            failed={m.account_key_copy_failed()}
          />
        </div>
      )}
    </div>
  );
}
