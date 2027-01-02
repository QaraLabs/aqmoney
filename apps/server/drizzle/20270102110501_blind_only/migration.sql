-- The currencies, countries and banks get a table of their own, as they are: accounts refer to their ids.
CREATE TABLE `dictionary` (
	`kind` text NOT NULL,
	`id` text NOT NULL,
	`data` text NOT NULL,
	CONSTRAINT `dictionary_pk` PRIMARY KEY(`kind`, `id`)
);
--> statement-breakpoint
INSERT INTO `dictionary` (`kind`, `id`, `data`) SELECT `kind`, `id`, `data` FROM `objects` WHERE `space` = 0;--> statement-breakpoint
DELETE FROM `objects` WHERE `space` = 0;--> statement-breakpoint
DROP INDEX `deletions_stamp_idx`;--> statement-breakpoint
DROP INDEX `objects_changed_idx`;--> statement-breakpoint
DROP INDEX `objects_income_account_idx`;--> statement-breakpoint
DROP INDEX `objects_outcome_account_idx`;--> statement-breakpoint
DROP INDEX `objects_payee_idx`;--> statement-breakpoint
DROP INDEX `objects_original_payee_idx`;--> statement-breakpoint
-- What served the sign-in with an email and a password. What refers to another table goes before it.
DROP TABLE `oauth_access_token`;--> statement-breakpoint
DROP TABLE `oauth_client_resource`;--> statement-breakpoint
DROP TABLE `oauth_consent`;--> statement-breakpoint
DROP TABLE `oauth_refresh_token`;--> statement-breakpoint
DROP TABLE `oauth_client`;--> statement-breakpoint
DROP TABLE `oauth_client_assertion`;--> statement-breakpoint
DROP TABLE `oauth_resource`;--> statement-breakpoint
DROP TABLE `session`;--> statement-breakpoint
DROP TABLE `verification`;
