CREATE TABLE `mcp_context_items` (
	`space` integer NOT NULL,
	`id` text NOT NULL,
	`type` text NOT NULL,
	`data` text NOT NULL,
	`created` integer NOT NULL,
	`changed` integer NOT NULL,
	`deleted` integer DEFAULT false NOT NULL,
	CONSTRAINT `mcp_context_items_pk` PRIMARY KEY(`space`, `id`)
);
--> statement-breakpoint
CREATE TABLE `mcp_schedules` (
	`space` integer NOT NULL,
	`id` text NOT NULL,
	CONSTRAINT `mcp_schedules_pk` PRIMARY KEY(`space`, `id`)
);
