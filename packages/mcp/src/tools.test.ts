// The tools, called the way a client calls them, on synthetic data.
import type * as Json from "@aqmoney/engine/json/Json.ts";
import * as Documents from "@aqmoney/engine/sync/Documents.ts";
import { ApiError } from "@aqmoney/engine/vault/api.ts";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as TestClock from "effect/testing/TestClock";

import * as Rates from "./Rates.ts";
import {
  client,
  data,
  list,
  makeClient,
  members,
  missing,
  request1,
  request2,
  request3,
  request4,
  results,
  text,
  user,
} from "./testing.ts";
import type { Client } from "./testing.ts";

const scenario = <E>(
  name: string,
  run: (mcp: Client) => Effect.Effect<void, E, Effect.Services<typeof client>>,
) =>
  it.effect(name, () => Effect.scoped(Effect.flatMap(client, run)), {
    timeout: 60_000,
  });

const compare = (left: string, right: string) => (left < right ? -1 : left > right ? 1 : 0);

const count = (
  mcp: Client,
  kind: string,
  matches: (document: Json.Members) => boolean = () => true,
) => Effect.map(mcp.stored(kind), (documents) => documents.filter(matches).length);

scenario("user and accounts", (mcp) =>
  Effect.gen(function* () {
    const settings = yield* mcp.ok("get_user", {});
    assert.deepInclude(settings, { id: user, currency: "KZT", monthStartDay: 1 });
    yield* mcp.bad("get_user", { x: 1 }, "invalid arguments");

    const accounts = [
      {
        name: "Kaspi Gold",
        type: "card",
        instrument: "KZT",
        openingAmount: 1000,
        institution: { id: 9001 },
        externalIds: ["1234"],
      },
      { name: "  Wallet ", type: "cash", instrument: "usd", openingAmount: 50 },
    ];
    yield* mcp.bad("upsert_accounts", { accounts }, "requestId");
    const created = results(yield* mcp.ok("upsert_accounts", { requestId: request1, accounts }));
    assert.strictEqual(created[0]?.["status"], "created");
    assert.strictEqual(members(created[0]?.["account"])["type"], "card");
    assert.strictEqual(members(created[1]?.["account"])["name"], "Wallet");
    assert.strictEqual(
      members(members(created[0]?.["account"])["institution"])["name"],
      "Alpha Test Bank",
    );
    const card = text(created[0]?.["id"]);
    assert.strictEqual(yield* mcp.balance(card), 1000);
    // A retry with the same requestId creates nothing.
    const again = results(yield* mcp.ok("upsert_accounts", { requestId: request1, accounts }));
    assert.deepInclude(again[0], { status: "already_exists", id: card });
    assert.strictEqual(yield* count(mcp, "account"), 3);

    const refused = (account: Json.Members, wanted: string) =>
      mcp.bad("upsert_accounts", { requestId: request2, accounts: [account] }, wanted);
    yield* refused(
      { name: "L", type: "loan", instrument: "KZT", openingAmount: 5 },
      "needs openingDate, term, interestRate, repaymentType",
    );
    yield* refused(
      { name: "C", type: "cash", instrument: "KZT", institution: { id: 9001 } },
      "no institution",
    );
    yield* refused(
      { name: "C", type: "card", instrument: "KZT", externalIds: ["1234"] },
      "need an institution",
    );
    yield* refused(
      { name: "C", type: "card", instrument: "KZT", institution: { id: 9003 } },
      "unknown institution",
    );
    yield* refused({ name: "C", type: "debt", instrument: "KZT" }, "debt accounts cannot");
    yield* refused({ name: "C", type: "card", instrument: "XXX" }, "unknown currency code");
    yield* mcp.bad("upsert_accounts", { accounts: [{ id: card, balance: 5 }] }, "read-only");
    // A call is atomic: a valid creation next to an unknown id stores nothing.
    yield* mcp.bad(
      "upsert_accounts",
      {
        requestId: request2,
        accounts: [
          { name: "New", type: "cash", instrument: "KZT" },
          { id: missing, name: "x" },
        ],
      },
      "unknown account",
    );
    assert.strictEqual(yield* count(mcp, "account"), 3);

    const loan = yield* mcp.account(request3, {
      name: "Mortgage",
      type: "loan",
      instrument: "KZT",
      openingAmount: 500_000,
      openingDate: "2026-01-01",
      term: "P12M",
      interestRate: 20,
      repaymentType: "annuity",
    });
    const updated = results(
      yield* mcp.ok("upsert_accounts", { accounts: [{ id: card, name: "Kaspi" }] }),
    );
    // A field left out keeps its value.
    assert.deepInclude(members(updated[0]?.["account"]), {
      name: "Kaspi",
      openingAmount: 1000,
      instrument: "KZT",
    });
    const listed = yield* mcp.ok("list_accounts", {});
    const rows = data(listed).map(members);
    assert.deepStrictEqual(
      rows.map((row) => row["name"]),
      ["Kaspi", "Mortgage", "Wallet"],
    );
    assert.deepInclude(
      rows.find((row) => row["id"] === loan),
      {
        term: "P12M",
        repaymentType: "annuity",
        payoffPeriod: "P1M",
      },
    );
    const references = members(listed["references"]);
    assert.strictEqual(members(references["user"])["currency"], "KZT");
    // The rates of today, 2026-03-15, in RUB.
    assert.deepInclude(members(references["instrumentRates"]), { USD: 100, KZT: 0.2 });
  }),
);

