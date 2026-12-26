import {
  BankIcon,
  CreditCardIcon,
  HandCoinsIcon,
  HouseIcon,
  MoneyIcon,
  PiggyBankIcon,
  StarIcon,
  UserIcon,
  WalletIcon,
  type Icon,
} from "@phosphor-icons/react";
import { cn } from "cn";
import { useState } from "react";
import { useSelector } from "@tanstack/react-store";

import { bankLogoUrl, namedBankLogo } from "#/lib/bank-logo.ts";
import { accountIcons, type AccountIcon } from "#/lib/device-preferences.ts";
import type { Account } from "#/shared/api/zenmoney/accounts.ts";

// What marks an account in a compact row, the strip and the pickers: in the 32px slot a chip
// takes, so rows line up whatever the account. An account at a bank ZenMoney has a logo for shows
// that logo (ZenMoney's artwork) bare, at its own shape (a shield, a badge, a round
// mark), 28px so shapes with a round ground of their own and bare ones weigh the same in a column;
// cash defaults to a symbol. A reader can choose their own bank logo or symbol. An account without a
// chosen or automatic logo, or a logo that fails to load, shows the glyph of what it is
// (cash, a card, a bank account, a deposit, a loan, a wallet), bare and in muted ink, as ZenMoney
// draws it; savings a piggy bank, in the same ink. It is decorative: the row's text names the account.

// Logos drawn in near-black with no ground of their own, which vanish on the dark surface: they
// take a fine light outline there (`--logo-halo`, nothing in the light theme). Logos in dark
// navy, grey or brown (15380, 15511, 15626, 15628, 15654, 15749, 4785) read as they are.
const darkLogos = new Set([15371, 15936, 5152]);

const glyphs: Record<string, Icon> = {
  cash: MoneyIcon,
  ccard: CreditCardIcon,
  checking: BankIcon,
  deposit: PiggyBankIcon,
  loan: HandCoinsIcon,
  debt: UserIcon,
  emoney: WalletIcon,
  house: HouseIcon,
  star: StarIcon,
};

function AccountGlyph({
  account,
  type = account?.type ?? "",
  company = account?.company ?? null,
  savings = false,
  icon,
  className,
}: {
  account?: Pick<Account, "id" | "title" | "type" | "company"> | undefined;
  type?: string;
  /** The account's ZenMoney company (bank) id, which picks its logo. */
  company?: number | null;
  savings?: boolean;
  icon?: AccountIcon;
  className?: string;
}) {
  const savedIcon = useSelector(accountIcons.atom, (icons) => account && icons[account.id]);
  const selected = icon ?? savedIcon ?? "auto";
  const bank =
    typeof selected === "number"
      ? selected
      : selected === "auto" && type !== "cash"
        ? (company ?? (account ? namedBankLogo(account.title, type) : null))
        : null;
  const logo = bankLogoUrl(bank);
  // The logo that failed to load, so a different logo for the same row is tried afresh.
  const [failed, setFailed] = useState<string>();
  const defaultGlyph = savings ? PiggyBankIcon : (glyphs[type] ?? WalletIcon);
  const Glyph =
    typeof selected === "string" && selected !== "auto"
      ? (glyphs[selected] ?? defaultGlyph)
      : defaultGlyph;
  return (
    <span
      data-slot="account-glyph"
      aria-hidden
      className={cn(
        "flex size-chip shrink-0 items-center justify-center text-muted-foreground xl:group-data-[density=sidebar]/row:size-5",
        className,
      )}
    >
      {logo !== undefined && logo !== failed ? (
        <img
          src={logo}
          alt=""
          width={24}
          height={24}
          loading="lazy"
          decoding="async"
          draggable={false}
          className={cn(
            "size-6 object-contain xl:group-data-[density=sidebar]/row:size-5",
            bank !== null &&
              darkLogos.has(bank) &&
              "[filter:drop-shadow(0_0_0.5px_var(--logo-halo))_drop-shadow(0_0_0.5px_var(--logo-halo))]",
          )}
          onError={() => setFailed(logo)}
        />
      ) : (
        <Glyph className="size-5 xl:group-data-[density=sidebar]/row:size-5" />
      )}
    </span>
  );
}

export { AccountGlyph };
