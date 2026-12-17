// Each line of a "statement" is a date, an amount, the account and, for what the bank calls a
// transfer, the word.
export async function scrape() {
  const files = await ZenMoney.pickDocuments(["application/pdf"], true);
  const text = (await Promise.all(files.map((file) => file.text()))).join("\n");
  const lines = text.split("\n").filter(Boolean).map((line) => line.split(" "));
  return {
    accounts: [...new Set(lines.map(([, , account]) => account))].map((id) => ({
      id,
      type: "ccard",
      title: id,
      instrument: "KZT",
      syncIds: [id],
    })),
    transactions: lines.map(([date, sum, id, transfer]) => ({
      date,
      movements: [
        { account: { id }, sum: Number(sum) },
        ...(transfer ? [{ account: { type: "ccard" }, sum: -Number(sum) }] : []),
      ],
    })),
  };
}
