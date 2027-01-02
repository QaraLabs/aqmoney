import { IoKey, IoPersonAdd, IoTrash } from "react-icons/io5";
import { useForm } from "@tanstack/react-form";
import { useState } from "react";

import { Row, RowContent, RowTitle, RowTrailing } from "#/components/row.tsx";
import { SegmentedControl } from "#/components/segmented-control.tsx";
import { Alert, AlertDescription } from "#/components/ui/alert.tsx";
import { Badge } from "#/components/ui/badge.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "#/components/ui/dialog.tsx";
import { Field, FieldError, FieldGroup, FieldLabel } from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import { shownError } from "#/lib/field-error.ts";
import { KeyView } from "#/features/account-key/index.ts";
import { aqmoneyErrorMessage } from "@aqmoney/core/connect/error-message.ts";
import type { Disposal, Person } from "@aqmoney/core/shared/api/aqmoney/account.ts";
import { useManagePeople, usePeople } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { useUsers, userName } from "@aqmoney/core/shared/api/zenmoney/user.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

const nameOf = ({ name, owner }: Person) => name ?? (owner ? m.members_owner() : "");

// Settings, for an AqMoney account: who shares it. Everyone sees the list; only the owner invites, gives another key or
// removes (the account refuses anyone else, and the buttons are not offered to them).
export function MembersCard() {
  const { data } = usePeople();
  const [adding, setAdding] = useState(false);
  const [again, setAgain] = useState<Person>();
  const [removing, setRemoving] = useState<Person>();
  if (!data) {
    return null;
  }
  const { people, user } = data;
  const owner = people.find((person) => person.id === user)?.owner ?? false;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{m.settings_members()}</CardTitle>
      </CardHeader>
      <div className="list-bleed flex flex-col">
        {people.map((person) => (
          <Row key={person.id}>
            <RowContent>
              <RowTitle>{nameOf(person)}</RowTitle>
            </RowContent>
            <RowTrailing className="flex-row items-center gap-1">
              {person.owner && <Badge variant="secondary">{m.members_main()}</Badge>}
              {person.id === user && <Badge variant="outline">{m.members_you()}</Badge>}
              {owner && !person.owner && (
                <>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={m.members_again({ name: nameOf(person) })}
                    onClick={() => setAgain(person)}
                  >
                    <IoKey />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={m.members_remove_title({ name: nameOf(person) })}
                    onClick={() => setRemoving(person)}
                  >
                    <IoTrash />
                  </Button>
                </>
              )}
            </RowTrailing>
          </Row>
        ))}
      </div>
      <CardContent className="flex flex-col gap-3">
        <p className="text-muted-foreground">
          {owner ? m.members_description_main() : m.members_description()}
        </p>
        {owner && (
          <Button variant="secondary" className="self-start" onClick={() => setAdding(true)}>
            <IoPersonAdd data-icon="inline-start" />
            {m.members_add()}
          </Button>
        )}
      </CardContent>
      {adding && <AddDialog onClose={() => setAdding(false)} />}
      {again && <AgainDialog person={again} onClose={() => setAgain(undefined)} />}
      {removing && <RemoveDialog person={removing} onClose={() => setRemoving(undefined)} />}
    </Card>
  );
}

export function ZenMoneyMembersCard() {
  const { data: users } = useUsers();
  if (!users || users.length < 2) {
    return null;
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle>{m.settings_members()}</CardTitle>
      </CardHeader>
      <div className="list-bleed flex flex-col">
        {users.map((user, index) => (
          <Row key={user.id}>
            <RowContent>
              <RowTitle>{user.login || userName(user)}</RowTitle>
            </RowContent>
            <RowTrailing className="flex-row items-center gap-1">
              {user.parent === null && <Badge variant="secondary">{m.members_main()}</Badge>}
              {index === 0 && <Badge variant="outline">{m.members_you()}</Badge>}
            </RowTrailing>
          </Row>
        ))}
      </div>
      <CardContent>
        <p className="text-muted-foreground">{m.members_zenmoney_description()}</p>
      </CardContent>
    </Card>
  );
}

const required = ({ value }: { value: string }) =>
  value.trim() === "" ? m.members_required() : undefined;

/** What the owner gives to the person: once this is closed nobody sees the key again, and another has to be made. */
function KeyFor({ name, text, onClose }: { name: string; text: string; onClose: () => void }) {
  return (
    <>
      <DialogHeader>
        <DialogTitle>{m.members_key_title({ name })}</DialogTitle>
        <DialogDescription>{m.members_key_description()}</DialogDescription>
      </DialogHeader>
      <KeyView text={text} given />
      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          {m.close()}
        </Button>
      </DialogFooter>
    </>
  );
}

