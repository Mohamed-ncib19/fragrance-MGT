CREATE TABLE `bottle_sizes` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`volume_milli` integer NOT NULL,
	`deduct_bottle` integer NOT NULL,
	`bottle_item_id` integer,
	`is_active` integer NOT NULL,
	FOREIGN KEY (`bottle_item_id`) REFERENCES `stock_items`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "bottle_sizes_positive" CHECK("bottle_sizes"."volume_milli" > 0),
	CONSTRAINT "bottle_sizes_bottle" CHECK("bottle_sizes"."deduct_bottle" = 0 or "bottle_sizes"."bottle_item_id" is not null)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `bottle_sizes_volume` ON `bottle_sizes` (`volume_milli`);--> statement-breakpoint
CREATE TABLE `categories` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`name_key` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `categories_name_key` ON `categories` (`name_key`);--> statement-breakpoint
CREATE TABLE `customers` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`full_name` text NOT NULL,
	`phone` text NOT NULL,
	`phone_key` text,
	`email` text NOT NULL,
	`notes` text NOT NULL,
	`is_active` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `customers_phone_key` ON `customers` (`phone_key`);--> statement-breakpoint
CREATE TABLE `loyalty_redemptions` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`rule_id` integer NOT NULL,
	`customer_id` integer NOT NULL,
	`sale_item_id` integer NOT NULL,
	`at` integer NOT NULL,
	`cancelled_at` integer,
	FOREIGN KEY (`rule_id`) REFERENCES `loyalty_rules`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`sale_item_id`) REFERENCES `sale_items`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `loyalty_redemptions_customer_idx` ON `loyalty_redemptions` (`customer_id`);--> statement-breakpoint
CREATE INDEX `loyalty_redemptions_item_idx` ON `loyalty_redemptions` (`sale_item_id`);--> statement-breakpoint
CREATE TABLE `loyalty_rules` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`required_count` integer NOT NULL,
	`distinct_perfumes` integer NOT NULL,
	`category_id` integer,
	`min_volume_milli` integer,
	`counts_discounted` integer NOT NULL,
	`validity_days` integer,
	`reward_limit` text NOT NULL,
	`reward_max_volume_milli` integer,
	`reward_max_price_millimes` integer,
	`is_active` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "loyalty_rules_count" CHECK("loyalty_rules"."required_count" > 0),
	CONSTRAINT "loyalty_rules_decided" CHECK("loyalty_rules"."is_active" = 0 or "loyalty_rules"."reward_limit" <> 'undecided')
);
--> statement-breakpoint
CREATE TABLE `loyalty_stamps` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`rule_id` integer NOT NULL,
	`customer_id` integer NOT NULL,
	`sale_item_id` integer NOT NULL,
	`product_id` integer NOT NULL,
	`earned_at` integer NOT NULL,
	`cancelled_at` integer,
	`redemption_id` integer,
	FOREIGN KEY (`rule_id`) REFERENCES `loyalty_rules`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`sale_item_id`) REFERENCES `sale_items`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`redemption_id`) REFERENCES `loyalty_redemptions`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE INDEX `loyalty_stamps_open_idx` ON `loyalty_stamps` (`customer_id`,`rule_id`) WHERE cancelled_at is null and redemption_id is null;--> statement-breakpoint
CREATE INDEX `loyalty_stamps_item_idx` ON `loyalty_stamps` (`sale_item_id`);--> statement-breakpoint
CREATE INDEX `loyalty_stamps_redemption_idx` ON `loyalty_stamps` (`redemption_id`);--> statement-breakpoint
CREATE TABLE `payments` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`sale_id` integer NOT NULL,
	`refund_id` integer,
	`method` text NOT NULL,
	`direction` text NOT NULL,
	`amount_millimes` integer NOT NULL,
	`received_millimes` integer NOT NULL,
	`at` integer NOT NULL,
	`business_date` text NOT NULL,
	`user_id` integer NOT NULL,
	FOREIGN KEY (`sale_id`) REFERENCES `sales`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`refund_id`) REFERENCES `sale_refunds`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "payments_method" CHECK("payments"."method" in ('cash')),
	CONSTRAINT "payments_amount" CHECK("payments"."amount_millimes" > 0 and "payments"."received_millimes" >= "payments"."amount_millimes"),
	CONSTRAINT "payments_direction" CHECK(("payments"."direction" = 'out') = ("payments"."refund_id" is not null))
);
--> statement-breakpoint
CREATE INDEX `payments_sale_idx` ON `payments` (`sale_id`);--> statement-breakpoint
CREATE INDEX `payments_date_idx` ON `payments` (`business_date`);--> statement-breakpoint
CREATE TABLE `preparations` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`client_ref` text NOT NULL,
	`product_id` integer NOT NULL,
	`produced_milli` integer NOT NULL,
	`note` text NOT NULL,
	`at` integer NOT NULL,
	`business_date` text NOT NULL,
	`user_id` integer NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "preparations_produced" CHECK("preparations"."produced_milli" > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `preparations_client_ref` ON `preparations` (`client_ref`);--> statement-breakpoint
CREATE TABLE `product_variants` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`product_id` integer NOT NULL,
	`size_id` integer NOT NULL,
	`price_millimes` integer NOT NULL,
	`is_active` integer NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`size_id`) REFERENCES `bottle_sizes`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "product_variants_price" CHECK("product_variants"."price_millimes" > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `product_variants_key` ON `product_variants` (`product_id`,`size_id`);--> statement-breakpoint
CREATE TABLE `products` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`name_key` text NOT NULL,
	`brand` text NOT NULL,
	`category_id` integer,
	`description` text NOT NULL,
	`image_id` integer,
	`loyalty_eligible` integer NOT NULL,
	`is_active` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`category_id`) REFERENCES `categories`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`image_id`) REFERENCES `attachments`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `products_code` ON `products` (`code`);--> statement-breakpoint