scenario("transactions", (mcp) =>
  Effect.gen(function* () {
    const { card, wallet } = yield* mcp.fixture;
    const food = yield* mcp.category("Продукты");
    const salary = yield* mcp.category("Зарплата");
    const batch = [
      {
        date: "2026-03-10",
        expense: { amount: 100, accountId: card },
        categoryId: food,
        payee: "Corner shop",
      },
      { date: "2026-03-10", income: { amount: "500", accountId: card }, categoryId: salary },
      {
        date: "2026-03-11",
        expense: { amount: 200, accountId: card },
        income: { amount: 0.4, accountId: wallet },
        categoryId: food,
      },
    ];
    const created = results(
      yield* mcp.ok("upsert_transactions", { requestId: request1, transactions: batch }),
    );
    assert.lengthOf(created, 3);
    assert.strictEqual(created[0]?.["status"], "created");
    assert.strictEqual(yield* mcp.balance(card), 1200);
    assert.strictEqual(yield* mcp.balance(wallet), 50.4);
    const transfer = members(created[2]?.["transaction"]);
    // A transfer carries no category.
    assert.isUndefined(transfer["categoryId"]);
    assert.deepInclude(transfer, { type: "transfer", isReviewed: false });
    assert.strictEqual(members(transfer["income"])["instrument"], "USD");
    const expense = text(created[0]?.["id"]);
    const retry = results(
      yield* mcp.ok("upsert_transactions", { requestId: request1, transactions: batch }),
    );
    assert.strictEqual(retry[0]?.["status"], "already_exists");
    assert.strictEqual(yield* mcp.balance(card), 1200);

    const refused = (transaction: Json.Members, wanted: string) =>
      mcp.bad("upsert_transactions", { requestId: request2, transactions: [transaction] }, wanted);
    const spent = (amount: unknown) => ({
      date: "2026-03-10",
      expense: { amount, accountId: card },
    });
    yield* refused(spent(0.004), "at least 0.01");
    yield* refused(spent(0), "at least 0.01");
    yield* refused(spent(-5), "at least 0.01");
    yield* refused(spent("12 tenge"), "must be a number");
    yield* refused(spent(1e15), "at most");
    yield* refused(spent(950_000_000_000_000), "not supported");
    yield* refused({ date: "2026-03-10" }, "needs income or expense");
    yield* refused({ ...spent(5), date: "2026-02-30" }, "not a valid date");
    yield* refused({ ...spent(5), categoryId: missing }, "unknown category");
    yield* refused({ ...spent(5), tagIds: [food], categoryId: null }, "need a categoryId");
    yield* refused(
      { date: "2026-03-10", expense: { amount: 5, accountId: card, instrument: "USD" } },
      "the account's currency is KZT",
    );
    yield* refused(
      { date: "2026-03-10", expense: { amount: 5, accountId: card, originalAmount: 3 } },
      "set together",
    );
    yield* refused(
      {
        date: "2026-03-10",
        expense: { amount: 5, accountId: card },
        income: { amount: 5, accountId: card },
      },
      "same account",
    );
    // A call is atomic: a valid creation next to an unknown id stores nothing.
    const before = yield* count(mcp, "transaction");
    yield* mcp.bad(
      "upsert_transactions",
      { requestId: request2, transactions: [batch[0], { id: missing, comment: "x" }] },
      "unknown transaction",
    );
    assert.strictEqual(yield* count(mcp, "transaction"), before);
    assert.strictEqual(yield* mcp.balance(card), 1200);

    // Lists, filters and pages.
    const all = yield* mcp.ok("list_transactions", { from: "2026-03-01", to: "2026-03-31" });
    assert.lengthOf(data(all), 3);
    assert.strictEqual(members(data(all)[0])["date"], "2026-03-11");
    assert.isUndefined(all["nextCursor"]);
    const references = members(all["references"]);
    assert.strictEqual(members(members(references["accounts"])[card])["name"], "Card");
    assert.strictEqual(members(members(references["categories"])[food])["name"], "Продукты");
    const first = yield* mcp.ok("list_transactions", { limit: 2, order: "asc" });
    assert.lengthOf(data(first), 2);
    const second = yield* mcp.ok("list_transactions", {
      limit: 2,
      order: "asc",
      cursor: first["nextCursor"],
    });
    assert.lengthOf(data(second), 1);
    assert.isUndefined(second["nextCursor"]);
    const cut = data(yield* mcp.ok("list_transactions", { fields: ["date", "type"], limit: 1 }));
    assert.hasAllKeys(members(cut[0]), ["id", "date", "type"]);
    const compact = yield* mcp.ok("list_transactions", { includeReferences: false, limit: 1 });
    assert.isUndefined(compact["references"]);
    assert.isDefined(compact["nextCursor"]);
    yield* mcp.bad("list_transactions", { includeReferences: "yes" }, "invalid arguments");
    yield* mcp.bad("list_transactions", { fields: ["nope"] }, "invalid arguments");
    assert.strictEqual(members(data(second)[0])["type"], "transfer");
    yield* mcp.bad("list_transactions", { cursor: "garbage!" }, "cursor");
    yield* mcp.bad("list_transactions", { limit: 201 }, "limit");
    yield* mcp.bad("list_transactions", { accountIds: [] }, "1-100");
    yield* mcp.bad("list_transactions", { types: ["gift"] }, "income, expense or transfer");
    yield* mcp.bad("list_transactions", { from: "March" }, "YYYY-MM-DD");
    const filters: ReadonlyArray<readonly [Json.Members, number]> = [
      [{ types: ["expense"] }, 1],
      [{ types: ["income", "transfer"] }, 2],
      [{ categoryIds: [salary] }, 1],
      [{ accountIds: [wallet] }, 1],
      [{ expenseAmount: { from: 100, toExclusive: 200 } }, 1],
      [{ incomeAmount: { equalTo: 500 } }, 1],
      [{ isReviewed: false }, 3],
      [{ isReviewed: true }, 0],
      [{ types: ["expense"], categoryIds: [salary] }, 0],
      [{ from: "2026-03-11" }, 1],
      [{ to: "2026-03-10" }, 2],
    ];
    for (const [filter, wanted] of filters) {
      const found = yield* mcp.ok("list_transactions", filter);
      assert.lengthOf(data(found), wanted, JSON.stringify(filter));
    }

    // An update: either side replaces both, and it marks the transaction reviewed.
    const updated = results(
      yield* mcp.ok("upsert_transactions", {
        transactions: [
          {
            id: expense,
            expense: { amount: 150, accountId: card },
            comment: "Weekly Groceries",
            tagIds: [salary],
          },
        ],
      }),
    );
    const edited = members(updated[0]?.["transaction"]);
    assert.deepInclude(edited, { isReviewed: true, categoryId: food, tagIds: [salary] });
    assert.strictEqual(members(edited["expense"])["amount"], 150);
    assert.strictEqual(yield* mcp.balance(card), 1150);
    assert.lengthOf(data(yield* mcp.ok("list_transactions", { comments: ["groceries"] })), 1);
    assert.lengthOf(data(yield* mcp.ok("list_transactions", { tagIds: [salary] })), 1);
    // categoryId null clears the tags as well.
    const cleared = results(
      yield* mcp.ok("upsert_transactions", { transactions: [{ id: expense, categoryId: null }] }),
    );
    assert.deepInclude(members(cleared[0]?.["transaction"]), { comment: "Weekly Groceries" });
    assert.doesNotHaveAnyKeys(members(cleared[0]?.["transaction"]), ["categoryId", "tagIds"]);
    yield* mcp.bad(
      "upsert_transactions",
      { transactions: [{ id: expense, originalPayee: "x" }] },
      "only be set on create",
    );

    // A deletion gives the money back; a second one is told so; an unknown id fails the call.
    const removal = { transactionIds: [expense] };
    const deleted = list((yield* mcp.ok("delete", removal))["transactions"]).map(members);
    assert.strictEqual(deleted[0]?.["status"], "deleted");
    assert.strictEqual(yield* mcp.balance(card), 1300);
    const twice = list((yield* mcp.ok("delete", removal))["transactions"]).map(members);
    assert.strictEqual(twice[0]?.["status"], "already_deleted");
    yield* mcp.bad("delete", { transactionIds: [missing] }, "unknown transaction");
    assert.lengthOf(data(yield* mcp.ok("list_transactions", {})), 2);
    const recreated = results(
      yield* mcp.ok("upsert_transactions", { requestId: request1, transactions: batch }),
    );
    assert.strictEqual(recreated[0]?.["status"], "already_deleted");
    yield* mcp.bad(
      "upsert_transactions",
      { transactions: [{ id: expense, comment: "x" }] },
      "deleted",
    );

    // originalPayee links a saved merchant of the same name, and never creates one.
    const magnum = members((yield* mcp.ok("upsert_merchant", { name: "Magnum" }))["merchant"]);
    const paid = (originalPayee: string) => ({
      date: "2026-03-12",
      expense: { amount: 10, accountId: card },
      originalPayee,
    });
    const linked = results(
      yield* mcp.ok("upsert_transactions", {
        requestId: request3,
        transactions: [paid(" MAGNUM "), paid("Unknown Place")],
      }),
    );
    assert.deepInclude(members(linked[0]?.["transaction"]), {
      merchantId: magnum["id"],
      originalPayee: " MAGNUM ",
    });
    assert.isUndefined(members(linked[1]?.["transaction"])["merchantId"]);
    assert.strictEqual(yield* count(mcp, "merchant"), 1);

    // Receipts: QR codes saved via diff or upsert_transactions, including shared across splits.
    const [receipted] = (yield* mcp.stored("transaction")).filter(
      (transaction) => transaction["date"] === "2026-03-10" && transaction["deleted"] === false,
    );
    const qrCode = "t=20260310T1200&s=10.00";
    yield* mcp.push({ transaction: [{ ...receipted, qrCode }] });
    const receipts = yield* mcp.ok("get_transaction_receipts", {
      transactionIds: [receipted?.["id"], expense],
    });
    assert.deepStrictEqual(receipts, {
      receipts: [{ transactionId: receipted?.["id"], qrCode }],
      notFound: [expense],
    });
    assert.lengthOf(data(yield* mcp.ok("list_transactions", { hasReceipt: true })), 1);

    // Attaching the same qrCode links another transaction to the same receipt; null detaches it.
    const sibling = text(linked[0]?.["id"]);
    yield* mcp.ok("upsert_transactions", {
      transactions: [{ id: sibling, qrCode: `  ${qrCode}  ` }],
    });
    assert.deepStrictEqual(
      yield* mcp.ok("get_transaction_receipts", { transactionIds: [receipted?.["id"], sibling] }),
      {
        receipts: [
          { transactionId: receipted?.["id"], qrCode },
          { transactionId: sibling, qrCode },
        ],
        notFound: [],
      },
    );
    assert.lengthOf(data(yield* mcp.ok("list_transactions", { hasReceipt: true })), 2);
    yield* mcp.ok("upsert_transactions", {
      transactions: [{ id: sibling, qrCode: null }],
    });
    assert.lengthOf(data(yield* mcp.ok("list_transactions", { hasReceipt: true })), 1);

    // hasCategory filters categorized vs uncategorized transactions.
    const categorized = data(yield* mcp.ok("list_transactions", { hasCategory: true })).map(
      members,
    );
    const uncategorized = data(yield* mcp.ok("list_transactions", { hasCategory: false })).map(
      members,
    );
    assert.isTrue(
      categorized.length > 0 && categorized.every((tx) => tx["categoryId"] !== undefined),
    );
    assert.isTrue(
      uncategorized.length > 0 && uncategorized.every((tx) => tx["categoryId"] === undefined),
    );

    yield* mcp.bad("get_transaction_receipts", { transactionIds: [] }, "1-100");
  }),
);

