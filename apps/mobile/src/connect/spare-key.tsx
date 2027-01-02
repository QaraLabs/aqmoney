import { createAtom, useSelector } from "@tanstack/react-store";
import { useEffect } from "react";
import { ScrollView, View } from "react-native";

import { useAccountKey, useSession } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Button } from "#/components/button.tsx";
import { OnSheet } from "#/components/group.tsx";
import { GUTTER } from "#/components/row.tsx";
import { PickerSheet } from "#/components/sheet.tsx";
import { AppText } from "#/components/text.tsx";
import { useLocale } from "#/lib/use-locale.ts";

import { KeyView } from "./key-view.tsx";

const offered = createAtom(false);

/** For an account with a new key: the app offers to keep it, over whatever page it opened on. */
export const offerSpareKey = (): void => offered.set(true);

/** The key of an account that has just got it, for when this phone is not at hand. */
export function SpareKey() {
  useLocale();
  const session = useSession();
  const want = useSelector(offered);
  const openSession = session === "ready" || session === "expired";

  useEffect(() => {
    if (session === "empty" || session === "demo") {
      offered.set(false);
    }
  }, [session]);

  const open = want && openSession;
  const close = () => offered.set(false);

  return (
    <PickerSheet open={open} title={m.spare_title()} onClose={close}>
      {open && (
        <OnSheet value>
          <ScrollView
            contentInsetAdjustmentBehavior="automatic"
            contentContainerStyle={{
              gap: 16,
              paddingHorizontal: GUTTER,
              paddingTop: 4,
              paddingBottom: 40,
            }}
          >
            <AppText tone="muted">{m.spare_description()}</AppText>
            <Key onSaved={close} />
            <View style={{ alignItems: "center" }}>
              <Button small variant="quiet" onPress={close}>
                {m.spare_later()}
              </Button>
            </View>
          </ScrollView>
        </OnSheet>
      )}
    </PickerSheet>
  );
}

function Key({ onSaved }: { onSaved: () => void }) {
  const { data } = useAccountKey();
  return data ? <KeyView text={data} onSaved={onSaved} /> : null;
}
