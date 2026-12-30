import Svg, { Path } from "react-native-svg";

import { useTheme } from "#/lib/theme.ts";

/** The tört qulaq mark (DESIGN.md, Logo): two petals in the logo's gold, two in the text's colour. */
export function Logo({ size }: { size: number }) {
  const theme = useTheme();
  return (
    <Svg width={size} height={size} viewBox="16 16 68 68" accessibilityElementsHidden>
      <Path
        fill={theme.brand}
        d="M46 46H31A15 15 0 0 1 16 31A15 15 0 0 1 31 16A15 15 0 0 1 46 31ZM54 54H69A15 15 0 0 1 84 69A15 15 0 0 1 69 84A15 15 0 0 1 54 69Z"
      />
      <Path
        fill={theme.text}
        d="M54 46V31A15 15 0 0 1 69 16A15 15 0 0 1 84 31A15 15 0 0 1 69 46ZM46 54V69A15 15 0 0 1 31 84A15 15 0 0 1 16 69A15 15 0 0 1 31 54Z"
      />
    </Svg>
  );
}
