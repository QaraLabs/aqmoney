import { IoEye, IoEyeOff, IoKey, IoLockClosed } from "react-icons/io5";
import { useState } from "react";

import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "#/components/ui/input-group.tsx";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

// A field for what nobody should read over the reader's shoulder: dots, until the reader shows it.

type InputProps = Omit<React.ComponentProps<typeof InputGroupInput>, "type">;

function SecretInput({
  icon,
  show,
  hide,
  children,
  ...props
}: InputProps & { icon: React.ReactElement; show: string; hide: string }) {
  const [shown, setShown] = useState(false);
  return (
    <InputGroup>
      <InputGroupAddon>{icon}</InputGroupAddon>
      <InputGroupInput type={shown ? "text" : "password"} spellCheck={false} {...props} />
      <InputGroupAddon align="inline-end" className="gap-0">
        {children}
        <InputGroupButton
          size="icon-sm"
          variant="quiet"
          aria-label={shown ? hide : show}
          aria-pressed={shown}
          onClick={() => setShown((value) => !value)}
        >
          {shown ? <IoEyeOff /> : <IoEye />}
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  );
}

/** A ZenMoney token: signing in with it, and importing a ZenMoney account into an AqMoney one. */
export function ZenMoneyTokenInput(props: InputProps) {
  return (
    <SecretInput
      icon={<IoKey />}
      show={m.connect_token_show()}
      hide={m.connect_token_hide()}
      autoComplete="off"
      placeholder={m.connect_token_placeholder()}
      {...props}
    />
  );
}

/** The key of an AqMoney account. `children` is another way to enter it, beside the eye. */
export function AccountKeyInput(props: InputProps) {
  return (
    <SecretInput
      icon={<IoKey />}
      show={m.account_key_show()}
      hide={m.account_key_hide()}
      // beside the app's own password a password manager would save one over the other
      autoComplete="off"
      autoCapitalize="characters"
      placeholder="XXXX-XXXX-XXXX"
      {...props}
    />
  );
}

/** The password of the app on this device; `autoComplete` tells a password manager the old one from a new one. */
export function PasswordInput(
  props: InputProps & { autoComplete: "current-password" | "new-password" },
) {
  return (
    <SecretInput
      icon={<IoLockClosed />}
      show={m.lock_password_show()}
      hide={m.lock_password_hide()}
      {...props}
    />
  );
}
