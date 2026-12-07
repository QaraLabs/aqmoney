// A made-up receipt fetcher: it reaches no network.
export const manifest = {
  id: "alpha-kz",
  countryCodes: ["KZ"],
  capabilities: { fetchReceipt: { matcher: /^https:\/\/alpha\.example\/\?/ } },
};
