CREATE TABLE `passkeys` (
	`id` text PRIMARY KEY,
	`login` text NOT NULL,
	`secret` blob NOT NULL,
	`key` blob NOT NULL,
	`about` blob NOT NULL,
	CONSTRAINT `fk_passkeys_login_logins_id_fk` FOREIGN KEY (`login`) REFERENCES `logins`(`id`) ON DELETE CASCADE
);
--> statement-breakpoint
CREATE INDEX `passkeys_login_idx` ON `passkeys` (`login`);