scenario("debts and balances", (mcp) =>
  Effect.gen(function* () {
    const { card, wallet } = yield* mcp.fixture;
    const bob = text(
      members((yield* mcp.ok("upsert_merchant", { name: "Bob" }))["merchant"])["id"],
    );
    const debt = { type: "debt", merchantId: bob };
    const refused = (transaction: Json.Members, wanted: string) =>
      mcp.bad("upsert_transactions", { requestId: request1, transactions: [transaction] }, wanted);
    yield* refused(
      {
        date: "2026-03-01",
        expense: { amount: 300, accountId: card },
        income: { amount: 200, account: debt },
      },
      "equal",
    );
    yield* refused({ date: "2026-03-01", income: { amount: 200, account: debt } }, "own account");
    yield* refused(
      {
        date: "2026-03-01",
        expense: { amount: 5, accountId: card },
        income: { amount: 5, account: { type: "debt", merchantId: missing } },
      },
      "unknown merchant",
    );
    const created = results(
      yield* mcp.ok("upsert_transactions", {
        requestId: request1,
        transactions: [
          {
            // Lent.
            date: "2026-03-01",
            expense: { amount: 300, accountId: card },
            income: { amount: 300, account: debt },
          },
          {
            // Repaid in part.
            date: "2026-03-05",
            income: { amount: 100, accountId: card },
            expense: { amount: 100, account: debt },
          },
          {
            // Borrowed from someone who is not a saved merchant.
            date: "2026-03-06",
            income: { amount: 5, accountId: wallet },
            expense: { amount: 5, account: { type: "debt", merchantId: null } },
            payee: "Alice",
          },
        ],
      }),
    );
    const lent = members(created[0]?.["transaction"]);
    assert.deepInclude(lent, { type: "transfer", merchantId: bob });
    assert.deepStrictEqual(members(lent["income"])["account"], debt);
    assert.strictEqual(members(lent["income"])["instrument"], "KZT");
    assert.strictEqual(yield* mcp.balance(card), 800);

    // Each counterparty is an account of its own, in the currency of the money that moved.
    const accounts = data(yield* mcp.ok("list_accounts", {})).map(members);
    const bobDebt = members(accounts.find((account) => account["name"] === "Bob"));
    const aliceDebt = members(accounts.find((account) => account["name"] === "Alice"));
    assert.deepInclude(bobDebt, { type: "debt", balance: 200, instrument: "KZT" });
    assert.deepStrictEqual(bobDebt["counterparty"], { merchantId: bob });
    assert.deepInclude(aliceDebt, { type: "debt", balance: -5, instrument: "USD" });
    assert.lengthOf(data(yield* mcp.ok("list_transactions", { accountIds: [bobDebt["id"]] })), 2);
    assert.lengthOf(data(yield* mcp.ok("list_transactions", { merchantIds: [bob] })), 2);

    const balances = yield* mcp.ok("get_account_balances", {
      accountIds: [card, wallet, bobDebt["id"]],
      dates: [
        { date: "2026-03-01", boundary: "start" },
        { date: "2026-03-01", boundary: "end" },
        { date: "2026-03-31", boundary: "end" },
      ],
    });
    const points = data(balances).map((row) => list(members(row)["balances"]).map(members));
    assert.deepStrictEqual(
      points[0]?.map((point) => point["balance"]),
      [1000, 700, 800],
    );
    // 55 USD at 100 RUB a dollar and 0.2 RUB a tenge.
    assert.deepInclude(points[1]?.[2], { balance: 55, balanceInUserCurrency: 27_500 });
    assert.deepStrictEqual(
      points[2]?.map((point) => point["balance"]),
      [0, 300, 200],
    );
    assert.deepStrictEqual(balances["references"], { userCurrency: "KZT" });
    const at = [{ date: "2026-03-01", boundary: "end" }];
    yield* mcp.bad(
      "get_account_balances",
      { accountIds: [card, missing], dates: at },
      "unknown account",
    );
    yield* mcp.bad(
      "get_account_balances",
      { accountIds: ["debt:KZT:m:nobody"], dates: at },
      "unknown account",
    );
    yield* mcp.bad(
      "get_account_balances",
      { accountIds: [card], dates: [{ date: "2026-03-01", boundary: "middle" }] },
      "start or end",
    );
  }),
);

const category = (name: string, more?: Json.Members) => ({
  name,
  isIncome: false,
  isExpense: true,
  ...more,
});

