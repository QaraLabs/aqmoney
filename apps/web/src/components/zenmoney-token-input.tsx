import { EyeIcon, EyeSlashIcon, KeyIcon } from "@phosphor-icons/react";
import { useState } from "react";

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "#/components/ui/input-group.tsx";
import { m } from "#/shared/i18n/messages.js";

// A ZenMoney token field, hidden as a password until the reader shows it: signing in with the
// token, and importing a ZenMoney account into a new AqMoney one.
export function ZenMoneyTokenInput(
  props: Omit<React.ComponentProps<typeof InputGroupInput>, "type">,
) {
  const [shown, setShown] = useState(false);
  return (
    <InputGroup>
      <InputGroupAddon>
        <KeyIcon />
      </InputGroupAddon>
      <InputGroupInput
        type={shown ? "text" : "password"}
        autoComplete="off"
        spellCheck={false}
        placeholder={m.connect_token_placeholder()}
        {...props}
      />
      <InputGroupAddon align="inline-end">
        <InputGroupButton
          size="icon-sm"
          variant="quiet"
          aria-label={shown ? m.connect_token_hide() : m.connect_token_show()}
          aria-pressed={shown}
          onClick={() => setShown((value) => !value)}
        >
          {shown ? <EyeSlashIcon /> : <EyeIcon />}
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  );
}
