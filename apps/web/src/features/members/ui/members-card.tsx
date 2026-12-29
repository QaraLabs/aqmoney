import { IoKey, IoPersonAdd, IoTrash } from "react-icons/io5";
import { useForm } from "@tanstack/react-form";
import { useState } from "react";

import { Row, RowContent, RowDescription, RowTitle, RowTrailing } from "#/components/row.tsx";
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
import { toast } from "#/components/ui/toast.tsx";
import { ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import { shownError } from "#/lib/field-error.ts";
import type { Member, MemberAccounts } from "@aqmoney/core/shared/api/aqmoney/account.ts";
import { useManageMembers, useMembers } from "@aqmoney/core/shared/api/zenmoney/session.ts";
import { useUsers, userName } from "@aqmoney/core/shared/api/zenmoney/user.ts";
import { m } from "@aqmoney/core/shared/i18n/messages.js";

import { memberErrorMessage } from "../lib/error-message.ts";

// Settings, for an account kept on an AqMoney server: who shares it. Everyone sees the list; only the main user
// adds, resets a password or removes (the server refuses anyone else, and the buttons are not offered to them).
export function MembersCard() {
  const members = useMembers();
  const [adding, setAdding] = useState(false);
  const [password, setPassword] = useState<Member>();
  const [removing, setRemoving] = useState<Member>();
  if (!members.data) {
    return null;
  }
  const { user, members: list } = members.data;
  const main = list.find((member) => member.id === user)?.main ?? false;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{m.settings_members()}</CardTitle>
      </CardHeader>
      <div className="list-bleed flex flex-col">
        {list.map((member) => (
          <Row key={member.id}>
            <RowContent>
              <RowTitle>{member.name}</RowTitle>
              <RowDescription>{member.email}</RowDescription>
            </RowContent>
            <RowTrailing className="flex-row items-center gap-1">
              {member.main && <Badge variant="secondary">{m.members_main()}</Badge>}
              {member.id === user && <Badge variant="outline">{m.members_you()}</Badge>}
              {main && !member.main && (
                <>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={m.members_password_title({ name: member.name })}
                    onClick={() => setPassword(member)}
                  >
                    <IoKey />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={m.members_remove_title({ name: member.name })}
                    onClick={() => setRemoving(member)}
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
          {main ? m.members_description_main() : m.members_description()}
        </p>
        {main && (
          <Button variant="secondary" className="self-start" onClick={() => setAdding(true)}>
            <IoPersonAdd data-icon="inline-start" />
            {m.members_add()}
          </Button>
        )}
      </CardContent>
      {adding && <AddDialog onClose={() => setAdding(false)} />}
      {password && <PasswordDialog member={password} onClose={() => setPassword(undefined)} />}
      {removing && <RemoveDialog member={removing} onClose={() => setRemoving(undefined)} />}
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

function AddDialog({ onClose }: { onClose: () => void }) {
  const { add } = useManageMembers();
  const form = useForm({
    defaultValues: { name: "", email: "", password: "" },
    onSubmit: ({ value }) =>
      add.mutate(
        { name: value.name.trim(), email: value.email.trim(), password: value.password },
        {
          onSuccess: () => {
            toast.add({ title: m.members_added(), type: "success" });
            onClose();
          },
        },
      ),
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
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
            {(["name", "email", "password"] as const).map((name) => (
              <form.Field key={name} name={name} validators={{ onChange: required }}>
                {(field) => {
                  const error = shownError(field.state.meta, form.state.submissionAttempts);
                  return (
                    <Field data-invalid={error ? true : undefined}>
                      <FieldLabel htmlFor={`member-${name}`}>{m[`members_${name}`]()}</FieldLabel>
                      <Input
                        id={`member-${name}`}
                        name={name}
                        type={
                          name === "password" ? "password" : name === "email" ? "email" : "text"
                        }
                        autoComplete={name === "password" ? "new-password" : "off"}
                        value={field.state.value}
                        onChange={(event) => field.handleChange(event.target.value)}
                        onBlur={field.handleBlur}
                        aria-invalid={error ? true : undefined}
                        disabled={add.isPending}
                      />
                      {error && <FieldError>{error}</FieldError>}
                    </Field>
                  );
                }}
              </form.Field>
            ))}
            {add.error && (
              <Alert variant="destructive" role="alert">
                <AlertDescription>{memberErrorMessage(add.error)}</AlertDescription>
              </Alert>
            )}
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={onClose}>
                {m.cancel()}
              </Button>
              <Button type="submit" disabled={add.isPending}>
                {add.isPending && <Spinner data-icon="inline-start" />}
                {m.members_add()}
              </Button>
            </DialogFooter>
          </FieldGroup>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function PasswordDialog({ member, onClose }: { member: Member; onClose: () => void }) {
  const { setPassword } = useManageMembers();
  const form = useForm({
    defaultValues: { password: "" },
    onSubmit: ({ value }) =>
      setPassword.mutate(
        { id: member.id, password: value.password },
        {
          onSuccess: () => {
            toast.add({ title: m.members_password_done(), type: "success" });
            onClose();
          },
        },
      ),
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{m.members_password_title({ name: member.name })}</DialogTitle>
          <DialogDescription>
            {m.members_password_description({ name: member.name })}
          </DialogDescription>
        </DialogHeader>
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void form.handleSubmit();
          }}
        >
          <FieldGroup>
            <form.Field name="password" validators={{ onChange: required }}>
              {(field) => {
                const error = shownError(field.state.meta, form.state.submissionAttempts);
                return (
                  <Field data-invalid={error ? true : undefined}>
                    <FieldLabel htmlFor="member-new-password">{m.members_password()}</FieldLabel>
                    <Input
                      id="member-new-password"
                      type="password"
                      autoComplete="new-password"
                      value={field.state.value}
                      onChange={(event) => field.handleChange(event.target.value)}
                      onBlur={field.handleBlur}
                      aria-invalid={error ? true : undefined}
                      disabled={setPassword.isPending}
                    />
                    {error && <FieldError>{error}</FieldError>}
                  </Field>
                );
              }}
            </form.Field>
            {setPassword.error && (
              <Alert variant="destructive" role="alert">
                <AlertDescription>{memberErrorMessage(setPassword.error)}</AlertDescription>
              </Alert>
            )}
            <DialogFooter>
              <Button type="button" variant="ghost" onClick={onClose}>
                {m.cancel()}
              </Button>
              <Button type="submit" disabled={setPassword.isPending}>
                {setPassword.isPending && <Spinner data-icon="inline-start" />}
                {m.members_password_submit()}
              </Button>
            </DialogFooter>
          </FieldGroup>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const DISPOSALS = ["general", "main", "archive"] as const satisfies ReadonlyArray<MemberAccounts>;

/** Asks what becomes of the member's personal accounts, which the removal must settle. */
function RemoveDialog({ member, onClose }: { member: Member; onClose: () => void }) {
  const { remove } = useManageMembers();
  const [accounts, setAccounts] = useState<MemberAccounts>("general");
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{m.members_remove_title({ name: member.name })}</DialogTitle>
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
        {remove.error && (
          <Alert variant="destructive" role="alert">
            <AlertDescription>{memberErrorMessage(remove.error)}</AlertDescription>
          </Alert>
        )}
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose}>
            {m.cancel()}
          </Button>
          <Button
            variant="destructive"
            disabled={remove.isPending}
            onClick={() =>
              remove.mutate({ id: member.id, accounts }, { onSuccess: () => onClose() })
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