scenario("categories, merchants and institutions", (mcp) =>
  Effect.gen(function* () {
    yield* mcp.bad(
      "upsert_categories",
      { requestId: request1, categories: [{ name: "Hobby" }] },
      "isIncome",
    );
    const created = results(
      yield* mcp.ok("upsert_categories", {
        requestId: request1,
        categories: [
          category(" Hobby ", {
            isRequired: false,
            budgetOutcome: false,
            icon: "2002_dancing",
            color: 4_291_571_831,
          }),
          category("Pets"),
        ],
      }),
    );
    const hobby = text(created[0]?.["id"]);
    const pets = text(created[1]?.["id"]);
    assert.deepInclude(members(created[0]?.["category"]), {
      name: "Hobby",
      isExpense: true,
      isIncome: false,
      budgetIncome: false,
      budgetOutcome: false,
      isRequired: false,
      icon: "2002_dancing",
      color: 4_291_571_831,
    });
    assert.deepInclude(members(created[1]?.["category"]), {
      name: "Pets",
      budgetIncome: false,
      budgetOutcome: true,
    });
    assert.isUndefined(members(created[1]?.["category"])["isRequired"]);
    yield* mcp.bad(
      "upsert_categories",
      { categories: [{ id: hobby, icon: "   " }] },
      "must not be empty",
    );
    const fishing = text(
      results(
        yield* mcp.ok("upsert_categories", {
          requestId: request2,
          categories: [category("Fishing", { parentId: hobby })],
        }),
      )[0]?.["id"],
    );
    // Two levels only.
    yield* mcp.bad(
      "upsert_categories",
      { categories: [{ id: hobby, parentId: pets }] },
      "has subcategories",
    );
    yield* mcp.bad(
      "upsert_categories",
      { requestId: request3, categories: [category("Deep", { parentId: fishing })] },
      "only two levels",
    );
    yield* mcp.bad(
      "upsert_categories",
      { categories: [{ id: hobby, parentId: hobby }] },
      "own parent",
    );
    yield* mcp.bad(
      "upsert_categories",
      { categories: [{ id: hobby, parentId: missing }] },
      "unknown parent",
    );
    // A parent may move once its children moved in the same batch; optional fields keep or clear.
    yield* mcp.ok("upsert_categories", {
      categories: [
        { id: fishing, parentId: null, isRequired: true, budgetIncome: true },
        { id: hobby, parentId: pets, isArchived: true, isRequired: null, icon: null, color: null },
      ],
    });
    const listed = yield* mcp.ok("list_categories", {});
    const categories = data(listed).map(members);
    const firstChild = categories.findIndex((each) => each["parentId"] !== null);
    assert.isTrue(categories.slice(firstChild).every((each) => each["parentId"] !== null));
    const hobbyOut = categories.find((each) => each["id"] === hobby);
    assert.deepInclude(hobbyOut, {
      parentId: pets,
      isArchived: true,
      budgetOutcome: false,
    });
    assert.isUndefined(hobbyOut?.["isRequired"]);
    assert.isUndefined(hobbyOut?.["icon"]);
    assert.isUndefined(hobbyOut?.["color"]);
    assert.deepInclude(
      categories.find((each) => each["id"] === fishing),
      {
        isRequired: true,
        budgetIncome: true,
        budgetOutcome: true,
      },
    );
    assert.isUndefined(listed["balanceAdjustmentCategoryId"]);

    const magnum = yield* mcp.ok("upsert_merchant", { name: "Magnum" });
    assert.strictEqual(magnum["status"], "created");
    const again = yield* mcp.ok("upsert_merchant", { name: "  MAGNUM " });
    assert.strictEqual(again["status"], "already_exists");
    assert.deepStrictEqual(again["merchant"], magnum["merchant"]);
    yield* mcp.bad("upsert_merchant", { name: "  " }, "empty");
    const { card } = yield* mcp.fixture;
    yield* mcp.ok("upsert_transactions", {
      requestId: request4,
      transactions: [
        { date: "2026-03-01", expense: { amount: 5, accountId: card }, payee: "Coffee Lab" },
        { date: "2026-03-02", expense: { amount: 5, accountId: card }, payee: "coffee lab" },
      ],
    });
    const searches = [
      ["магнум", "Magnum", "exact", "saved"],
      ["mag", "Magnum", "prefix", "saved"],
      ["Magnun", "Magnum", "fuzzy", "saved"],
      ["lab", "Coffee Lab", "prefix", "history"],
      ["кофе", "Coffee Lab", "fuzzy", "history"],
    ] as const;
    for (const [query, name, match, source] of searches) {
      const hits = data(yield* mcp.ok("search_merchants", { query }));
      assert.deepInclude(members(hits[0]), { name, match, source }, query);
    }
    // The two spellings of the payee are one hit.
    const merged = data(yield* mcp.ok("search_merchants", { query: "Coffee Lab" }));
    assert.deepInclude(members(merged[0]), { transactionCount: 2, lastUsed: "2026-03-02" });
    assert.lengthOf(data(yield* mcp.ok("search_merchants", { query: "zzqqxx" })), 0);
    yield* mcp.bad("search_merchants", { query: " " }, "query: required");

    const institutions: ReadonlyArray<readonly [Json.Members, Array<number>]> = [
      [{ query: "savings" }, [9002]],
      [{ query: "jsc alpha" }, [9001]],
      [{ query: "bank" }, [9001, 9002]],
      [{ query: "bank", countryCode: "ru" }, [9002]],
      // A closed institution is not offered.
      [{ query: "closed" }, []],
    ];
    for (const [query, wanted] of institutions) {
      const found = data(yield* mcp.ok("search_financial_institutions", query));
      assert.deepStrictEqual(
        found.map((hit) => members(hit)["id"]),
        wanted,
        JSON.stringify(query),
      );
    }
    yield* mcp.account(request3, {
      name: "Beta card",
      type: "card",
      instrument: "KZT",
      institution: { id: 9002 },
    });
    // The institutions the user banks with come first.
    const used = data(yield* mcp.ok("search_financial_institutions", { query: "bank" }));
    assert.deepInclude(members(used[0]), { id: 9002, isUsed: true });
    const page = yield* mcp.ok("search_financial_institutions", { query: "bank", limit: 1 });
    assert.isNotNull(page["nextCursor"]);

    const rates = yield* mcp.ok("get_instrument_rates", {
      dates: ["2026-03-02", "2025-01-01"],
      instruments: ["USD", "RUB", "kzt"],
    });
    // Before the history starts, its first rate; then the last one on or before the date.
    assert.deepStrictEqual(
      data(rates).map((row) => members(row)["rate"]),
      [90, 1, 0.2, 100, 1, 0.2],
    );
    assert.deepStrictEqual(rates["references"], { base: "RUB" });
    yield* mcp.bad(
      "get_instrument_rates",
      { dates: ["2026-03-02"], instruments: ["XXX"] },
      "unknown currency",
    );
  }),
);

