// A made-up receipt fetcher whose operator is always down.
export const manifest = {
  id: "beta-kz",
  countryCodes: ["KZ"],
  capabilities: { fetchReceipt: { matcher: { all: ["beta.example", { not: "skip" }] } } },
};
