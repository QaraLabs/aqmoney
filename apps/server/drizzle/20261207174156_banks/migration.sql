CREATE TABLE `bank_connections` (
	`id` text PRIMARY KEY,
	`space` integer NOT NULL,
	`plugin` text NOT NULL,
	`preferences` blob NOT NULL,
	`data` blob NOT NULL,
	`last_sync` integer,
	`created` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `bank_connections_space` ON `bank_connections` (`space`);