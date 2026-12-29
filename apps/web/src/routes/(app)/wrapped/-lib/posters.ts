import type { WrappedCard } from "./wrapped.ts";

// The colours of Year Wrapped (DESIGN.md, Year Wrapped): each card fills the screen with a ground of
// its own, the same in both themes, with one ink and one accent for what the card is about. The board
// at the end is made of the same grounds, on screen and in the saved picture.

export interface Poster {
  readonly ground: string;
  readonly ink: string;
  readonly accent: string;
}

export const POSTERS = {
  cover: { ground: "#e9b949", ink: "#17130a", accent: "#8a2f12" },
  kept: { ground: "#12291f", ink: "#f3efe4", accent: "#86e3b0" },
  over: { ground: "#3b100d", ink: "#f8ece2", accent: "#ff9d86" },
  bloom: { ground: "#33173d", ink: "#f8eef4", accent: "#e9b949" },
  category: { ground: "#fbf2e2", ink: "#17130f", accent: "#b3441c" },
  payee: { ground: "#1f3fc4", ink: "#f6f5ff", accent: "#ffd460" },
  purchase: { ground: "#a62c1d", ink: "#fcf0e4", accent: "#ffd9a0" },
  months: { ground: "#131318", ink: "#f2efe8", accent: "#e9b949" },
  habits: { ground: "#0b4f55", ink: "#ecf8f5", accent: "#ff9f7a" },
  worth: { ground: "#dfe5f6", ink: "#12152b", accent: "#4a2bb0" },
  summary: { ground: "#f4c7b5", ink: "#24120c", accent: "#a62c1d" },
} satisfies Record<string, Poster>;

export function posterOf(card: WrappedCard): Poster {
  if (card.kind === "total") {
    return card.kept.units < 0 ? POSTERS.over : POSTERS.kept;
  }
  return POSTERS[card.kind];
}

/** The app's colour roles on a poster, so its buttons, text and amounts take the poster's colours. */
export function posterStyle({
  ground,
  ink,
  accent,
}: Poster): React.CSSProperties & Record<`--${string}`, string> {
  // over a picture a control still needs its own ground, so nothing here is see-through
  const wash = (share: number) => `color-mix(in oklab, ${ink} ${share}%, ${ground})`;
  return {
    "--background": ground,
    "--foreground": ink,
    "--muted-foreground": wash(72),
    "--primary": ink,
    "--primary-foreground": ground,
    "--secondary": wash(14),
    "--secondary-foreground": ink,
    "--accent": wash(12),
    "--input": wash(24),
    "--ring": ink,
    "--poster-accent": accent,
  };
}