scenario("scheduled payments", (mcp) =>
  Effect.gen(function* () {
    const { card } = yield* mcp.fixture;
    const rent = yield* mcp.category("Аренда");
    const schedule = {
      startDate: "2026-01-31",
      recurrence: { unit: "month", length: 1 },
      expense: { amount: 5000, accountId: card },
      categoryId: rent,
      comment: "rent",
    };
    const refused = (changes: Json.Members, wanted: string) =>
      mcp.bad(
        "upsert_scheduled_transactions",
        { requestId: request1, schedules: [{ ...schedule, ...changes }] },
        wanted,
      );
    yield* refused(
      { recurrence: { unit: "month", length: 1, dayOffsets: [3] } },
      "nonzero offsets",
    );
    yield* refused({ recurrence: { unit: "fortnight", length: 1 } }, "day, week, month or year");
    yield* refused({ recurrence: { unit: "day", length: 400 } }, "1-366");
    yield* refused({ endDate: "2026-01-01" }, "before startDate");
    yield* mcp.bad("upsert_scheduled_transactions", {}, "give schedules or scheduledTransactions");
    const made = yield* mcp.ok("upsert_scheduled_transactions", {
      requestId: request1,
      schedules: [schedule],
    });
    const id = text(members(list(made["schedules"])[0])["id"]);
    // The answer says that the report changed.
    assert.strictEqual(made["monthlyReportChanged"], true);
    const retry = yield* mcp.ok("upsert_scheduled_transactions", {
      requestId: request1,
      schedules: [schedule],
    });
    assert.strictEqual(members(list(retry["schedules"])[0])["status"], "already_exists");
    const planned = data(
      yield* mcp.ok("list_scheduled_transactions", { order: "asc", limit: 200 }),
    ).map(members);
    // From today, 2026-03-15, a year ahead, on the 31st or the month's last day.
    const dates = planned.map((payment) => payment["date"]);
    assert.lengthOf(dates, 12);
    assert.deepStrictEqual(
      [dates[0], dates[1], dates[11]],
      ["2026-03-31", "2026-04-30", "2027-02-28"],
    );
    const [first = {}, second = {}, third = {}] = planned;
    assert.strictEqual(first["scheduleId"], id);
    const page = yield* mcp.ok("list_scheduled_transactions", { limit: 1 });
    const referred = members(members(members(page["references"])["schedules"])[id]);
    assert.deepStrictEqual(referred["recurrence"], { unit: "month", length: 1, dayOffsets: [0] });

    yield* mcp.bad(
      "upsert_transactions",
      {
        requestId: request2,
        transactions: [{ date: "2026-03-17", expense: { accountId: card, amount: 1 } }],
      },
      "is in the future",
    );

    // A transaction that pays a scheduled one marks it processed.
    yield* mcp.ok("upsert_transactions", {
      requestId: request2,
      transactions: [
        {
          // paid early: a transaction is never dated ahead of today
          date: "2026-03-15",
          expense: { amount: 5000, accountId: card },
          categoryId: rent,
          scheduledTransactionId: first["id"],
        },
      ],
    });
    const processed = data(yield* mcp.ok("list_scheduled_transactions", { state: "processed" }));
    assert.lengthOf(processed, 1);
    assert.lengthOf(list(members(processed[0])["transactionIds"]), 1);
    yield* mcp.bad(
      "upsert_scheduled_transactions",
      { scheduledTransactions: [{ id: first["id"], comment: "x" }] },
      "processed",
    );

    // A payment's own comment stays, a change of the schedule reaches the rest, and null gives
    // the schedule's comment back.
    const payment = (changes: Json.Members) =>
      Effect.map(
        mcp.ok("upsert_scheduled_transactions", { scheduledTransactions: [changes] }),
        (answer) => members(list(answer["scheduledTransactions"])[0]),
      );
    yield* payment({ id: second["id"], comment: "May is special" });
    yield* mcp.ok("upsert_scheduled_transactions", {
      schedules: [{ id, expense: { amount: 6000, accountId: card }, comment: "flat rent" }],
    });
    const after = data(yield* mcp.ok("list_scheduled_transactions", { limit: 200 })).map(members);
    const own = members(after.find((each) => each["id"] === second["id"]));
    assert.strictEqual(own["comment"], "May is special");
    assert.strictEqual(members(own["expense"])["amount"], 6000);
    assert.strictEqual(after.find((each) => each["id"] === third["id"])?.["comment"], "flat rent");
    const restored = yield* payment({ id: second["id"], comment: null });
    assert.strictEqual(members(restored["scheduledTransaction"])["comment"], "flat rent");
    // A category of its own detaches the payment, and its slot stays taken.
    const detached = yield* payment({ id: third["id"], categoryId: yield* mcp.category("Дом") });
    assert.isUndefined(members(detached["scheduledTransaction"])["scheduleId"]);
    assert.lengthOf(data(yield* mcp.ok("list_scheduled_transactions", { limit: 200 })), 11);

    // Time passes, and a listing extends the schedule, once.
    yield* TestClock.adjust("40 days");
    const before = yield* count(mcp, "reminderMarker");
    yield* mcp.ok("list_scheduled_transactions", {});
    yield* mcp.ok("list_scheduled_transactions", {});
    assert.strictEqual(yield* count(mcp, "reminderMarker"), before + 1);

    // A one-off payment is created once and deleted with its schedule.
    const oneOff = {
      requestId: request3,
      scheduledTransactions: [{ date: "2026-05-10", income: { amount: 100, accountId: card } }],
    };
    const single = members(
      list((yield* mcp.ok("upsert_scheduled_transactions", oneOff))["scheduledTransactions"])[0],
    );
    assert.deepInclude(members(single["scheduledTransaction"]), {
      type: "income",
    });
    assert.isUndefined(members(single["scheduledTransaction"])["scheduleId"]);
    const sameAgain = yield* mcp.ok("upsert_scheduled_transactions", oneOff);
    assert.strictEqual(
      members(list(sameAgain["scheduledTransactions"])[0])["status"],
      "already_exists",
    );
    const reminders = yield* count(mcp, "reminder");
    const removed = yield* mcp.ok("delete", {
      scheduledTransactionIds: [single["id"]],
    });
    assert.strictEqual(members(list(removed["scheduledTransactions"])[0])["status"], "deleted");
    assert.strictEqual(yield* count(mcp, "reminder"), reminders - 1);
    yield* mcp.bad("delete", { scheduleIds: [missing] }, "unknown schedule");

    // Stopping a schedule deletes its planned payments and keeps the processed one.
    const dropped = (yield* mcp.stored("reminderMarker")).filter(
      (marker) => marker["reminder"] === id && marker["state"] === "planned",
    );
    const stopped = yield* mcp.ok("delete", { scheduleIds: [id] });
    assert.deepStrictEqual(list(stopped["schedules"])[0], {
      id,
      status: "stopped",
      processedKept: 1,
    });
    const plannedLeft = count(
      mcp,
      "reminderMarker",
      (marker) => marker["reminder"] === id && marker["state"] === "planned",
    );
    assert.strictEqual(yield* plannedLeft, 0);
    // Each removed payment has a tombstone, which is what tells a client that holds it.
    const again = yield* mcp.ok("delete", {
      scheduledTransactionIds: dropped.map((marker) => marker["id"]),
    });
    assert.isNotEmpty(dropped);
    for (const result of list(again["scheduledTransactions"])) {
      assert.strictEqual(members(result)["status"], "already_deleted");
    }
    assert.lengthOf(data(yield* mcp.ok("list_scheduled_transactions", { state: "processed" })), 1);
    yield* mcp.ok("list_scheduled_transactions", {});
    assert.strictEqual(yield* plannedLeft, 0);

    // Twice a week: every 7 days, on the start's day and three days later.
    const weekly = yield* mcp.ok("upsert_scheduled_transactions", {
      requestId: request4,
      schedules: [
        {
          startDate: "2026-04-27",
          endDate: "2026-05-10",
          recurrence: { unit: "day", length: 7, dayOffsets: [0, 3] },
          expense: { amount: 1, accountId: card },
        },
      ],
    });
    const weeklyId = members(list(weekly["schedules"])[0])["id"];
    const markers = (yield* mcp.stored("reminderMarker")).filter(
      (marker) => marker["reminder"] === weeklyId,
    );
    assert.deepStrictEqual(markers.map((marker) => text(marker["date"])).sort(compare), [
      "2026-04-27",
      "2026-04-30",
      "2026-05-04",
      "2026-05-07",
    ]);
  }),
);

const rowsOf = (answer: Json.Members, month: number) =>
  new Map(
    list(members(list(answer["months"])[month])["rows"]).map((row) => [
      members(row)["rowId"],
      members(row),
    ]),
  );

