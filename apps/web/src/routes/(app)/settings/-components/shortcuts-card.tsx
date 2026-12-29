import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react";
import { useCustomHotkeys, useHotkeyRecorder } from "@tanstack/react-hotkeys";
import { useSelector } from "@tanstack/react-store";
import { useState } from "react";

import { ShortcutKeys } from "#/components/shortcut-keys.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "#/components/ui/card.tsx";
import { Field, FieldError, FieldGroup, FieldLabel, FieldTitle } from "#/components/ui/field.tsx";
import { Switch } from "#/components/ui/switch.tsx";
import { useScreens } from "#/hooks/use-screens.ts";
import { characterKeyShortcuts } from "#/lib/device-preferences.ts";
import { hideGroupShortcut, shortcuts, useShortcutCaps, type Shortcut } from "#/lib/shortcuts.ts";
import { m } from "#/shared/i18n/messages.js";

// keys that press buttons, move focus or walk lists, which a shortcut must not take over
const RESERVED = new Set(["Enter", "Space", "Tab", "ArrowUp", "ArrowDown", "Home", "End"]);

/** The reader's shortcuts, grouped, each reassigned by pressing the new keys. */
export function ShortcutsCard() {
  const characterKeys = useSelector(characterKeyShortcuts.atom);
  const caps = useShortcutCaps();
  const screens = useScreens();
  const { customHotkeys, findConflicts, setCustomHotkey, resetCustomHotkey, resetCustomHotkeys } =
    useCustomHotkeys();
  const [target, setTarget] = useState<Shortcut["id"]>();
  const [error, setError] = useState<string>();

  // `close` stays on Escape, which is also what cancels a recording
  const groups: { title: string; rows: (readonly [Shortcut, string])[] }[] = [
    {
      title: m.settings_shortcuts_screens(),
      rows: screens.map(({ shortcut, label }) => [shortcut, label] as const),
    },
    {
      title: m.settings_shortcuts_general(),
      rows: [
        [shortcuts.palette, m.palette_title()],
        [shortcuts.newTransaction, m.transactions_new()],
        [shortcuts.search, m.shortcut_search()],
        [shortcuts.filter, m.tx_filter()],
        [shortcuts.togglePanel, m.shortcut_panel()],
        [shortcuts.settings, m.nav_settings()],
        [shortcuts.categories, m.categories_title()],
        [shortcuts.payees, m.payees_title()],
        [shortcuts.syncNow, m.sync_now()],
        [shortcuts.scanReceipt, m.receipt_scan()],
        [shortcuts.switchTheme, m.shortcut_switch_theme()],
      ],
    },
    {
      title: m.settings_shortcuts_balances(),
      rows: [
        [hideGroupShortcut.accounts, m.accounts_group_accounts()],
        [hideGroupShortcut.savings, m.accounts_group_savings()],
        [hideGroupShortcut.debts, m.accounts_group_debts()],
        [hideGroupShortcut.loans, m.accounts_group_loans()],
        [hideGroupShortcut.reserves, m.accounts_group_reserves()],
      ],
    },
    {
      title: m.settings_shortcuts_lists(),
      rows: [
        [shortcuts.moveDown, m.shortcut_move_down()],
        [shortcuts.moveUp, m.shortcut_move_up()],
        [shortcuts.select, m.shortcut_select()],
        [shortcuts.selectRange, m.shortcut_select_range()],
        [shortcuts.save, m.shortcut_save()],
      ],
    },
    {
      title: m.settings_shortcuts_periods(),
      rows: [
        [shortcuts.previousMonth, m.shortcut_previous_month()],
        [shortcuts.nextMonth, m.shortcut_next_month()],
        [shortcuts.switchKind, m.shortcut_switch_kind()],
      ],
    },
  ];
  const nameOf = (id: string) =>
    groups.flatMap((group) => group.rows).find(([shortcut]) => shortcut.id === id)?.[1] ??
    m.close();

  // the default may have been given to another action since: restoring it must not double it
  const reset = (id: Shortcut["id"]) => {
    const { defaultHotkey } = shortcuts[id];
    const [conflict] = defaultHotkey ? findConflicts(id, defaultHotkey) : [];
    setTarget(id);
    setError(conflict && m.shortcut_taken({ name: nameOf(conflict.id) }));
    if (!conflict) resetCustomHotkey(id);
  };

  const recorder = useHotkeyRecorder({
    validate: (hotkey, context) => {
      if (!target) return false;
      const [conflict] = findConflicts(target, hotkey, context);
      const message = RESERVED.has(hotkey)
        ? m.shortcut_reserved()
        : conflict && m.shortcut_taken({ name: nameOf(conflict.id) });
      setError(message);
      return !message;
    },
    onRecord: (hotkey, context) => {
      if (target) setCustomHotkey(target, hotkey, context);
    },
    onClear: () => {
      if (target) setCustomHotkey(target, null);
    },
    onCancel: () => setError(undefined),
  });

  const record = (id: Shortcut["id"]) => {
    setTarget(id);
    setError(undefined);
    recorder.startRecording();
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{m.settings_keyboard()}</CardTitle>
        <CardDescription>{m.settings_shortcuts_description()}</CardDescription>
      </CardHeader>
      <CardContent>
        <FieldGroup className="gap-5">
          <Field orientation="horizontal" className="justify-between">
            <FieldLabel htmlFor="character-keys">{m.settings_character_keys()}</FieldLabel>
            <Switch
              id="character-keys"
              checked={characterKeys}
              onCheckedChange={(checked) => characterKeyShortcuts.set(checked)}
            />
          </Field>
          {groups.map((group) => (
            <Field key={group.title}>
              <FieldTitle>{group.title}</FieldTitle>
              <dl className="flex flex-col gap-1">
                {group.rows.map(([{ id }, name]) => {
                  const recording = recorder.isRecording && target === id;
                  const keys = caps(shortcuts[id]);
                  return (
                    <div key={id} className="flex flex-col gap-1">
                      <div className="flex items-center gap-2">
                        <dt className="mr-auto">{name}</dt>
                        <dd className="flex items-center gap-1">
                          {id in customHotkeys && (
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label={m.shortcut_reset({ name })}
                              onClick={() => reset(id)}
                            >
                              <ArrowCounterClockwiseIcon />
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            size="sm"
                            aria-label={m.shortcut_change({ name })}
                            aria-pressed={recording}
                            onClick={() => record(id)}
                          >
                            {recording ? (
                              m.shortcut_press()
                            ) : keys ? (
                              <ShortcutKeys keys={keys} />
                            ) : (
                              m.shortcut_unassigned()
                            )}
                          </Button>
                        </dd>
                      </div>
                      {target === id && error && <FieldError>{error}</FieldError>}
                    </div>
                  );
                })}
              </dl>
            </Field>
          ))}
          {Object.keys(customHotkeys).length > 0 && (
            <Button variant="secondary" className="self-start" onClick={resetCustomHotkeys}>
              {m.shortcut_reset_all()}
            </Button>
          )}
        </FieldGroup>
      </CardContent>
    </Card>
  );
}
