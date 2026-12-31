import { useSelector } from "@tanstack/react-store";
import { Image } from "expo-image";
import { useState } from "react";
import { View } from "react-native";
import type { StyleProp, ViewStyle } from "react-native";

import type { Ledger } from "@aqmoney/core/hooks/use-ledger.ts";
import { categoryGlyphName } from "@aqmoney/core/lib/category-icon.ts";
import { categoryColor } from "@aqmoney/core/lib/category.ts";
import { accountIcons } from "@aqmoney/core/lib/device-preferences.ts";
import { movementTone } from "@aqmoney/core/lib/ledger.ts";
import type { Movement } from "@aqmoney/core/lib/ledger.ts";
import type { Account } from "@aqmoney/core/shared/api/zenmoney/accounts.ts";
import type { Tag } from "@aqmoney/core/shared/api/zenmoney/tags.ts";

import { bankLogo, darkLogos, namedBank } from "#/lib/bank-logo.ts";
import { cssColor, useTheme } from "#/lib/theme.ts";

import { Icon } from "./icon.tsx";
import type { IconName } from "./icon.tsx";
import { AppText } from "./text.tsx";

// What marks a category, an account and a payee. All decorative: the text beside them names what they stand for.

/** A filled glyph, or an initial, on a disc of its colour. */
export function Chip({
  color,
  ink,
  icon,
  initial,
  size = 40,
  style,
}: {
  color: string;
  ink: string;
  icon?: IconName | undefined;
  initial?: string;
  size?: number;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      accessibilityElementsHidden
      style={[
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color,
          alignItems: "center",
          justifyContent: "center",
        },
        style,
      ]}
    >
      {icon ? (
        <Icon name={icon} size={size / 2} color={ink} />
      ) : (
        <AppText
          allowFontScaling={false}
          weight="semibold"
          style={{ color: ink, fontSize: size * 0.4, lineHeight: size * 0.5 }}
        >
          {initial}
        </AppText>
      )}
    </View>
  );
}

export function CategoryChip({
  tag,
  ledger,
  label = tag.title,
  size,
  quiet,
}: {
  tag: Tag;
  ledger: Pick<Ledger, "tagsById">;
  label?: string;
  size?: number;
  /** On grey, with the glyph in this, until it is chosen. */
  quiet?: "text" | "muted" | undefined;
}) {
  const theme = useTheme();
  return (
    <Chip
      size={size}
      color={quiet ? theme.raised : cssColor(categoryColor(tag, ledger.tagsById), theme)}
      ink={quiet ? theme[quiet] : theme.surface}
      icon={categoryGlyphName(tag, ledger.tagsById)}
      initial={label.trim().charAt(0).toLocaleUpperCase()}
    />
  );
}

/** What stands in front of a transaction (DESIGN.md, Color). */
export function MovementChip({
  movement,
  category,
  ledger,
  size,
}: {
  movement: Movement;
  category: Tag | undefined;
  ledger: Pick<Ledger, "tagsById">;
  size?: number;
}) {
  const theme = useTheme();
  const icon: IconName | undefined =
    movement === "to-savings"
      ? "piggy-bank"
      : movement === "transfer" || movement === "from-savings"
        ? "swap"
        : movement === "debt"
          ? "hand-coins"
          : category
            ? categoryGlyphName(category, ledger.tagsById)
            : movement === "income"
              ? "arrow-down"
              : "receipt";
  if (category && (movement === "income" || movement === "expense")) {
    return <CategoryChip tag={category} ledger={ledger} size={size} />;
  }
  const tone = movementTone[movement];
  return tone === "plain" || tone === "transfer" ? (
    <Chip size={size} color={theme.selected} ink={theme.text} icon={icon} />
  ) : (
    <Chip size={size} color={theme[tone]} ink={theme.surface} icon={icon} />
  );
}

const accountGlyphs = new Map<string, IconName>([
  ["cash", "cash"],
  ["ccard", "card"],
  ["checking", "business"],
  ["deposit", "piggy-bank"],
  ["loan", "hand-coins"],
  ["debt", "person"],
  ["emoney", "wallet"],
  ["house", "home"],
  ["star", "star"],
]);

export function AccountGlyph({
  account,
  type = account?.type ?? "",
  savings = account?.savings ?? false,
  size = 32,
}: {
  account?: Pick<Account, "id" | "title" | "type" | "company" | "savings"> | undefined;
  type?: string;
  savings?: boolean | null;
  size?: number;
}) {
  const picked = useSelector(accountIcons.atom, (icons) => account && icons[account.id]) ?? "auto";
  const bank =
    typeof picked === "number"
      ? picked
      : picked === "auto" && type !== "cash" && account
        ? (account.company ?? namedBank(account.title, type))
        : null;
  const automatic = savings ? "deposit" : type;
  const glyph =
    accountGlyphs.get(typeof picked === "string" && picked !== "auto" ? picked : automatic) ??
    "wallet";
  return <BankGlyph company={bank} icon={glyph} size={size} />;
}

/** A bank's logo, or an icon where there is none. */
export function BankGlyph({
  company: bank,
  icon = "business",
  size = 32,
}: {
  company: number | null;
  icon?: IconName;
  size?: number;
}) {
  const theme = useTheme();
  const logo = bankLogo(bank);
  return (
    <View
      accessibilityElementsHidden
      style={{
        width: size,
        height: size,
        alignItems: "center",
        justifyContent: "center",
        ...(theme.dark &&
          bank !== null &&
          darkLogos.has(bank) && { backgroundColor: theme.text, borderRadius: size / 2 }),
      }}
    >
      {logo === undefined ? (
        <Icon name={icon} size={size * 0.72} color={theme.muted} />
      ) : (
        <Image
          source={logo}
          contentFit="contain"
          style={{ width: size * 0.9, height: size * 0.9 }}
        />
      )}
    </View>
  );
}

// A payee's logo is its website's icon from Google's favicon service (AGENTS.md, Privacy): the request carries that
// domain and nothing else.
const logoUrl = (domain: string) =>
  `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`;

/** Domains that gave no icon in this run, so a list scrolled back does not ask again. */
const missing = new Set<string>();

export function PayeeGlyph({
  domain,
  person = false,
  size = 28,
}: {
  domain: string | null | undefined;
  person?: boolean;
  size?: number;
}) {
  const theme = useTheme();
  const [loaded, setLoaded] = useState<string>();
  const [, retry] = useState(0);
  const wanted = domain && !missing.has(domain) ? domain : undefined;
  const fail = (failed: string) => {
    missing.add(failed);
    retry((n) => n + 1);
  };
  return (
    <View
      accessibilityElementsHidden
      style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}
    >
      {(!wanted || loaded !== wanted) && (
        <Icon name={person ? "person" : "storefront"} size={size * 0.72} color={theme.muted} />
      )}
      {wanted && (
        <Image
          source={logoUrl(wanted)}
          // Google's cache headers would leave a list of shops on the disk; keep them for this run
          cachePolicy="memory"
          contentFit="contain"
          style={{
            position: "absolute",
            width: size,
            height: size,
            borderRadius: size * 0.22,
            opacity: loaded === wanted ? 1 : 0,
          }}
          // for a site with no icon Google answers a 16px globe, whatever size is asked
          onLoad={({ source }) => (source.width <= 16 ? fail(wanted) : setLoaded(wanted))}
          onError={() => fail(wanted)}
        />
      )}
    </View>
  );
}
