DROP INDEX `customers_phone_key`;--> statement-breakpoint
ALTER TABLE `customers` ADD `deleted_at` integer;--> statement-breakpoint
CREATE UNIQUE INDEX `customers_phone_key` ON `customers` (`phone_key`) WHERE "customers"."deleted_at" is null;--> statement-breakpoint
ALTER TABLE `business_settings` ADD `disabled_features` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `business_settings` ADD `cash_since` integer;--> statement-breakpoint
-- A deleted customer is offered nowhere: a sale can no longer be in their name.
CREATE TRIGGER `sales_customer_not_deleted` BEFORE INSERT ON `sales`
WHEN (SELECT `deleted_at` FROM `customers` WHERE `id` = NEW.`customer_id`) IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'deleted customer');
END;
