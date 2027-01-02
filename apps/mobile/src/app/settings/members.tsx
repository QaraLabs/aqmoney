import { useState } from "react";
import { ActivityIndicator, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { aqmoneyErrorMessage } from "@aqmoney/core/connect/error-message.ts";
import type { Disposal, Person } from "@aqmoney/core/shared/api/aqmoney/account.ts";
import {
  useBackend,
  useManagePeople,
  usePeople,
} from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { useUsers, userName } from "@aqmoney/core/shared/api/zenmoney/user.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { Button, IconButton } from "#/components/button.tsx";
import { Field } from "#/components/field.tsx";
import { Group } from "#/components/group.tsx";
import { Notice } from "#/components/notice.tsx";
import { GUTTER } from "#/components/row.tsx";
import { StackScreen } from "#/components/screen.tsx";
import { Segmented } from "#/components/segmented.tsx";
import { PickerSheet } from "#/components/sheet.tsx";
import { AppText } from "#/components/text.tsx";
import { KeyView } from "#/connect/key-view.tsx";
import { refused } from "#/lib/haptics.ts";
import { useTheme } from "#/lib/theme.ts";
import { useLocale } from "#/lib/use-locale.ts";

const nameOf = ({ name, owner }: Person) => name ?? (owner ? m.members_owner() : "");

const sheetBody = {
  gap: 16,
  paddingHorizontal: GUTTER,
  paddingTop: 4,
  paddingBottom: 40,
} as const;

export default function MembersScreen() {
  useLocale();
  const insets = useSafeAreaInsets();
  const backend = useBackend();
  return (
    <StackScreen title={m.settings_members()}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ gap: 24, paddingTop: 12, paddingBottom: insets.bottom + 24 }}
      >
        {backend === "aqmoney" ? <AqMoneyMembers /> : <ZenMoneyMembers />}
      </ScrollView>
    </StackScreen>
  );
}

function Badge({ label, accent = false }: { label: string; accent?: boolean }) {
  const theme = useTheme();
  return (
    <View
      style={{
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 999,
        backgroundColor: accent ? theme.selected : theme.raised,
      }}
    >
      <AppText size="caption" weight="medium" tone={accent ? "text" : "muted"}>
        {label}
      </AppText>
    </View>
  );
}

function AqMoneyMembers() {
  const theme = useTheme();
  const { data, isPending, error } = usePeople();
  const [adding, setAdding] = useState(false);
  const [again, setAgain] = useState<Person>();
  const [removing, setRemoving] = useState<Person>();

  const people = data?.people ?? [];
  const user = data?.user;
  const owner = people.find((person) => person.id === user)?.owner ?? false;

  return (
    <>
      {isPending && (
        <View style={{ paddingVertical: 24, alignItems: "center" }}>
          <ActivityIndicator color={theme.muted} />
        </View>
      )}
      {!isPending && (error || !data) && (
        <View style={{ paddingHorizontal: GUTTER }}>
          <Notice>{error ? aqmoneyErrorMessage(error) : m.members_error_failed()}</Notice>
        </View>
      )}
      {data && (
        <>
          <Group note={owner ? m.members_description_main() : m.members_description()}>
            {people.map((person) => {
              const name = nameOf(person);
              const manageable = owner && !person.owner;
              return (
                <View
                  key={person.id}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 8,
                    minHeight: 52,
                    paddingLeft: GUTTER,
                    paddingRight: manageable ? 4 : GUTTER,
                    paddingVertical: 8,
                  }}
                >
                  <AppText numberOfLines={1} style={{ flex: 1 }}>
                    {name}
                  </AppText>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    {person.owner && <Badge label={m.members_main()} accent />}
                    {person.id === user && <Badge label={m.members_you()} />}
                    {manageable && (
                      <>
                        <IconButton
                          name="key"
                          size={19}
                          label={m.members_again({ name })}
                          onPress={() => setAgain(person)}
                        />
                        <IconButton
                          name="trash"
                          size={19}
                          color={theme.negative}
                          label={m.members_remove_title({ name })}
                          onPress={() => setRemoving(person)}
                        />
                      </>
                    )}
                  </View>
                </View>
              );
            })}
          </Group>
          {owner && (
            <View style={{ paddingHorizontal: GUTTER }}>
              <Button variant="secondary" icon="person-add" onPress={() => setAdding(true)}>
                {m.members_add()}
              </Button>
            </View>
          )}
        </>
      )}
      <PickerSheet open={adding} title={m.members_add()} onClose={() => setAdding(false)}>
        {adding && <AddMemberSheet onClose={() => setAdding(false)} />}
      </PickerSheet>
      <PickerSheet
        open={again !== undefined}
        title={again ? m.members_again({ name: nameOf(again) }) : ""}
        onClose={() => setAgain(undefined)}
      >
        {again && <AgainMemberSheet person={again} onClose={() => setAgain(undefined)} />}
      </PickerSheet>
      <PickerSheet
        open={removing !== undefined}
        title={removing ? m.members_remove_title({ name: nameOf(removing) }) : ""}
        onClose={() => setRemoving(undefined)}
      >
        {removing && <RemoveMemberSheet person={removing} onClose={() => setRemoving(undefined)} />}
      </PickerSheet>
    </>
  );
}