CREATE UNIQUE INDEX `products_name_key` ON `products` (`name_key`);--> statement-breakpoint
CREATE TABLE `purchases` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`client_ref` text NOT NULL,
	`supplier_id` integer,
	`reference` text NOT NULL,
	`at` integer NOT NULL,
	`business_date` text NOT NULL,
	`user_id` integer NOT NULL,
	FOREIGN KEY (`supplier_id`) REFERENCES `suppliers`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE UNIQUE INDEX `purchases_client_ref` ON `purchases` (`client_ref`);--> statement-breakpoint
CREATE TABLE `receipt_counters` (
	`year` integer PRIMARY KEY NOT NULL,
	`last` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `sale_items` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`sale_id` integer NOT NULL,
	`variant_id` integer NOT NULL,
	`product_id` integer NOT NULL,
	`product_name` text NOT NULL,
	`volume_milli` integer NOT NULL,
	`unit_price_millimes` integer NOT NULL,
	`quantity` integer NOT NULL,
	`gross_millimes` integer NOT NULL,
	`discount_millimes` integer NOT NULL,
	`net_millimes` integer NOT NULL,
	`is_reward` integer NOT NULL,
	`bottle_item_id` integer,
	FOREIGN KEY (`sale_id`) REFERENCES `sales`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`variant_id`) REFERENCES `product_variants`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`bottle_item_id`) REFERENCES `stock_items`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "sale_items_quantity" CHECK("sale_items"."quantity" > 0),
	CONSTRAINT "sale_items_balance" CHECK("sale_items"."net_millimes" >= 0 and "sale_items"."gross_millimes" = "sale_items"."unit_price_millimes" * "sale_items"."quantity" and "sale_items"."net_millimes" = "sale_items"."gross_millimes" - "sale_items"."discount_millimes")
);
--> statement-breakpoint
CREATE INDEX `sale_items_sale_idx` ON `sale_items` (`sale_id`);--> statement-breakpoint
CREATE INDEX `sale_items_product_idx` ON `sale_items` (`product_id`);--> statement-breakpoint
CREATE TABLE `sale_refund_lines` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`refund_id` integer NOT NULL,
	`sale_item_id` integer NOT NULL,
	`quantity` integer NOT NULL,
	`amount_millimes` integer NOT NULL,
	`restocked` integer NOT NULL,
	FOREIGN KEY (`refund_id`) REFERENCES `sale_refunds`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`sale_item_id`) REFERENCES `sale_items`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "sale_refund_lines_quantity" CHECK("sale_refund_lines"."quantity" > 0 and "sale_refund_lines"."amount_millimes" >= 0)
);
--> statement-breakpoint
CREATE INDEX `sale_refund_lines_item_idx` ON `sale_refund_lines` (`sale_item_id`);--> statement-breakpoint
CREATE TABLE `sale_refunds` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`client_ref` text NOT NULL,
	`sale_id` integer NOT NULL,
	`user_id` integer NOT NULL,
	`at` integer NOT NULL,
	`business_date` text NOT NULL,
	`reason` text NOT NULL,
	`amount_millimes` integer NOT NULL,
	FOREIGN KEY (`sale_id`) REFERENCES `sales`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "sale_refunds_amount" CHECK("sale_refunds"."amount_millimes" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sale_refunds_client_ref` ON `sale_refunds` (`client_ref`);--> statement-breakpoint
CREATE INDEX `sale_refunds_sale_idx` ON `sale_refunds` (`sale_id`);--> statement-breakpoint
CREATE TABLE `sales` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`client_ref` text NOT NULL,
	`number` text NOT NULL,
	`customer_id` integer,
	`user_id` integer NOT NULL,
	`at` integer NOT NULL,
	`business_date` text NOT NULL,
	`subtotal_millimes` integer NOT NULL,
	`discount_millimes` integer NOT NULL,
	`rewards_millimes` integer NOT NULL,
	`total_millimes` integer NOT NULL,
	FOREIGN KEY (`customer_id`) REFERENCES `customers`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "sales_balance" CHECK("sales"."total_millimes" >= 0 and "sales"."total_millimes" = "sales"."subtotal_millimes" - "sales"."discount_millimes" - "sales"."rewards_millimes")
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sales_client_ref` ON `sales` (`client_ref`);--> statement-breakpoint
CREATE UNIQUE INDEX `sales_number` ON `sales` (`number`);--> statement-breakpoint
CREATE INDEX `sales_date_idx` ON `sales` (`business_date`);--> statement-breakpoint
CREATE INDEX `sales_customer_idx` ON `sales` (`customer_id`);--> statement-breakpoint
CREATE TABLE `stock_items` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`kind` text NOT NULL,
	`name` text NOT NULL,
	`name_key` text NOT NULL,
	`unit` text NOT NULL,
	`threshold_milli` integer,
	`product_id` integer,
	`is_active` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "stock_items_kind" CHECK("stock_items"."kind" in ('perfume', 'concentrate', 'alcohol', 'ingredient', 'bottle', 'packaging')),
	CONSTRAINT "stock_items_unit" CHECK("stock_items"."unit" in ('ml', 'g', 'piece')),
	CONSTRAINT "stock_items_perfume" CHECK(("stock_items"."kind" = 'perfume') = ("stock_items"."product_id" is not null))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `stock_items_name_key` ON `stock_items` (`kind`,`name_key`);--> statement-breakpoint
CREATE UNIQUE INDEX `stock_items_product` ON `stock_items` (`product_id`);--> statement-breakpoint
CREATE TABLE `stock_movements` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`item_id` integer NOT NULL,
	`quantity_milli` integer NOT NULL,
	`type` text NOT NULL,
	`at` integer NOT NULL,
	`business_date` text NOT NULL,
	`user_id` integer NOT NULL,
	`reason` text NOT NULL,
	`cost_millimes` integer,
	`client_ref` text,
	`purchase_id` integer,
	`preparation_id` integer,
	`sale_id` integer,
	`refund_id` integer,
	FOREIGN KEY (`item_id`) REFERENCES `stock_items`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`purchase_id`) REFERENCES `purchases`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`preparation_id`) REFERENCES `preparations`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`sale_id`) REFERENCES `sales`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`refund_id`) REFERENCES `sale_refunds`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "stock_movements_not_zero" CHECK("stock_movements"."quantity_milli" <> 0),
	CONSTRAINT "stock_movements_type" CHECK("stock_movements"."type" in ('initial', 'purchase', 'preparation_in', 'preparation_out', 'sale', 'sale_return', 'adjustment', 'loss', 'use')),
	CONSTRAINT "stock_movements_sign" CHECK(case when "stock_movements"."type" in ('initial', 'purchase', 'preparation_in', 'sale_return') then "stock_movements"."quantity_milli" > 0 when "stock_movements"."type" = 'adjustment' then 1 else "stock_movements"."quantity_milli" < 0 end)
);
--> statement-breakpoint
CREATE INDEX `stock_movements_item_idx` ON `stock_movements` (`item_id`,`quantity_milli`);--> statement-breakpoint
CREATE INDEX `stock_movements_date_idx` ON `stock_movements` (`business_date`);--> statement-breakpoint
CREATE INDEX `stock_movements_sale_idx` ON `stock_movements` (`sale_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `stock_movements_client_ref` ON `stock_movements` (`client_ref`);--> statement-breakpoint
CREATE TABLE `suppliers` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`name_key` text NOT NULL,
	`phone` text NOT NULL,
	`notes` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `suppliers_name_key` ON `suppliers` (`name_key`);--> statement-breakpoint
ALTER TABLE `business_settings` ADD `discount_max_percent` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `business_settings` ADD `discount_scope` text DEFAULT 'both' NOT NULL;--> statement-breakpoint
ALTER TABLE `business_settings` ADD `refund_max_days` integer;