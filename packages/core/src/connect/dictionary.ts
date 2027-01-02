// The currencies and countries an AqMoney server knows, for a new account that has nothing in it yet.
import { useQuery } from "@tanstack/react-query";
import { z } from "zod/mini";

import { refusals } from "#/shared/api/aqmoney/account.ts";
import { openApi } from "#/shared/api/aqmoney/source.ts";
import { countrySchema, instrumentSchema } from "#/shared/api/zenmoney/schema.ts";
import type { Country, Instrument } from "#/shared/api/zenmoney/schema.ts";
import type { SignIn } from "#/shared/api/zenmoney/storage.ts";
import type { Locale } from "#/shared/i18n/runtime.js";

export interface Dictionary {
  readonly instruments: ReadonlyMap<number, Instrument>;
  readonly countries: ReadonlyArray<Country>;
}

const answerSchema = z.object({
  rows: z.object({ instrument: z.array(instrumentSchema), country: z.array(countrySchema) }),
});

export function useDictionary(signIn: Required<SignIn>) {
  return useQuery({
    queryKey: ["aqmoney", "dictionary", signIn.server],
    queryFn: (): Promise<Dictionary> =>
      refusals(async () => {
        const { api } = await openApi(signIn);
        const { rows } = answerSchema.parse(await api.dictionary(undefined));
        return {
          instruments: new Map(rows.instrument.map((row) => [row.id, row])),
          countries: rows.country,
        };
      }),
    staleTime: Infinity,
  });
}

const BY_LOCALE: Record<Locale, string> = { en: "USD", ru: "RUB", kk: "KZT" };

/** The main currency to offer first: of the country in the device's `languages`, else of the app's language. */
export function firstCurrency(
  { countries, instruments }: Dictionary,
  locale: Locale,
  languages: ReadonlyArray<string>,
): number {
  for (const language of languages) {
    const region = /-([a-z]{2})(?:-|$)/i.exec(language)?.[1]?.toLowerCase();
    const country = countries.find(({ domain }) => domain === region);
    if (region !== undefined && country && instruments.has(country.currency)) {
      return country.currency;
    }
  }
  const all = [...instruments.values()];
  return (all.find(({ shortTitle }) => shortTitle === BY_LOCALE[locale]) ?? all[0])?.id ?? 0;
}