function ZenMoneyMembers() {
  const { data: users } = useUsers();
  if (!users || users.length < 2) {
    return null;
  }
  return (
    <Group note={m.members_zenmoney_description()}>
      {users.map((user, index) => (
        <View
          key={user.id}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            minHeight: 52,
            paddingHorizontal: GUTTER,
            paddingVertical: 8,
          }}
        >
          <AppText numberOfLines={1} style={{ flex: 1 }}>
            {user.login || userName(user)}
          </AppText>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            {user.parent === null && <Badge label={m.members_main()} accent />}
            {index === 0 && <Badge label={m.members_you()} />}
          </View>
        </View>
      ))}
    </Group>
  );
}

function KeyForSheet({ name, text, onClose }: { name: string; text: string; onClose: () => void }) {
  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={sheetBody}>
      <AppText size="section" accessibilityRole="header">
        {m.members_key_title({ name })}
      </AppText>
      <AppText tone="muted">{m.members_key_description()}</AppText>
      <KeyView text={text} given />
      <Button variant="secondary" onPress={onClose}>
        {m.close()}
      </Button>
    </ScrollView>
  );
}

function AddMemberSheet({ onClose }: { onClose: () => void }) {
  const { invite } = useManagePeople();
  const [name, setName] = useState("");
  const [asked, setAsked] = useState(false);

  if (invite.data !== undefined) {
    return <KeyForSheet name={invite.variables ?? ""} text={invite.data} onClose={onClose} />;
  }

  const submit = () => {
    setAsked(true);
    const trimmed = name.trim();
    if (trimmed === "" || invite.isPending) {
      if (trimmed === "") {
        refused();
      }
      return;
    }
    invite.mutate(trimmed);
  };

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      contentContainerStyle={sheetBody}
    >
      <AppText tone="muted">{m.members_add_description()}</AppText>
      <Field
        label={m.members_name()}
        autoCapitalize="words"
        value={name}
        onChangeText={setName}
        editable={!invite.isPending}
        error={asked && name.trim() === "" ? m.members_required() : undefined}
        autoFocus
        returnKeyType="go"
        onSubmitEditing={submit}
      />
      {invite.error && <Notice>{aqmoneyErrorMessage(invite.error)}</Notice>}
      <Button busy={invite.isPending} disabled={invite.isPending} onPress={submit}>
        {m.members_add()}
      </Button>
    </ScrollView>
  );
}

function AgainMemberSheet({ person, onClose }: { person: Person; onClose: () => void }) {
  const { inviteAgain } = useManagePeople();
  const name = nameOf(person);

  if (inviteAgain.data !== undefined) {
    return <KeyForSheet name={name} text={inviteAgain.data} onClose={onClose} />;
  }

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={sheetBody}>
      <AppText tone="muted">{m.members_again_description()}</AppText>
      {inviteAgain.error && <Notice>{aqmoneyErrorMessage(inviteAgain.error)}</Notice>}
      <Button
        busy={inviteAgain.isPending}
        disabled={inviteAgain.isPending}
        onPress={() => inviteAgain.mutate(person.id)}
      >
        {m.members_again_submit()}
      </Button>
    </ScrollView>
  );
}

function RemoveMemberSheet({ person, onClose }: { person: Person; onClose: () => void }) {
  const { remove } = useManagePeople();
  const [accounts, setAccounts] = useState<Disposal>("general");

  return (
    <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={sheetBody}>
      <AppText tone="muted">{m.members_remove_description()}</AppText>
      <View style={{ gap: 8 }}>
        <AppText size="label" tone="muted">
          {m.members_remove_accounts()}
        </AppText>
        <Segmented
          label={m.members_remove_accounts()}
          value={accounts}
          onChange={setAccounts}
          options={[
            { value: "general", label: m.members_remove_general() },
            { value: "main", label: m.members_remove_main() },
            { value: "archive", label: m.members_remove_archive() },
          ]}
        />
      </View>
      {remove.error && <Notice>{aqmoneyErrorMessage(remove.error)}</Notice>}
      <Button
        variant="destructive"
        busy={remove.isPending}
        disabled={remove.isPending}
        onPress={() => remove.mutate({ id: person.id, accounts }, { onSuccess: () => onClose() })}
      >
        {m.members_remove()}
      </Button>
    </ScrollView>
  );
}
