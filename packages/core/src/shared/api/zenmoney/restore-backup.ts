import type { BackupPreview } from "#/lib/backup-file.ts";

import { entityKey } from "./client.ts";
import { diffResponseSchema, ENTITY_NAMES, GLOBAL_BUDGET_TAG } from "./schema.ts";
import type { DiffPayload, DiffResponse, Reminder, ReminderMarker, Transaction } from "./schema.ts";
import { serviceIds } from "./service.ts";

type RestoreErrorCode =
  | "account_not_empty"
  | "invalid_backup_data"
  | "unknown_instrument"
  | "unconfirmed";

export class ZenMoneyRestoreError extends Error {
  constructor(
    readonly code: RestoreErrorCode,
    readonly codes: Array<string> = [],
  ) {
    super(code);
  }
}

// A backup can come from another ZenMoney profile where its UUIDs are still in use.
const newIds = (rows: ReadonlyArray<{ id: string }> = []) => {
  const ids = new Map<string, string>(rows.map((row) => [row.id, crypto.randomUUID()]));
  if (ids.size !== rows.length) {
    throw new ZenMoneyRestoreError("invalid_backup_data");
  }
  return ids;
};

const resolve = (ids: ReadonlyMap<string, string>, id: string) => {
  const mapped = ids.get(id);
  if (mapped === undefined) {
    throw new ZenMoneyRestoreError("invalid_backup_data");
  }
  return mapped;
};

