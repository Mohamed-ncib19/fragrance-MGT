CREATE TABLE `loyalty_rule_products` (
	`rule_id` integer NOT NULL,
	`product_id` integer NOT NULL,
	PRIMARY KEY(`rule_id`, `product_id`),
	FOREIGN KEY (`rule_id`) REFERENCES `loyalty_rules`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`product_id`) REFERENCES `products`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
CREATE TABLE `loyalty_rule_volumes` (
	`rule_id` integer NOT NULL,
	`volume_milli` integer NOT NULL,
	PRIMARY KEY(`rule_id`, `volume_milli`),
	FOREIGN KEY (`rule_id`) REFERENCES `loyalty_rules`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
ALTER TABLE `loyalty_rules` ADD `reward_in_selection` integer DEFAULT false NOT NULL;--> statement-breakpoint
-- The boutique decided (26 December 2026) that any bottle counts under its first
-- rule, not only different perfumes. A rule in use leaves a trace in the activity
-- log; one the owner has renamed is theirs and stays as it is.
INSERT INTO `audit_logs` (`at`, `action`, `actor_id`, `actor_name`, `entity_type`, `entity_id`, `entity_label`, `before`, `after`)
SELECT CAST(strftime('%s', 'now') AS INTEGER) * 1000, 'loyalty.rule_updated', NULL, 'Mise à jour', 'loyalty_rule', `id`, `name`, '{"differents":true}', '{"differents":false}'
FROM `loyalty_rules` WHERE `id` = 1 AND `name` = 'Le 5e parfum offert' AND `distinct_perfumes` = 1 AND `updated_at` > 0;
--> statement-breakpoint
UPDATE `loyalty_rules` SET `distinct_perfumes` = 0 WHERE `id` = 1 AND `name` = 'Le 5e parfum offert';
