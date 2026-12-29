declare const ZenMoney: { manifest: { id: string } };

interface Options {
  code: { format: string; value: string };
  isInBackground: boolean;
}

export async function fetchReceipt({ code, isInBackground }: Options): Promise<unknown> {
  if (!isInBackground || code.format !== "qr") {
    throw new Error("a receipt is fetched in the background, from a QR code");
  }
  if (ZenMoney.manifest.id !== "alpha-kz") {throw new Error("the manifest is the fetcher's own");}
  if (code.value.includes("missing")) {return { status: "notFound" };}
  if (code.value.includes("later")) {return { status: "pending" };}
  // As the wofd-kz fetcher answers, with made-up values.
  return {
    status: "found",
    receipt: {
      completeness: "full",
      currency: "KZT",
      operation: "sale",
      issuedAt: { date: "2026-11-27", time: "19:29:57" },
      totalAmount: "8565",
      merchant: {
        name: "Shop",
        identifiers: [{ value: "000000000000", countryCode: "KZ", scheme: "BIN" }],
        address: "Street 1",
      },
      items: [
        {
          name: "Wine",
          quantity: "1",
          unit: "pc",
          unitPrice: "8550",
          totalAmount: "8550",
          adjustments: [],
        },
        { name: "Bag", quantity: "0.5", totalAmount: "15", originalUnitPrice: "30" },
      ],
      payments: [{ method: "card", amount: "8565" }],
    },
  };
}
