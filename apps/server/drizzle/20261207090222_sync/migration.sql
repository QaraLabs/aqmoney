CREATE TABLE `deletions` (
	`seq` integer PRIMARY KEY,
	`space` integer NOT NULL,
	`object` text NOT NULL,
	`id` text NOT NULL,
	`stamp` integer NOT NULL,
	CONSTRAINT `deletions_object_unique` UNIQUE(`space`,`object`,`id`)
);
--> statement-breakpoint
CREATE TABLE `objects` (
	`space` integer NOT NULL,
	`kind` text NOT NULL,
	`id` text NOT NULL,
	`changed` integer NOT NULL,
	`data` text NOT NULL,
	CONSTRAINT `objects_pk` PRIMARY KEY(`space`, `kind`, `id`)
);
--> statement-breakpoint
CREATE TABLE `rates` (
	`instrument` integer NOT NULL,
	`date` text NOT NULL,
	`rate` text NOT NULL,
	CONSTRAINT `rates_pk` PRIMARY KEY(`instrument`, `date`)
);
--> statement-breakpoint
CREATE TABLE `zen_users` (
	`id` integer PRIMARY KEY,
	`auth_user_id` text NOT NULL UNIQUE,
	CONSTRAINT `fk_zen_users_auth_user_id_user_id_fk` FOREIGN KEY (`auth_user_id`) REFERENCES `user`(`id`)
);
--> statement-breakpoint
ALTER TABLE `user` ADD `currency` text DEFAULT 'USD' NOT NULL;--> statement-breakpoint
ALTER TABLE `user` ADD `country_code` text;--> statement-breakpoint
CREATE INDEX `deletions_stamp_idx` ON `deletions` (`space`,`stamp`);--> statement-breakpoint
CREATE INDEX `objects_changed_idx` ON `objects` (`space`,`changed`);--> statement-breakpoint
CREATE INDEX `objects_income_account_idx` ON `objects` (`space`,(data->>'$.incomeAccount')) WHERE kind = 'transaction';--> statement-breakpoint
CREATE INDEX `objects_outcome_account_idx` ON `objects` (`space`,(data->>'$.outcomeAccount')) WHERE kind = 'transaction';