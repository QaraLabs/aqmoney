CREATE TABLE `zenmoney_links` (
	`space` integer PRIMARY KEY,
	`cursor` integer NOT NULL,
	`zenmoney_user` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `zenmoney_synced` (
	`space` integer NOT NULL,
	`kind` text NOT NULL,
	`id` text NOT NULL,
	`hash` text NOT NULL,
	CONSTRAINT `zenmoney_synced_pk` PRIMARY KEY(`space`, `kind`, `id`)
);