scenario("monthly report", (mcp) =>
  Effect.gen(function* () {
    const { card, wallet } = yield* mcp.fixture;
    const stash = yield* mcp.account(request2, {
      name: "Stash",
      type: "checking",
      instrument: "KZT",
      inBalance: false,
    });
    const food = yield* mcp.category("Продукты");
    const cafe = yield* mcp.category("Кафе и рестораны");
    const salary = yield* mcp.category("Зарплата");
    yield* mcp.ok("upsert_transactions", {
      requestId: request3,
      transactions: [
        { date: "2026-02-05", income: { amount: 1000, accountId: card }, categoryId: salary },
        { date: "2026-02-06", expense: { amount: 300, accountId: card }, categoryId: food },
        { date: "2026-02-07", expense: { amount: 10, accountId: wallet }, categoryId: cafe },
        // Money back in an expense category: a refund.
        { date: "2026-02-08", income: { amount: 50, accountId: card }, categoryId: food },
        // Out of the balance.
        {
          date: "2026-02-09",
          expense: { amount: 100, accountId: card },
          income: { amount: 100, accountId: stash },
        },
        // Expense on an out-of-balance account: ignored by default, included with includeExcludedAccounts.
        { date: "2026-02-11", expense: { amount: 400, accountId: stash }, categoryId: food },
        // Within the balance: not in the report.
        {
          date: "2026-02-10",
          expense: { amount: 70, accountId: card },
          income: { amount: 0.14, accountId: wallet },
        },
        { date: "2026-03-01", expense: { amount: 999, accountId: card }, categoryId: food },
      ],
    });
    yield* mcp.ok("upsert_scheduled_transactions", {
      requestId: request4,
      scheduledTransactions: [
        { date: "2026-02-20", expense: { amount: 200, accountId: card }, categoryId: food },
      ],
    });
    const budget = (amount: number) => ({
      budgets: [{ month: "2026-02", categoryId: food, isIncome: false, budget: amount }],
    });
    const report = yield* mcp.ok("upsert_monthly_report_budgets", budget(500));
    assert.strictEqual(report["currency"], "KZT");
    assert.lengthOf(list(report["months"]), 1);
    const february = rowsOf(report, 0);
    assert.deepInclude(february.get("income"), { fact: 1000 });
    assert.deepInclude(february.get(`income:${salary}`), { fact: 1000, parentRowId: "income" });
    assert.deepInclude(february.get(`expense:${food}`), {
      fact: 300,
      factWithRefund: 250,
      planned: 200,
      budget: 500,
      budgetLocked: true,
      parentRowId: "expense",
      categoryId: food,
    });
    // 10 USD at 90 RUB a dollar and 0.2 RUB a tenge.
    assert.deepInclude(february.get(`expense:${cafe}`), { fact: 4500 });
    assert.deepInclude(february.get("expense"), { fact: 4800, factWithRefund: 4750, budget: 500 });
    assert.deepInclude(february.get("transfers:other"), { fact: -100 });
    assert.deepInclude(february.get("transfers"), { fact: -100 });
    assert.deepInclude(february.get("net"), { fact: -3850, planned: -200 });
    const both = yield* mcp.ok("get_monthly_report", { from: "2026-02", to: "2026-03" });
    assert.deepInclude(members(list(both["months"])[1]), {
      month: "2026-03",
      from: "2026-03-01",
      to: "2026-03-31",
    });
    assert.deepInclude(rowsOf(both, 1).get("expense"), { fact: 999 });
    assert.isUndefined(rowsOf(both, 1).get(`expense:${food}`)?.["budget"]);
    assert.deepStrictEqual(both["inBalanceAccountIds"], [card, wallet].sort(compare));

    // includeExcludedAccounts counts out-of-balance (and archived) accounts, matching Plans/Breakdown.
    const allAccounts = yield* mcp.ok("get_monthly_report", {
      from: "2026-02",
      to: "2026-02",
      includeExcludedAccounts: true,
    });
    const februaryAll = rowsOf(allAccounts, 0);
    assert.deepInclude(februaryAll.get(`expense:${food}`), { fact: 700, factWithRefund: 650 });
    assert.isUndefined(februaryAll.get("transfers:other"));
    assert.deepStrictEqual(allAccounts["inBalanceAccountIds"], [card, wallet, stash].sort(compare));

    yield* mcp.bad("get_monthly_report", { from: "2024-01", to: "2026-03" }, "24 months");
    yield* mcp.bad("get_monthly_report", { from: "2026-13", to: "2026-03" }, "YYYY-MM");
    yield* mcp.bad("get_monthly_report", { from: "2026-03", to: "2026-02" }, "before from");

    // With monthStartDay 5, February runs from 5 February to 4 March and takes the expense of
    // 1 March.
    const [settings] = yield* mcp.stored("user");
    yield* mcp.push({ user: [{ ...settings, monthStartDay: 5 }] });
    const shifted = yield* mcp.ok("get_monthly_report", { from: "2026-02", to: "2026-02" });
    assert.deepInclude(members(list(shifted["months"])[0]), {
      from: "2026-02-05",
      to: "2026-03-04",
    });
    assert.deepInclude(rowsOf(shifted, 0).get("expense"), { fact: 5799 });

    // 0 clears a budget: it is stored with a zero amount and no lock, for a budget cannot be
    // deleted.
    const cleared = yield* mcp.ok("upsert_monthly_report_budgets", budget(0));
    assert.isUndefined(rowsOf(cleared, 0).get(`expense:${food}`)?.["budget"]);
    assert.deepInclude((yield* mcp.stored("budget"))[0], { outcome: 0, outcomeLock: false });
    assert.strictEqual(yield* count(mcp, "budget"), 1);
    yield* mcp.bad(
      "upsert_monthly_report_budgets",
      { budgets: [{ month: "2026-02", categoryId: missing, isIncome: false, budget: 5 }] },
      "unknown category",
    );
    yield* mcp.bad(
      "upsert_monthly_report_budgets",
      { budgets: [{ month: "2026-02", categoryId: food, isIncome: false, budget: -1 }] },
      "must not be negative",
    );
  }),
);

