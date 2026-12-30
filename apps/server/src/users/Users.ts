import { randomUUID } from "node:crypto";

import { eq, sql } from "drizzle-orm";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";

import type { AuthUser } from "../auth/Auth.ts";
import * as Dictionary from "../dictionary/Dictionary.ts";
import * as Database from "../persistence/Database.ts";
import { zenUsers } from "../persistence/schema/users.ts";
import type { Caller } from "../sync/access.ts";
import * as Documents from "../sync/Documents.ts";
import { User } from "../sync/entities.ts";
import * as Json from "../json/Json.ts";
import * as Sync from "../sync/Sync.ts";

/**
 * The user's main currency has no instrument: no exchange rate was ever stored for it, so there
 * is nothing their accounts could refer to.
 */
export class CurrencyUnavailable extends Schema.TaggedError<CurrencyUnavailable>()(
  "CurrencyUnavailable",
  { code: Schema.String },
) {
  override get message(): string {
    return `No instrument for currency ${this.code}`;
  }
}

/** The first user id handed out; ZenMoney's ids are of this size. */
const firstId = 1_000_001;

/** The id a new ZenMoney user gets: the next after the largest, and at least `firstId`. */
export const nextUserId = sql`(SELECT max(coalesce(max(${zenUsers.id}), 0) + 1, ${firstId}) FROM ${zenUsers})`;

/** The ZenMoney users of the people who sign in. */
export class Users extends Context.Service<
  Users,
  {
    /**
     * The ZenMoney user of a better-auth user and the space they work in: their own, or their main
     * user's for a member (users/Members.ts). The first call for someone who is no member creates
     * the ZenMoney user in the person's main currency, with what a new ZenMoney account starts
     * with: the debt account and a starter set of categories.
     */
    readonly ensure: (
      authUser: AuthUser,
    ) => Effect.Effect<Caller, CurrencyUnavailable | Database.DatabaseError>;
  }
>()("aqmoney/server/users/Users") {}

interface Category {
  readonly title: string;
  readonly income: boolean;
  readonly outcome: boolean;
  readonly children?: ReadonlyArray<string>;
}

// Our own starter set: ZenMoney's list for a new account is not recorded.
const starterCategories: ReadonlyArray<Category> = [
  { title: "Продукты", income: false, outcome: true },
  { title: "Кафе и рестораны", income: false, outcome: true },
  {
    title: "Транспорт",
    income: false,
    outcome: true,
    children: ["Такси", "Общественный транспорт", "Топливо"],
  },
  {
    title: "Дом",
    income: false,
    outcome: true,
    children: ["Аренда", "Коммунальные платежи", "Ремонт"],
  },
  { title: "Связь и интернет", income: false, outcome: true },
  { title: "Здоровье", income: false, outcome: true },
  { title: "Одежда и обувь", income: false, outcome: true },
  { title: "Развлечения", income: false, outcome: true },
  { title: "Подписки", income: false, outcome: true },
  { title: "Образование", income: false, outcome: true },
  { title: "Путешествия", income: false, outcome: true },
  { title: "Подарки", income: true, outcome: true },
  { title: "Зарплата", income: true, outcome: false },
  { title: "Подработка", income: true, outcome: false },
  { title: "Проценты и кешбэк", income: true, outcome: false },
];

/** The first push of a new user, as a client would send it. */
const starterData = (user: number, currency: number, now: number) => {
  // The debt account every recorded ZenMoney account has, under the title the recordings show.
  const debt = {
    id: randomUUID(),
    user,
    role: null,
    private: false,
    changed: now,
    instrument: currency,
    title: "Долги",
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
  const tag = (category: Category, title: string, parent: string | null) => ({
    id: randomUUID(),
    changed: now,
    user,
    title,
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

const encodeUser = Schema.encodeEffect(User);

const maxCachedUsers = 4096;

const make = Effect.gen(function* () {
  const db = yield* Database.Database;
  const dataVersion = yield* Database.DataVersion;
  const documents = yield* Documents.Documents;
  const dictionary = yield* Dictionary.Dictionary;
  const sync = yield* Sync.Sync;

  // `auth_user_id -> { user, space }` never changes for a live zen_users row; a removed member's
  // auth login is deleted too, so it can never authenticate again.
  const callers = new Map<string, Caller>();
  let lastDataVersion = yield* dataVersion.current;

  const syncDataVersion = Effect.map(dataVersion.current, (current) => {
    if (current !== lastDataVersion) {
      lastDataVersion = current;
      callers.clear();
    }
  });

  const remember = (authUserId: string, caller: Caller): Caller => {
    if (callers.size >= maxCachedUsers && !callers.has(authUserId)) {
      const oldest = callers.keys().next().value;
      if (oldest !== undefined) {
        callers.delete(oldest);
      }
    }
    callers.set(authUserId, caller);
    return caller;
  };

  const find = (authUserId: string) =>
    db
      .select({ id: zenUsers.id, parent: zenUsers.parent })
      .from(zenUsers)
      .where(eq(zenUsers.authUserId, authUserId))
      .pipe(
        Effect.map((rows): Caller | undefined => {
          const row = rows[0];
          return row === undefined ? undefined : { user: row.id, space: row.parent ?? row.id };
        }),
        Database.failed("look a user up"),
      );

  const create = Effect.fn("Users.create")(function* (authUser: AuthUser) {
    // Two first requests of one person run one after the other here; the second finds the first's.
    const existing = yield* find(authUser.id);
    if (existing !== undefined) {
      return existing;
    }
    // Sign-up refuses such a currency too (auth/Auth.ts); this is for a database whose
    // instruments were removed since.
    const currency = yield* dictionary.instrumentId(authUser.currency);
    if (currency === undefined) {
      return yield* new CurrencyUnavailable({ code: authUser.currency });
    }
    const [row] = yield* db
      .insert(zenUsers)
      .values({
        id: nextUserId,
        authUserId: authUser.id,
      })
      .returning({ id: zenUsers.id })
      .pipe(Database.failed("create a user"));
    if (row === undefined) {
      return yield* Effect.die("The insert of a user returned no row");
    }
    const id = row.id;
    const now = Math.floor((yield* Clock.currentTimeMillis) / 1000);
    const user = yield* encodeUser({
      id,
      country: null,
      login: null,
      parent: null,
      countryCode: authUser.countryCode,
      email: authUser.email,
      changed: now,
      currency,
      // Subscriptions do not exist here: never paid, with no effect.
      paidTill: 0,
      monthStartDay: 1,
      isForecastEnabled: true,
      planBalanceMode: "balance",
      planSettings: "[]",
      subscription: null,
      subscriptionRenewalDate: null,
    }).pipe(Effect.orDie);
    yield* documents.put(id, "user", String(id), now, Json.stringify(user));
    yield* sync.push(id, starterData(id, currency, now)).pipe(
      // The starter data is ours: a refusal of it is a bug, and it takes the new user back with it.
      Effect.catchTags({
        ValidationError: (error) => Effect.die(error),
        ServerError: (error) => Effect.die(error),
        Conflict: (error) => Effect.die(error),
      }),
    );
    const caller: Caller = { user: id, space: id };
    return caller;
  });

  return Users.of({
    ensure: Effect.fn("Users.ensure")(function* (authUser: AuthUser) {
      yield* syncDataVersion;
      const cached = callers.get(authUser.id);
      if (cached !== undefined) {
        return cached;
      }
      const existing = yield* find(authUser.id);
      return remember(authUser.id, existing ?? (yield* documents.transaction(create(authUser))));
    }),
  });
});

export const layer = Layer.effect(Users, make);
