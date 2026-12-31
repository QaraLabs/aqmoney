import { MenuView } from "@react-native-menu/menu";
import { Switch, useWindowDimensions, View } from "react-native";

import { useTheme } from "#/lib/theme.ts";

import { Icon, Mark } from "./icon.tsx";
import type { IconName } from "./icon.tsx";
import { Chevron, GUTTER, PressRow } from "./row.tsx";
import { AppText } from "./text.tsx";

/** A row's icon stands on its own colour, as in the system's Settings; one not named here is grey. */
const tints: Partial<Record<IconName, "income" | "transfer" | "caution" | "negative">> = {
  language: "transfer",
  cash: "income",
  globe: "transfer",
  calendar: "negative",
  wallet: "caution",
  card: "income",
  "swap-horizontal": "caution",
  "phone-portrait": "transfer",
  link: "income",
  flash: "caution",
  business: "transfer",
  layers: "transfer",
};

/** Where a setting's text starts beside its icon. */
export const SETTING_INSET = GUTTER + 28 + 14;

interface RowProps {
  icon?: IconName;
  label: string;
  detail?: string | undefined;
}

function Labels({ icon, label, detail, valued = false }: RowProps & { valued?: boolean }) {
  const theme = useTheme();
  return (
    <>
      {icon && <Mark name={icon} color={theme[tints[icon] ?? "faint"]} />}
      <View style={[{ gap: 2 }, valued ? { maxWidth: "65%" } : { flex: 1 }]}>
        <AppText>{label}</AppText>
        {detail && (
          <AppText size="label" tone="muted">
            {detail}
          </AppText>
        )}
      </View>
    </>
  );
}

/** A setting that opens something: its name, and what it is set to; under the name with large text, as in iOS. */
export function SettingRow({
  value,
  end = <Chevron />,
  onPress,
  ...labels
}: RowProps & { value?: string | undefined; end?: React.ReactNode; onPress?: () => void }) {
  const stacked = useWindowDimensions().fontScale > 1.25;
  const beside = !stacked && value !== undefined;
  return (
    <PressRow
      onPress={onPress}
      accessibilityLabel={[value ? `${labels.label}: ${value}` : labels.label, labels.detail]
        .filter(Boolean)
        .join(", ")}
    >
      <Labels {...labels} detail={stacked ? value : labels.detail} valued={beside} />
      {beside && (
        <AppText tone="muted" numberOfLines={1} style={{ flex: 1, textAlign: "right" }}>
          {value}
        </AppText>
      )}
      {end}
    </PressRow>
  );
}

/** A setting with a few values, picked from a menu over its row. */
export function MenuRow<T extends string>({
  options,
  value,
  onChange,
  ...labels
}: RowProps & {
  options: ReadonlyArray<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
}) {
  const theme = useTheme();
  return (
    <MenuView
      actions={options.map((option) => ({
        id: option.value,
        title: option.label,
        state: option.value === value ? "on" : "off",
      }))}
      onPressAction={({ nativeEvent: { event } }) => {
        const next = options.find((option) => option.value === event);
        if (next && next.value !== value) {
          onChange(next.value);
        }
      }}
    >
      <SettingRow
        {...labels}
        value={options.find((option) => option.value === value)?.label}
        end={<Icon name="chevron-expand" size={13} weight="semibold" color={theme.faint} />}
      />
    </MenuView>
  );
}

export function SwitchRow({
  value,
  onChange,
  disabled = false,
  flush = false,
  ...labels
}: RowProps & {
  value: boolean;
  onChange: (on: boolean) => void;
  disabled?: boolean;
  /** Stands inside a screen's own margins. */
  flush?: boolean;
}) {
  const theme = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 14,
        minHeight: 44,
        paddingVertical: 7,
        paddingHorizontal: flush ? 0 : GUTTER,
      }}
    >
      <Labels {...labels} />
      <Switch
        accessibilityLabel={labels.label}
        accessibilityHint={labels.detail}
        value={value}
        disabled={disabled}
        onValueChange={onChange}
        trackColor={{ true: theme.income }}
      />
    </View>
  );
}
