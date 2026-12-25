DROP INDEX `bottle_sizes_volume`;--> statement-breakpoint
ALTER TABLE `bottle_sizes` ADD `deleted_at` integer;--> statement-breakpoint
CREATE UNIQUE INDEX `bottle_sizes_volume` ON `bottle_sizes` (`volume_milli`) WHERE "bottle_sizes"."deleted_at" is null;--> statement-breakpoint
DROP INDEX `products_code`;--> statement-breakpoint
DROP INDEX `products_name_key`;--> statement-breakpoint
ALTER TABLE `products` ADD `deleted_at` integer;--> statement-breakpoint
CREATE UNIQUE INDEX `products_code` ON `products` (`code`) WHERE "products"."deleted_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX `products_name_key` ON `products` (`name_key`) WHERE "products"."deleted_at" is null;--> statement-breakpoint
DROP INDEX `stock_items_name_key`;--> statement-breakpoint
ALTER TABLE `stock_items` ADD `deleted_at` integer;--> statement-breakpoint
CREATE UNIQUE INDEX `stock_items_name_key` ON `stock_items` (`kind`,`name_key`) WHERE "stock_items"."deleted_at" is null;--> statement-breakpoint
DROP INDEX `suppliers_name_key`;--> statement-breakpoint
ALTER TABLE `suppliers` ADD `deleted_at` integer;--> statement-breakpoint
CREATE UNIQUE INDEX `suppliers_name_key` ON `suppliers` (`name_key`) WHERE "suppliers"."deleted_at" is null;--> statement-breakpoint
-- Nothing may come in or go out of what no longer appears anywhere.
CREATE TRIGGER `stock_movements_not_deleted` BEFORE INSERT ON `stock_movements`
WHEN (SELECT `deleted_at` FROM `stock_items` WHERE `id` = NEW.`item_id`) IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'deleted article');
END;
