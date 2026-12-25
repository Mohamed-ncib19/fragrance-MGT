CREATE TABLE `cash_movements` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`client_ref` text,
	`session_id` integer NOT NULL,
	`amount_millimes` integer NOT NULL,
	`reason` text NOT NULL,
	`expense_id` integer,
	`at` integer NOT NULL,
	`business_date` text NOT NULL,
	`user_id` integer NOT NULL,
	FOREIGN KEY (`session_id`) REFERENCES `cash_sessions`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`expense_id`) REFERENCES `expenses`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "cash_movements_not_zero" CHECK("cash_movements"."amount_millimes" <> 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cash_movements_client_ref` ON `cash_movements` (`client_ref`);--> statement-breakpoint
CREATE INDEX `cash_movements_session_idx` ON `cash_movements` (`session_id`);--> statement-breakpoint
CREATE INDEX `cash_movements_date_idx` ON `cash_movements` (`business_date`);--> statement-breakpoint
CREATE TABLE `cash_sessions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`client_ref` text NOT NULL,
	`is_open` integer NOT NULL,
	`business_date` text NOT NULL,
	`opened_at` integer NOT NULL,
	`opened_by` integer NOT NULL,
	`opening_millimes` integer NOT NULL,
	`opening_expected_millimes` integer,
	`closed_at` integer,
	`closed_by` integer,
	`expected_millimes` integer,
	`counted_millimes` integer,
	`left_millimes` integer,
	`note` text NOT NULL,
	FOREIGN KEY (`opened_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`closed_by`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "cash_sessions_opening" CHECK("cash_sessions"."opening_millimes" >= 0),
	CONSTRAINT "cash_sessions_closed" CHECK(case when "cash_sessions"."is_open" = 1 then "cash_sessions"."closed_at" is null and "cash_sessions"."counted_millimes" is null and "cash_sessions"."expected_millimes" is null and "cash_sessions"."left_millimes" is null else "cash_sessions"."closed_at" is not null and "cash_sessions"."closed_by" is not null and "cash_sessions"."expected_millimes" is not null and "cash_sessions"."counted_millimes" >= 0 and "cash_sessions"."left_millimes" between 0 and "cash_sessions"."counted_millimes" end)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cash_sessions_client_ref` ON `cash_sessions` (`client_ref`);--> statement-breakpoint
CREATE UNIQUE INDEX `cash_sessions_single_open` ON `cash_sessions` (`is_open`) WHERE is_open = 1;--> statement-breakpoint
CREATE INDEX `cash_sessions_date_idx` ON `cash_sessions` (`business_date`);--> statement-breakpoint
CREATE TABLE `expense_categories` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`name_key` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `expense_categories_name_key` ON `expense_categories` (`name_key`);--> statement-breakpoint
CREATE TABLE `expenses` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`client_ref` text,
	`category_id` integer NOT NULL,
	`amount_millimes` integer NOT NULL,
	`description` text NOT NULL,
	`business_date` text NOT NULL,
	`at` integer NOT NULL,
	`user_id` integer NOT NULL,
	`cancels_id` integer,
	FOREIGN KEY (`category_id`) REFERENCES `expense_categories`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`cancels_id`) REFERENCES `expenses`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "expenses_sign" CHECK("expenses"."amount_millimes" <> 0 and ("expenses"."amount_millimes" < 0) = ("expenses"."cancels_id" is not null))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `expenses_client_ref` ON `expenses` (`client_ref`);--> statement-breakpoint
CREATE UNIQUE INDEX `expenses_cancels` ON `expenses` (`cancels_id`);--> statement-breakpoint
CREATE INDEX `expenses_date_idx` ON `expenses` (`business_date`);--> statement-breakpoint
CREATE TABLE `variant_costs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`variant_id` integer NOT NULL,
	`cost_millimes` integer NOT NULL,
	`effective_from` text NOT NULL,
	`at` integer NOT NULL,
	`user_id` integer NOT NULL,
	FOREIGN KEY (`variant_id`) REFERENCES `product_variants`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "variant_costs_positive" CHECK("variant_costs"."cost_millimes" >= 0)
);
--> statement-breakpoint
CREATE INDEX `variant_costs_variant_idx` ON `variant_costs` (`variant_id`,`id`);--> statement-breakpoint
ALTER TABLE `business_settings` ADD `vat_percent` integer;--> statement-breakpoint
ALTER TABLE `business_settings` ADD `show_tax_id` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `payments` ADD `session_id` integer REFERENCES cash_sessions(id);--> statement-breakpoint
CREATE INDEX `payments_session_idx` ON `payments` (`session_id`);--> statement-breakpoint
ALTER TABLE `sale_items` ADD `vat_millimes` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `sale_refund_lines` ADD `vat_millimes` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `sale_refunds` ADD `vat_millimes` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX `sale_refunds_date_idx` ON `sale_refunds` (`business_date`);--> statement-breakpoint
ALTER TABLE `sales` ADD `vat_percent` integer;--> statement-breakpoint
ALTER TABLE `sales` ADD `vat_millimes` integer DEFAULT 0 NOT NULL;