CREATE TABLE `saved_preferences` (
	`user` integer NOT NULL,
	`key` text NOT NULL,
	`value` text NOT NULL,
	CONSTRAINT `saved_preferences_pk` PRIMARY KEY(`user`, `key`)
);