scenario("financial context and goals", (mcp) =>
  Effect.gen(function* () {
    const { card } = yield* mcp.fixture;
    const stash = yield* mcp.account(request2, {
      name: "Stash",
      type: "checking",
      instrument: "KZT",
      openingAmount: 1000,
      isSavings: true,
    });
    const goal = (title: string, goalType: string, amount: number, targetDate: string) => ({
      type: "goal",
      goalType,
      title,
      amount,
      targetDate,
      accountIds: [stash],
    });
    const items = [
      {
        type: "goal",
        goalType: "SAVING",
        title: "A",
        amount: 300,
        targetDate: "2026-06-01",
        accountPresetType: "savings",
      },
      goal("B", "DEBT", 300, "2026-12-01"),
      goal("C", "SAVING", 600, "2026-12-01"),
      goal("D", "PURCHASE", 900, "2026-12-01"),
    ];
    const refused = (item: Json.Members, wanted: string) =>
      mcp.bad("upsert_financial_context_items", { requestId: request1, items: [item] }, wanted);
    yield* refused(
      { type: "goal", goalType: "SAVING", title: "x", amount: 5 },
      "accountIds or accountPresetType",
    );
    yield* refused({ ...goal("x", "SAVING", 0, "2026-12-01") }, "at least 0.01");
    yield* refused({ ...goal("x", "LOTTERY", 5, "2026-12-01") }, "SAVING, PURCHASE or DEBT");
    yield* refused({ type: "record", description: "x", relatedGoals: ["nope"] }, "unknown goal");
    yield* refused({ type: "record", description: "x", title: "y" }, "unknown property");
    yield* refused({ type: "note", description: "x" }, "record or goal");
    const created = results(
      yield* mcp.ok("upsert_financial_context_items", { requestId: request1, items }),
    );
    const ids = new Map(["A", "B", "C", "D"].map((title, i) => [title, created[i]?.["id"]]));
    for (const result of created) {
      // A goal starts today, in the user's currency.
      assert.deepInclude(members(result["item"]), { instrument: "KZT", startDate: "2026-03-15" });
    }
    const retry = results(
      yield* mcp.ok("upsert_financial_context_items", { requestId: request1, items }),
    );
    assert.strictEqual(retry[0]?.["status"], "already_exists");
    const progress = Effect.map(
      mcp.ok("get_goal_progress", {}),
      (answer) => new Map(data(answer).map((row) => [members(row)["title"], members(row)])),
    );
    // 1000 on the shared account: A, the earliest, takes 300; then B, a debt, 300; then D, the
    // larger, 400; and nothing is left for C.
    const shared = yield* progress;
    assert.deepStrictEqual(
      ["A", "B", "C", "D"].map((title) => shared.get(title)?.["current"]),
      [300, 300, 0, 400],
    );
    assert.deepInclude(shared.get("D"), { progress: 0.4444, remaining: 500 });
    assert.deepInclude(shared.get("A"), { status: "active", progress: 1, accountIds: [stash] });
    // Only a completionDate completes a goal, and a completed goal gives its funds back.
    yield* mcp.ok("upsert_financial_context_items", {
      items: [{ type: "goal", id: ids.get("A"), completionDate: "2026-03-01" }],
    });
    const completed = yield* progress;
    assert.strictEqual(completed.get("A")?.["status"], "completed");
    assert.strictEqual(completed.get("D")?.["current"], 700);

    // A DEBT goal with a target of 0 measures how far the debt came since the goal started.
    const bob = text(
      members((yield* mcp.ok("upsert_merchant", { name: "Bob" }))["merchant"])["id"],
    );
    const owed = { type: "debt", merchantId: bob };
    yield* mcp.ok("upsert_transactions", {
      requestId: request3,
      transactions: [
        {
          date: "2026-01-10",
          income: { amount: 1000, accountId: card },
          expense: { amount: 1000, account: owed },
        },
        {
          date: "2026-02-15",
          expense: { amount: 400, accountId: card },
          income: { amount: 400, account: owed },
        },
      ],
    });
    const second = results(
      yield* mcp.ok("upsert_financial_context_items", {
        requestId: request2,
        items: [
          {
            type: "goal",
            goalType: "DEBT",
            title: "Repay Bob",
            amount: 0,
            startDate: "2026-02-01",
            accountIds: [`debt:KZT:m:${bob}`],
          },
          {
            type: "record",
            description: "Wants to repay Bob before buying a car.",
            relatedGoals: [ids.get("B")],
          },
        ],
      }),
    );
    assert.deepStrictEqual(members(second[1]?.["item"])["relatedGoals"], [ids.get("B")]);
    const repaying = data(yield* mcp.ok("get_goal_progress", { goalIds: [second[0]?.["id"]] }));
    assert.deepInclude(members(repaying[0]), {
      measure: "improvement",
      baseline: -1000,
      current: -600,
      progress: 0.4,
      remaining: 600,
    });
    yield* mcp.bad("get_goal_progress", { goalIds: ["nope"] }, "unknown goal");

    // Lists come in pages. Deleting a goal keeps the record that mentions it.
    const page = yield* mcp.ok("list_financial_context_items", { limit: 4 });
    assert.lengthOf(data(page), 4);
    assert.isNotNull(page["nextCursor"]);
    const remove = (id: unknown) =>
      Effect.map(
        mcp.ok("delete", { contextIds: [id] }),
        (answer) => members(list(answer["context"])[0])["status"],
      );
    assert.strictEqual(yield* remove(ids.get("B")), "deleted");
    assert.strictEqual(yield* remove(ids.get("B")), "already_deleted");
    yield* mcp.bad("delete", { contextIds: ["nope"] }, "unknown item");
    const left = data(yield* mcp.ok("list_financial_context_items", {})).map(members);
    assert.lengthOf(left, 5);
    assert.deepStrictEqual(left.find((item) => item["type"] === "record")?.["relatedGoals"], []);
    const again = results(
      yield* mcp.ok("upsert_financial_context_items", { requestId: request1, items }),
    );
    assert.strictEqual(again[1]?.["status"], "already_deleted");
  }),
);

scenario("renaming, deleting and settings", (mcp) =>
  Effect.gen(function* () {
    const { card } = yield* mcp.fixture;
    const created = results(
      yield* mcp.ok("upsert_categories", {
        requestId: request2,
        categories: [{ name: "Food", isIncome: false, isExpense: true }],
      }),
    );
    const food = text(created[0]?.["id"]);
    const merchant = members((yield* mcp.ok("upsert_merchant", { name: "Shop" }))["merchant"]);
    yield* mcp.ok("upsert_transactions", {
      requestId: request3,
      transactions: [
        {
          date: "2026-03-10",
          expense: { amount: 5, accountId: card },
          categoryId: food,
          merchantId: merchant["id"],
        },
      ],
    });
    const only = () =>
      Effect.map(mcp.ok("list_transactions", {}), (answer) => members(data(answer)[0]));

    yield* mcp.ok("upsert_merchant", { id: merchant["id"], name: "Corner shop" });
    assert.strictEqual((yield* only())["payee"], "Corner shop");
    yield* mcp.bad("upsert_merchant", { id: "nope", name: "x" }, "unknown merchant");

    // Deleting a payee and a category keeps the operation, and the payee's name on it.
    yield* mcp.ok("delete", { categoryIds: [food], merchantIds: [merchant["id"]] });
    const left = yield* only();
    assert.strictEqual(left["payee"], "Corner shop");
    assert.isUndefined(left["merchantId"]);
    assert.isUndefined(left["categoryId"]);
    yield* mcp.ok("delete", { categoryIds: [food], merchantIds: [merchant["id"]] });
    yield* mcp.bad("delete", {}, "at least one");

    const settings = yield* mcp.ok("update_user", { monthStartDay: 25, currency: "USD" });
    assert.deepInclude(settings, { monthStartDay: 25, currency: "USD" });
    assert.deepInclude(yield* mcp.ok("get_user", {}), { monthStartDay: 25, currency: "USD" });
    yield* mcp.bad("update_user", { monthStartDay: 32 }, "1-31");
  }),
);

scenario("deleting an account", (mcp) =>
  Effect.gen(function* () {
    const { card } = yield* mcp.fixture;
    const created = results(
      yield* mcp.ok("upsert_accounts", {
        requestId: request2,
        accounts: [{ name: "Spare", type: "cash", instrument: "KZT" }],
      }),
    );
    const spare = text(created[0]?.["id"]);
    yield* mcp.ok("upsert_transactions", {
      requestId: request3,
      transactions: [
        { date: "2026-03-10", expense: { amount: 10, accountId: spare } },
        {
          date: "2026-03-11",
          expense: { amount: 20, accountId: spare },
          income: { amount: 20, accountId: card },
        },
      ],
    });
    const balance = yield* mcp.balance(card);

    const remove = (ids: ReadonlyArray<string>) =>
      Effect.map(
        mcp.ok("delete", { accountIds: ids }),
        (answer) => members(list(answer["accounts"])[0])["status"],
      );
    assert.strictEqual(yield* remove([spare]), "deleted");
    const accounts = data(yield* mcp.ok("list_accounts", {})).map(members);
    assert.isUndefined(accounts.find((account) => account["id"] === spare));
    // Its own expense goes; the transfer stays as the card's income, so the card's balance holds.
    const left = data(yield* mcp.ok("list_transactions", {})).map(members);
    assert.lengthOf(left, 1);
    assert.deepInclude(left[0], { type: "income" });
    assert.strictEqual(yield* mcp.balance(card), balance);

    assert.strictEqual(yield* remove([spare]), "already_deleted");
    yield* mcp.bad("delete", { accountIds: ["nope"] }, "unknown account");
    yield* mcp.bad("delete", { accountIds: ["debt:KZT:p:anna"] }, "unknown account");
  }),
);

