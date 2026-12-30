import { useSelector } from "@tanstack/react-store";

import { localeAtom } from "@aqmoney/core/lib/locale.ts";

/** The language in use. A component with messages reads it, so a change of language draws it again. */
export const useLocale = () => useSelector(localeAtom);
