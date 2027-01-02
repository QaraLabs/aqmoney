CREATE TABLE `entries` (
	`vault` text NOT NULL,
	`seq` integer NOT NULL,
	`part` integer NOT NULL,
	`epoch` integer NOT NULL,
	`copy` integer NOT NULL,
	`prev` text NOT NULL,
	`data` blob NOT NULL,
	CONSTRAINT `entries_pk` PRIMARY KEY(`vault`, `seq`, `part`),
	CONSTRAINT `fk_entries_vault_vaults_id_fk` FOREIGN KEY (`vault`) REFERENCES `vaults`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `logins` (
	`id` text PRIMARY KEY,
	`vault` text NOT NULL,
	`member` integer NOT NULL,
	`owner` integer NOT NULL,
	`secret` blob NOT NULL,
	`keyring` blob NOT NULL,
	`handover` blob,
	CONSTRAINT `fk_logins_vault_vaults_id_fk` FOREIGN KEY (`vault`) REFERENCES `vaults`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `records` (
	`login` text NOT NULL,
	`name` text NOT NULL,
	`version` integer NOT NULL,
	`data` blob NOT NULL,
	CONSTRAINT `records_pk` PRIMARY KEY(`login`, `name`),
	CONSTRAINT `fk_records_login_logins_id_fk` FOREIGN KEY (`login`) REFERENCES `logins`(`id`) ON UPDATE CASCADE ON DELETE CASCADE
);
--> statement-breakpoint
CREATE TABLE `vaults` (
	`id` text PRIMARY KEY,
	`epoch` integer NOT NULL,
	`head` integer NOT NULL,
	`size` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `logins_member_uidx` ON `logins` (`vault`,`member`);