CREATE TABLE `backups` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`at` integer NOT NULL,
	`kind` text NOT NULL,
	`folder` text NOT NULL,
	`file_name` text NOT NULL,
	`size_bytes` integer,
	`error` text,
	`by_name` text NOT NULL,
	`removed_at` integer,
	CONSTRAINT "backups_kind" CHECK("backups"."kind" in ('manual', 'auto', 'restore', 'migration', 'update'))
);
--> statement-breakpoint
CREATE INDEX `backups_at_idx` ON `backups` (`at`);--> statement-breakpoint
ALTER TABLE `business_settings` ADD `backup_folder` text;