import { requireOptionalNativeModule } from "expo";

export type QrScanResult =
  | { readonly status: "scanned"; readonly code: string }
  | { readonly status: "cancelled" | "denied" | "unavailable" };

interface NativeQrScanner {
  isAvailable(): boolean;
  scan(title: string, subtitle: string): Promise<QrScanResult>;
}

const nativeQrScanner = () => requireOptionalNativeModule<NativeQrScanner>("AqMoneyQrScanner");

export const canScanQr = (): boolean => nativeQrScanner()?.isAvailable() ?? false;

export async function scanQr(title: string, subtitle: string): Promise<QrScanResult> {
  const mod = nativeQrScanner();
  if (!mod) {
    return { status: "unavailable" };
  }
  return mod.scan(title, subtitle);
}
