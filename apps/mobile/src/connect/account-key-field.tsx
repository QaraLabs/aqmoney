import { getStringAsync } from "expo-clipboard";

import { readSignIn } from "@aqmoney/core/connect/account-key.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { IconButton } from "#/components/button.tsx";
import { SecretField } from "#/components/field.tsx";
import { AppText } from "#/components/text.tsx";
import { showToast } from "#/components/toast.tsx";
import { refused, succeeded } from "#/lib/haptics.ts";
import { canScanQr, scanQr } from "#/platform/qr-scanner.ts";

/** Where the reader enters, pastes or scans an AqMoney account key. */
export function AccountKeyField({
  value,
  onChange,
  disabled = false,
  error,
  help = m.account_key_help(),
  autoFocus = false,
  onSubmit,
  onScanned,
}: {
  value: string;
  onChange: (key: string) => void;
  disabled?: boolean;
  error?: string | undefined;
  help?: string;
  autoFocus?: boolean;
  onSubmit: () => void;
  /** Called when a valid account key QR code is scanned. */
  onScanned?: (key: string) => void;
}) {
  const scannerAvailable = canScanQr();

  const paste = () => {
    void getStringAsync().then((text) => {
      const trimmed = text.trim();
      if (trimmed) {
        succeeded();
        onChange(trimmed);
      }
    });
  };

  const scan = () => {
    void scanQr(m.account_key_scan_qr(), m.account_key_scan_description()).then((result) => {
      if (result.status === "cancelled") {
        return;
      }
      if (result.status !== "scanned") {
        refused();
        showToast({ title: m.receipt_camera_denied(), tone: "error" });
        return;
      }
      if (!readSignIn(result.code)) {
        refused();
        showToast({ title: m.account_key_scan_wrong(), tone: "error" });
        return;
      }
      succeeded();
      onChange(result.code);
      onScanned?.(result.code);
    });
  };

  return (
    <SecretField
      label={m.account_key()}
      show={m.account_key_show()}
      hide={m.account_key_hide()}
      placeholder="XXXX-XXXX-XXXX"
      autoCapitalize="characters"
      value={value}
      onChangeText={onChange}
      editable={!disabled}
      error={error}
      autoFocus={autoFocus}
      returnKeyType="go"
      onSubmitEditing={onSubmit}
      end={
        <>
          {value === "" && (
            <IconButton
              name="clipboard"
              label={m.account_key_paste()}
              size={19}
              disabled={disabled}
              onPress={paste}
            />
          )}
          {scannerAvailable && (
            <IconButton
              name="qr-scan"
              label={m.account_key_scan_qr()}
              size={20}
              disabled={disabled}
              onPress={scan}
            />
          )}
        </>
      }
    >
      <AppText size="label" tone="muted">
        {help}
      </AppText>
    </SecretField>
  );
}