it.effect(
  "fetches exchange rates with 1h TTL, rejects invalid rates, and falls back to current rate",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const requested: Array<string> = [];
        let usdRate = 100;
        let kztMode:
          | "ok"
          | "empty"
          | "500"
          | "offline"
          | "negative"
          | "zero"
          | "badDate"
          | "unsorted" = "500";
        const fakeFetch: typeof fetch = (input) => {
          const url = typeof input === "string" ? input : "href" in input ? input.href : input.url;
          requested.push(url);
          if (url.endsWith("/v1/rates/840")) {
            return Promise.resolve(
              new Response(
                JSON.stringify({
                  rates: [
                    ["2026-01-01", 90],
                    ["2026-03-01", usdRate],
                  ],
                }),
                { status: 200, headers: { "Content-Type": "application/json" } },
              ),
            );
          }
          if (kztMode === "offline") {
            return Promise.reject(new TypeError("network down"));
          }
          if (kztMode === "500") {
            return Promise.resolve(new Response("error", { status: 500 }));
          }
          const payloads = {
            ok: { rates: [["2026-01-01", 0.25]] },
            empty: { rates: [] },
            negative: { rates: [["2026-01-01", -0.2]] },
            zero: { rates: [["2026-01-01", 0]] },
            badDate: { rates: [["2026-02-30", 0.25]] },
            unsorted: {
              rates: [
                ["2026-03-01", 0.25],
                ["2026-01-01", 0.2],
              ],
            },
          };
          return Promise.resolve(
            new Response(JSON.stringify(payloads[kztMode]), {
              status: 200,
              headers: { "Content-Type": "application/json" },
            }),
          );
        };

        const mcp = yield* makeClient({
          rates: Rates.layerFromServer("https://rates.test", { fetch: fakeFetch }),
        });
        // Nothing is fetched before a tool needs a rate.
        assert.deepStrictEqual(requested, []);

        // RUB never triggers a fetch.
        const rub = yield* mcp.ok("get_instrument_rates", {
          dates: ["2026-03-10"],
          instruments: ["RUB"],
        });
        assert.deepStrictEqual(data(rub), [{ date: "2026-03-10", instrument: "RUB", rate: 1 }]);
        assert.deepStrictEqual(requested, []);

        // USD fetches once and stays cached within 1 hour.
        const usd1 = yield* mcp.ok("get_instrument_rates", {
          dates: ["2025-12-01", "2026-02-01", "2026-03-10"],
          instruments: ["USD"],
        });
        assert.deepStrictEqual(
          data(usd1).map((row) => members(row)["rate"]),
          [90, 90, 100],
        );
        yield* TestClock.adjust("30 minutes");
        usdRate = 105;
        const usdStillCached = yield* mcp.ok("get_instrument_rates", {
          dates: ["2026-03-10"],
          instruments: ["USD"],
        });
        assert.deepStrictEqual(
          data(usdStillCached).map((row) => members(row)["rate"]),
          [100],
        );
        assert.deepStrictEqual(requested, ["https://rates.test/v1/rates/840"]);

        // After 1 hour the cache expires and picks up the new rate.
        yield* TestClock.adjust("31 minutes");
        const usdRefreshed = yield* mcp.ok("get_instrument_rates", {
          dates: ["2026-03-10"],
          instruments: ["USD"],
        });
        assert.deepStrictEqual(
          data(usdRefreshed).map((row) => members(row)["rate"]),
          [105],
        );
        assert.strictEqual(requested.filter((url) => url.endsWith("/840")).length, 2);

        // Failed, empty, negative, zero, invalid-date, and unsorted histories all fall back to
        // KZT's current rate (0.2) and are never cached permanently.
        for (const mode of [
          "500",
          "offline",
          "empty",
          "negative",
          "zero",
          "badDate",
          "unsorted",
        ] as const) {
          kztMode = mode;
          const res = yield* mcp.ok("get_instrument_rates", {
            dates: ["2026-02-01", "2026-03-10"],
            instruments: ["KZT"],
          });
          assert.deepStrictEqual(
            data(res).map((row) => members(row)["rate"]),
            [0.2, 0.2],
            mode,
          );
        }
        // Once valid rates appear, the next call picks them up.
        kztMode = "ok";
        const kztOk = yield* mcp.ok("get_instrument_rates", {
          dates: ["2026-03-10"],
          instruments: ["KZT"],
        });
        assert.deepStrictEqual(
          data(kztOk).map((row) => members(row)["rate"]),
          [0.25],
        );
      }),
    ),
);

it.live("bounds rate fetch concurrency and total timeout budget across multiple currencies", () =>
  Effect.scoped(
    Effect.gen(function* () {
      let inFlight = 0;
      let maxInFlight = 0;
      let aborted = 0;
      let started = 0;
      const hangingFetch: typeof fetch = (_input, init) => {
        started += 1;
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        return new Promise<Response>((_resolve, reject) => {
          const onAbort = () => {
            aborted += 1;
            inFlight -= 1;
            reject(new DOMException("Aborted", "AbortError"));
          };
          if (init?.signal?.aborted) {
            onAbort();
            return;
          }
          init?.signal?.addEventListener("abort", onAbort, { once: true });
        });
      };

      const mcp = yield* makeClient({
        setClock: false,
        extraInstruments: [
          [978, { title: "Euro", shortTitle: "EUR", symbol: "€", rate: 100 }],
          [826, { title: "Pound", shortTitle: "GBP", symbol: "£", rate: 115 }],
          [756, { title: "Franc", shortTitle: "CHF", symbol: "Fr", rate: 102 }],
          [392, { title: "Yen", shortTitle: "JPY", symbol: "¥", rate: 0.6 }],
        ],
        rates: Rates.layerFromServer("https://rates.test", {
          fetch: hangingFetch,
          maxConcurrency: 2,
          requestTimeoutMs: 50,
          callBudgetMs: 90,
        }),
      });

      const t0 = Date.now();
      const res = yield* mcp.ok("get_instrument_rates", {
        dates: ["2026-03-10"],
        instruments: ["USD", "KZT", "EUR", "GBP", "CHF", "JPY"],
      });
      const elapsed = Date.now() - t0;

      // Every currency fell back to its current rate.
      assert.deepStrictEqual(
        data(res).map((row) => members(row)["rate"]),
        [90, 0.2, 100, 115, 102, 0.6],
      );
      // Concurrency stayed within maxConcurrency (2), requests aborted on timeout, and the
      // shared call budget stopped the call well under 6 * 50ms.
      assert.isAtLeast(started, 2);
      assert.isAtMost(maxInFlight, 2);
      assert.isAtLeast(aborted, 2);
      assert.isBelow(elapsed, 250);
    }),
  ),
);

it.effect("reports uncertain write outcome without claiming nothing was saved on KeepFailed", () =>
  Effect.scoped(
    Effect.gen(function* () {
      let failure: unknown;
      const mcp = yield* makeClient({
        keeper: {
          keep: () =>
            failure !== undefined
              ? Effect.fail(new Documents.KeepFailed({ cause: failure }))
              : Effect.succeed(true),
          catchUp: Effect.void,
        },
      });
      const before = yield* count(mcp, "account");

      for (const cause of [new TypeError("fetch failed"), new ApiError(503, "unavailable")]) {
        failure = cause;
        const { error } = yield* mcp.call("upsert_accounts", {
          requestId: request1,
          accounts: [{ name: "Offline card", type: "card", instrument: "KZT" }],
        });
        assert.include(error, "could not confirm whether the change was saved");
        assert.include(error, "requestId");
        assert.notInclude(error.toLowerCase(), "nothing was saved");
      }
      assert.strictEqual(yield* count(mcp, "account"), before);
    }),
  ),
);
