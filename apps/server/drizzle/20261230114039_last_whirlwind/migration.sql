DROP INDEX `objects_outcome_account_idx`;--> statement-breakpoint
DROP INDEX `objects_payee_idx`;--> statement-breakpoint
DROP INDEX `objects_original_payee_idx`;--> statement-breakpoint
CREATE INDEX `zen_users_parent_idx` ON `zen_users` (`parent`);--> statement-breakpoint
CREATE INDEX `objects_outcome_account_idx` ON `objects` (`space`,(data->>'$.outcomeAccount')) WHERE kind = 'transaction' AND data->>'$.outcomeAccount' IS NOT NULL AND data->>'$.outcomeAccount' IS NOT data->>'$.incomeAccount';--> statement-breakpoint
CREATE INDEX `objects_payee_idx` ON `objects` (`space`,(data->>'$.payee')) WHERE kind = 'transaction' AND data->>'$.payee' IS NOT NULL AND data->>'$.payee' != '';--> statement-breakpoint
CREATE INDEX `objects_original_payee_idx` ON `objects` (`space`,(data->>'$.originalPayee')) WHERE kind = 'transaction' AND data->>'$.originalPayee' IS NOT NULL AND data->>'$.originalPayee' != '' AND data->>'$.originalPayee' IS NOT data->>'$.payee';