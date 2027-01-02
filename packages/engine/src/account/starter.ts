import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";

import * as Documents from "../sync/Documents.ts";
import type * as Entities from "../sync/entities.ts";
import * as Sync from "../sync/Sync.ts";

type Language = "en" | "ru" | "kk";
type Title = Record<Language, string>;

interface Category {
  readonly title: Title;
  readonly income: boolean;
  readonly outcome: boolean;
  readonly children?: ReadonlyArray<Title>;
}

// Our own starter set: ZenMoney's list for a new account is not recorded.
const starterCategories: ReadonlyArray<Category> = [
  { title: { en: "Groceries", ru: "Продукты", kk: "Азық-түлік" }, income: false, outcome: true },
  {
    title: { en: "Cafés and restaurants", ru: "Кафе и рестораны", kk: "Кафелер мен мейрамханалар" },
    income: false,
    outcome: true,
  },
  {
    title: { en: "Transport", ru: "Транспорт", kk: "Көлік" },
    income: false,
    outcome: true,
    children: [
      { en: "Taxi", ru: "Такси", kk: "Такси" },
      { en: "Public transport", ru: "Общественный транспорт", kk: "Қоғамдық көлік" },
      { en: "Fuel", ru: "Топливо", kk: "Жанармай" },
    ],
  },
  {
    title: { en: "Home", ru: "Дом", kk: "Үй" },
    income: false,
    outcome: true,
    children: [
      { en: "Rent", ru: "Аренда", kk: "Жалдау ақысы" },
      { en: "Utilities", ru: "Коммунальные платежи", kk: "Коммуналдық төлемдер" },
      { en: "Repairs", ru: "Ремонт", kk: "Жөндеу" },
    ],
  },
  {
    title: { en: "Phone and internet", ru: "Связь и интернет", kk: "Байланыс және интернет" },
    income: false,
    outcome: true,
  },
  { title: { en: "Health", ru: "Здоровье", kk: "Денсаулық" }, income: false, outcome: true },
  {
    title: { en: "Clothing and shoes", ru: "Одежда и обувь", kk: "Киім мен аяқкиім" },
    income: false,
    outcome: true,
  },
  {
    title: { en: "Entertainment", ru: "Развлечения", kk: "Ойын-сауық" },
    income: false,
    outcome: true,
  },
  {
    title: { en: "Subscriptions", ru: "Подписки", kk: "Жазылымдар" },
    income: false,
    outcome: true,
  },
  { title: { en: "Education", ru: "Образование", kk: "Білім" }, income: false, outcome: true },
  { title: { en: "Travel", ru: "Путешествия", kk: "Саяхат" }, income: false, outcome: true },
  { title: { en: "Gifts", ru: "Подарки", kk: "Сыйлықтар" }, income: true, outcome: true },
  { title: { en: "Salary", ru: "Зарплата", kk: "Жалақы" }, income: true, outcome: false },
  {
    title: { en: "Side jobs", ru: "Подработка", kk: "Қосымша жұмыс" },
    income: true,
    outcome: false,
  },
  {
    title: { en: "Interest and cashback", ru: "Проценты и кешбэк", kk: "Пайыздар мен кешбэк" },
    income: true,
    outcome: false,
  },
];

/** The first push of a new user, as a client would send it. */
const starterData = (
  user: number,
  currency: number,
  now: number,
  language: Language,
  randomUUID: () => string,
) => {
  const debt = {
    id: randomUUID(),
    user,
    role: null,
    private: false,
    changed: now,
    instrument: currency,
    title: { en: "Debts", ru: "Долги", kk: "Қарыздар" }[language],
    startBalance: 0,
    balance: 0,
    type: "debt",
    company: null,
    enableSMS: false,
    syncID: null,
    archive: false,
    inBalance: false,
    creditLimit: 0,
    enableCorrection: true,
    savings: null,
    balanceCorrectionType: "request",
  };
  const tag = (category: Category, title: Title, parent: string | null) => ({
    id: randomUUID(),
    changed: now,
    user,
    title: title[language],
    parent,
    showIncome: category.income,
    showOutcome: category.outcome,
    budgetIncome: category.income,
    budgetOutcome: category.outcome,
    required: null,
    icon: null,
    picture: null,
    color: null,
    archive: false,
    staticId: null,
  });
  const tags = starterCategories.flatMap((category) => {
    const top = tag(category, category.title, null);
    return [top, ...(category.children ?? []).map((title) => tag(category, title, top.id))];
  });
  return { account: [debt], tag: tags };
};

/** The device supplies a UUID generator on runtimes without Web Crypto. */
export const starter = Effect.fn("account.starter")(function* ({
  id,
  currency,
  country = null,
  countryCode = null,
  language,
  randomUUID = () => globalThis.crypto.randomUUID(),
}: {
  readonly id: number;
  readonly currency: number;
  readonly country?: number | null;
  readonly countryCode?: string | null;
  readonly language: Language;
  readonly randomUUID?: () => string;
}) {
  const documents = yield* Documents.Documents;
  const sync = yield* Sync.Sync;
  const now = Math.floor((yield* Clock.currentTimeMillis) / 1000);
  const user = {
    id,
    country,
    login: null,
    parent: null,
    countryCode,
    email: null,
    changed: now,
    currency,
    paidTill: 0,
    monthStartDay: 1,
    isForecastEnabled: true,
    planBalanceMode: "balance",
    planSettings: "[]",
    subscription: null,
    subscriptionRenewalDate: null,
  } satisfies Entities.User;
  const data = starterData(id, currency, now, language, randomUUID);
  yield* documents.transaction(
    Effect.gen(function* () {
      yield* documents.put(id, "user", String(id), now, user);
      yield* sync.push(id, data);
    }),
  );
  return { user: id, space: id };
});
