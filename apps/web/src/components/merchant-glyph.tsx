import { IoPerson, IoStorefront } from "react-icons/io5";
import { cn } from "cn";
import { useState } from "react";

// A payee's logo. ZenMoney keeps no artwork for a payee, so the logo is its website's icon from
// Google's favicon service, for the website its bank wording names (`lib/merchant-usage.ts`).
// The request carries that domain and nothing else: no account, no amount, no referrer. A payee
// with no website named, or one Google has no icon for, shows what stands in for it.

const SIZE = 64;

const logoUrl = (domain: string) =>
  `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=${SIZE}`;

// Domains that gave no icon this session, so a list scrolled back does not ask for them again.
const missing = new Set<string>();

/** The logo of `domain` filling its box, or `children` until it loads and when there is none. */
function MerchantLogo({
  domain,
  className,
  children,
}: {
  domain: string | null | undefined;
  className?: string;
  children: React.ReactNode;
}) {
  // The domain whose logo has loaded, so another payee in the same row starts from its fallback.
  const [loaded, setLoaded] = useState<string>();
  const [failed, setFailed] = useState<string>();
  const wanted = domain && domain !== failed && !missing.has(domain) ? domain : undefined;
  const shown = wanted !== undefined && loaded === wanted;
  const fail = (domain: string) => {
    missing.add(domain);
    setFailed(domain);
  };
  return (
    <span
      data-slot="merchant-logo"
      aria-hidden
      className={cn("relative inline-flex shrink-0 items-center justify-center", className)}
    >
      {!shown && children}
      {wanted !== undefined && (
        <img
          key={wanted}
          src={logoUrl(wanted)}
          alt=""
          decoding="async"
          draggable={false}
          referrerPolicy="no-referrer"
          className={cn(
            "size-full rounded-[22%] object-contain",
            !shown && "absolute inset-0 opacity-0",
          )}
          onLoad={(event) => {
            // for a site it has no icon for, Google answers with a 16px globe whatever size is asked
            if (event.currentTarget.naturalWidth <= 16) {
              fail(wanted);
            } else {
              setLoaded(wanted);
            }
          }}
          onError={() => fail(wanted)}
        />
      )}
    </span>
  );
}

// What marks a payee in a picker, in the 24px slot an account's mark takes (`AccountGlyph`): its
// logo at 24px, else a glyph in muted ink, a shop or, for someone owed, a person. Decorative: the
// row's text names the payee.
function MerchantGlyph({
  domain,
  person = false,
  className,
}: {
  domain: string | null | undefined;
  person?: boolean;
  className?: string;
}) {
  const Glyph = person ? IoPerson : IoStorefront;
  return (
    <span
      data-slot="merchant-glyph"
      aria-hidden
      className={cn(
        "flex size-chip shrink-0 items-center justify-center text-muted-foreground",
        className,
      )}
    >
      <MerchantLogo domain={domain} className="size-6">
        <Glyph className="size-5" />
      </MerchantLogo>
    </span>
  );
}

export { MerchantGlyph, MerchantLogo };