function AddDialog({ onClose }: { onClose: () => void }) {
  const { invite } = useManagePeople();
  const form = useForm({
    defaultValues: { name: "" },
    // a refusal shows above the buttons
    onSubmit: ({ value }) => invite.mutateAsync(value.name.trim()).catch(() => {}),
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        {invite.data === undefined ? (
          <>
            <DialogHeader>
              <DialogTitle>{m.members_add()}</DialogTitle>
              <DialogDescription>{m.members_add_description()}</DialogDescription>
            </DialogHeader>
            <form
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                void form.handleSubmit();
              }}
            >
              <FieldGroup>
                <form.Field name="name" validators={{ onChange: required }}>
                  {(field) => {
                    const error = shownError(field.state.meta, form.state.submissionAttempts);
                    return (
                      <Field data-invalid={error ? true : undefined}>
                        <FieldLabel htmlFor="member-name">{m.members_name()}</FieldLabel>
                        <Input
                          id="member-name"
                          name={field.name}
                          autoComplete="off"
                          value={field.state.value}
                          onChange={(event) => field.handleChange(event.target.value)}
                          onBlur={field.handleBlur}
                          aria-invalid={error ? true : undefined}
                          disabled={invite.isPending}
                        />
                        {error && <FieldError>{error}</FieldError>}
                      </Field>
                    );
                  }}
                </form.Field>
                {invite.error && <Failed error={invite.error} />}
                <DialogFooter>
                  <Button type="button" variant="ghost" onClick={onClose}>
                    {m.cancel()}
                  </Button>
                  <Button type="submit" disabled={invite.isPending}>
                    {invite.isPending && <Spinner data-icon="inline-start" />}
                    {m.members_add()}
                  </Button>
                </DialogFooter>
              </FieldGroup>
            </form>
          </>
        ) : (
          <KeyFor name={invite.variables ?? ""} text={invite.data} onClose={onClose} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function AgainDialog({ person, onClose }: { person: Person; onClose: () => void }) {
  const { inviteAgain } = useManagePeople();
  const name = nameOf(person);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        {inviteAgain.data === undefined ? (
          <>
            <DialogHeader>
              <DialogTitle>{m.members_again({ name })}</DialogTitle>
              <DialogDescription>{m.members_again_description()}</DialogDescription>
            </DialogHeader>
            {inviteAgain.error && <Failed error={inviteAgain.error} />}
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={onClose}>
                {m.cancel()}
              </Button>
              <Button
                disabled={inviteAgain.isPending}
                onClick={() => inviteAgain.mutate(person.id)}
              >
                {inviteAgain.isPending && <Spinner data-icon="inline-start" />}
                {m.members_again_submit()}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <KeyFor name={name} text={inviteAgain.data} onClose={onClose} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function Failed({ error }: { error: unknown }) {
  return (
    <Alert variant="destructive" role="alert">
      <AlertDescription>{aqmoneyErrorMessage(error)}</AlertDescription>
    </Alert>
  );
}

const DISPOSALS = ["general", "main", "archive"] as const satisfies ReadonlyArray<Disposal>;

/** Asks what becomes of the person's own accounts, which the removal must settle. */
function RemoveDialog({ person, onClose }: { person: Person; onClose: () => void }) {
  const { remove } = useManagePeople();
  const [accounts, setAccounts] = useState<Disposal>("general");
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{m.members_remove_title({ name: nameOf(person) })}</DialogTitle>
          <DialogDescription>{m.members_remove_description()}</DialogDescription>
        </DialogHeader>
        <SegmentedControl
          aria-label={m.members_remove_accounts()}
          value={accounts}
          values={DISPOSALS}
          onValueChange={setAccounts}
          className="self-center"
        >
          <ToggleGroupItem value="general">{m.members_remove_general()}</ToggleGroupItem>
          <ToggleGroupItem value="main">{m.members_remove_main()}</ToggleGroupItem>
          <ToggleGroupItem value="archive">{m.members_remove_archive()}</ToggleGroupItem>
        </SegmentedControl>
        {remove.error && <Failed error={remove.error} />}
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose}>
            {m.cancel()}
          </Button>
          <Button
            variant="destructive"
            disabled={remove.isPending}
            onClick={() =>
              remove.mutate({ id: person.id, accounts }, { onSuccess: () => onClose() })
            }
          >
            {remove.isPending && <Spinner data-icon="inline-start" />}
            {m.members_remove()}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
