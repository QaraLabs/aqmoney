import { describe, expect, it } from "vite-plus/test";

import type { Account } from "./accounts";
import { demoDiff, demoIds } from "./fixture";
import { joinAccounts, joinCandidates, joinedRows, shownAccounts } from "./joined-accounts";

const { KZT, USD, EUR } = demoIds.instrument;
const base = (demoDiff(new Date(2026, 10, 18)).account ?? []).find(
  (a) => a.id === demoIds.account.freedomCard,
)!;
const account = (id: string, title: string, instrument: number, more: Partial<Account> = {}) => ({
  ...base,
  id,
  title,
  instrument,
  ...more,
});
const code = (a: Account) => ({ [KZT]: "KZT", [USD]: "USD", [EUR]: "EUR" })[a.instrument] ?? "";

const card = account("card", "Super Card", KZT);
const usd = account("usd", "Super Card · USD", USD);
const eur = account("eur", "Super Card · EUR", EUR);

describe("joinAccounts", () => {
  it("reads one account in several currencies out of the names, the main one first", () => {
    const joined = joinAccounts([usd, card, eur]);
    expect(joined.get("usd")?.main).toBe(card);
    expect(joined.get("card")?.accounts).toEqual([card, eur, usd]);
    expect(shownAccounts([usd, card, eur], joined)).toEqual([card]);
  });

  it.each([
    ["a name that only looks alike", { title: "Super Card USD" }],
    ["the main one's own currency", { instrument: KZT }],
    ["an archived account beside an open one", { archive: true }],
    ["another member's personal account", { role: 2 }],
    ["savings beside a card", { savings: true }],
    ["a deposit, which has terms of its own", { type: "deposit" }],
  ])("leaves out %s", (_, more) => {
    expect(joinAccounts([card, { ...usd, ...more }]).size).toBe(0);
  });

  it("leaves an account whose main one is gone on its own", () => {
    expect(joinAccounts([usd]).size).toBe(0);
  });

  it("keeps one account per currency", () => {
    expect(joinAccounts([card, usd, { ...usd, id: "usd2" }]).get("card")?.accounts).toHaveLength(2);
  });
});

it("offers accounts in other currencies that are not part of another one", () => {
  const cash = account("cash", "Cash", KZT);
  const cashUsd = account("cash-usd", "Cash · USD", USD);
  const bank = account("bank", "Bank USD", USD);
  const all = [card, eur, cash, cashUsd, bank];
  expect(joinCandidates(card, all, joinAccounts(all)).map((a) => a.id)).toEqual(["eur", "bank"]);
});

describe("joinedRows", () => {
  const bank = account("bank", "Bank USD", USD, { inBalance: false, role: 1 });

  it("names what is joined after the account and gives it the account's settings", () => {
    const rows = joinedRows({ ...card, title: "Freedom" }, [card], [bank], code);
    expect(rows.map((a) => a.title)).toEqual(["Freedom", "Freedom · USD"]);
    expect(rows[1]).toMatchObject({ id: "bank", inBalance: card.inBalance, role: card.role });
    expect(joinAccounts(rows).get("bank")?.main.id).toBe("card");
  });

  it("lets go of an account that is taken out", () => {
    const rows = joinedRows(card, [card, eur, usd], [eur], code);
    expect(rows.find((a) => a.id === "usd")?.title).toBe("Super Card USD");
    expect(
      joinAccounts(rows)
        .get("card")
        ?.accounts.map((a) => a.id),
    ).toEqual(["card", "eur"]);
  });
});