export function prepareRestore(file: BackupPreview["file"], target: DiffResponse) {
  const user = target.user?.[0];
  const existingAccounts = target.account ?? [];
  const existingTags = target.tag ?? [];
  const service = serviceIds(target.reminder ?? [], existingAccounts);
  if (
    !user ||
    user.parent !== null ||
    target.user?.length !== 1 ||
    existingAccounts.some(
      (account) =>
        account.type !== "debt" &&
        !(account.type === "cash" && account.balance === 0 && account.startBalance === 0) &&
        !service.accounts.has(account.id),
    ) ||
    target.transaction?.some((row) => !row.deleted) ||
    target.reminder?.some((row) => !service.reminders.has(row.id)) ||
    target.reminderMarker?.some((row) => !service.reminders.has(row.reminder)) ||
    target.merchant?.length ||
    target.budget?.length
  ) {
    throw new ZenMoneyRestoreError("account_not_empty");
  }

  const parsed = diffResponseSchema.safeParse({
    ...file.entities,
    deletion: undefined,
    serverTimestamp: 0,
  });
  if (!parsed.success) {
    throw new ZenMoneyRestoreError("invalid_backup_data");
  }
  const backup = parsed.data;
  const codes = new Map(backup.instrument?.map((row) => [row.id, row.shortTitle]));
  const instruments = new Map(target.instrument?.map((row) => [row.shortTitle, row.id]));
  const unknown = new Set<string>();
  const currency = (id: number) => {
    const code = codes.get(id);
    const resolved = code === undefined ? undefined : instruments.get(code);
    if (resolved === undefined) {
      unknown.add(code ?? `#${id}`);
    }
    return resolved ?? id;
  };
  const owner = { user: user.id };
  const accountIds = newIds(backup.account);
  const tagIds = newIds(backup.tag);
  const merchantIds = newIds(backup.merchant);
  const reminderIds = newIds(backup.reminder);
  const markerIds = newIds(backup.reminderMarker);
  const transactionIds = newIds(backup.transaction);
  const targetDebt = existingAccounts.find((row) => row.type === "debt");
  const account = (backup.account ?? []).flatMap((row) => {
    if (row.type === "debt" && targetDebt) {
      accountIds.set(row.id, targetDebt.id);
      return [];
    }
    return [
      {
        ...row,
        ...owner,
        id: resolve(accountIds, row.id),
        instrument: currency(row.instrument),
        company: target.company?.some((company) => company.id === row.company) ? row.company : null,
        role: row.role === null ? null : user.id,
      },
    ];
  });
  const newTags = (backup.tag ?? []).filter((row) => {
    const existing = existingTags.find(
      (tag) => tag.id === row.id || (row.staticId !== null && tag.staticId === row.staticId),
    );
    if (!existing) {
      return true;
    }
    tagIds.set(row.id, existing.id);
    return false;
  });

  const merchant = (backup.merchant ?? []).map((row) => ({
    ...row,
    ...owner,
    id: resolve(merchantIds, row.id),
  }));
  const legs = (row: Reminder | ReminderMarker | Transaction) => {
    return {
      ...owner,
      merchant: row.merchant === null ? null : resolve(merchantIds, row.merchant),
      incomeAccount: row.incomeAccount === null ? null : resolve(accountIds, row.incomeAccount),
      outcomeAccount: row.outcomeAccount === null ? null : resolve(accountIds, row.outcomeAccount),
      incomeInstrument: currency(row.incomeInstrument),
      outcomeInstrument: currency(row.outcomeInstrument),
      tag: row.tag?.map((id) => resolve(tagIds, id)) ?? null,
    };
  };
  const reminder = (backup.reminder ?? []).map((row) => ({
    ...row,
    ...legs(row),
    id: resolve(reminderIds, row.id),
    incomeAccount: resolve(accountIds, row.incomeAccount),
    outcomeAccount: resolve(accountIds, row.outcomeAccount),
  }));
  const reminderMarker = (backup.reminderMarker ?? []).map((row) => ({
    ...row,
    ...legs(row),
    id: resolve(markerIds, row.id),
    reminder: resolve(reminderIds, row.reminder),
    incomeAccount: resolve(accountIds, row.incomeAccount),
    outcomeAccount: resolve(accountIds, row.outcomeAccount),
  }));
  const transaction = (backup.transaction ?? [])
    .filter((row) => !row.deleted)
    .map((row) => ({
      ...row,
      ...legs(row),
      id: resolve(transactionIds, row.id),
      opIncomeInstrument: row.opIncomeInstrument === null ? null : currency(row.opIncomeInstrument),
      opOutcomeInstrument:
        row.opOutcomeInstrument === null ? null : currency(row.opOutcomeInstrument),
      reminderMarker:
        row.reminderMarker === null ? null : (markerIds.get(row.reminderMarker) ?? null),
    }));
  const budget = (backup.budget ?? []).map((row) => ({
    ...row,
    ...owner,
    tag: row.tag === null || row.tag === GLOBAL_BUDGET_TAG ? row.tag : resolve(tagIds, row.tag),
  }));
  // The diff client can split the upload. Send parents before their subcategories.
  const tag = newTags
    .sort((a, b) => Number(a.parent !== null) - Number(b.parent !== null))
    .map((row) => ({
      ...row,
      ...owner,
      id: resolve(tagIds, row.id),
      parent: row.parent === null ? null : resolve(tagIds, row.parent),
    }));
  const settings = backup.user?.[0];
  const restoredUser = settings && {
    ...user,
    currency: currency(settings.currency),
    monthStartDay: settings.monthStartDay,
  };
  if (unknown.size) {
    throw new ZenMoneyRestoreError("unknown_instrument", [...unknown].sort());
  }
  const changes = {
    user:
      restoredUser &&
      (restoredUser.currency !== user.currency || restoredUser.monthStartDay !== user.monthStartDay)
        ? [restoredUser]
        : undefined,
    account,
    tag,
    merchant,
    reminder,
    reminderMarker,
    transaction,
    budget,
  } satisfies DiffPayload;
  const payload: DiffPayload = changes;
  for (const name of ENTITY_NAMES) {
    const rows = payload[name] ?? [];
    if (new Set(rows.map((row) => entityKey(name, row))).size !== rows.length) {
      throw new ZenMoneyRestoreError("invalid_backup_data");
    }
  }
  return changes;
}
