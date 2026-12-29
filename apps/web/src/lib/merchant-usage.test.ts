import { describe, expect, it } from "vite-plus/test";

import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";
import { buildMerchant } from "#/shared/api/zenmoney/merchants.ts";

import {
  foldPayee,
  merchantUsage,
  payeeMatch,
  payeeWebsites,
  websiteDomain,
} from "./merchant-usage.ts";

const d = demoDiff(new Date(2026, 10, 18));
const transactions = d.transaction ?? [];
const merchants = d.merchant ?? [];
const accountsById = new Map((d.account ?? []).map((a) => [a.id, a]));
const M = demoIds.merchant;

describe("websiteDomain", () => {
  it("reads the registrable domain a bank wording names", () => {
    expect(websiteDomain("APPLE.COM/BILL 866-712-7753")).toBe("apple.com");
    expect(websiteDomain(null, "Оплата taxi.yandex.kz Almaty")).toBe("yandex.kz");
  });

  it("takes no name outside a real public suffix, and no e-mail host, for a website", () => {
    expect(websiteDomain("IP.IVANOV", "ул.Ленина 5", "MAGNUM CASH&CARRY 015")).toBeNull();
    expect(websiteDomain("pay to arman@gmail.com")).toBeNull();
  });
});

describe("merchantUsage", () => {
  const usage = merchantUsage(merchants, transactions, accountsById);

  it("counts live linked transactions; a typed payee without a record is not counted", () => {
    const linked = transactions.filter((t) => !t.deleted && t.merchant === M.magnum);
    expect(linked.length).toBeGreaterThan(0);
    expect(usage.get(M.magnum)?.count).toBe(linked.length);
    // soft-deleted rows do not count
    const deleted = linked.map((t) => ({ ...t, deleted: true }));
    expect(merchantUsage(merchants, deleted, accountsById).get(M.magnum)?.count).toBe(0);
  });

  it("tells a place from a person named on a debt", () => {
    expect(usage.get(M.magnum)).toMatchObject({ place: true, person: false });
    expect(usage.get(M.arman)).toMatchObject({ place: false, person: true });
  });

  it("keeps the bank's wording, and the website named most often in it", () => {
    expect(usage.get(M.magnum)?.terms).toContain(foldPayee("MAGNUM CASH&CARRY 015"));
    expect(usage.get(M.magnum)?.terms).not.toContain("magnum");
    expect(usage.get(M.wolt)?.domain).toBe("wolt.com");
    expect(usage.get(M.arman)?.domain).toBeNull();
  });

  it("falls back to a website in the payee's own name", () => {
    const shop = buildMerchant({ title: "Kaspi.kz" }, { user: 1, now: 0, id: "k" });
    expect(merchantUsage([shop], [], accountsById).get("k")?.domain).toBe("kaspi.kz");
  });
});

describe("payeeWebsites", () => {
  const website = payeeWebsites(merchants, transactions, accountsById);

  it("finds a payee's website by its name, from its wording or the name itself", () => {
    expect(website("Wolt")).toBe("wolt.com");
    expect(website("APPLE.COM/BILL")).toBe("apple.com");
    expect(website("Arman")).toBeNull();
  });
});

const words = (query: string) => foldPayee(query).split(" ");

describe("payeeMatch", () => {
  const usage = merchantUsage(merchants, transactions, accountsById).get(M.magnum);

  it("ranks the name over the bank's wording", () => {
    expect(payeeMatch("Magnum", usage, words("magn"))).toBe(0);
    expect(payeeMatch("Magnum", usage, words("cash carry"))).toBe(1);
    expect(payeeMatch("Magnum", usage, words("wolt"))).toBeNull();
  });
});
