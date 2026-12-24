-- What a sale or a stock operation records is final. Mistakes are corrected by
-- an opposite entry, never by editing.
CREATE TRIGGER `stock_movements_no_update` BEFORE UPDATE ON `stock_movements`
BEGIN
  SELECT RAISE(ABORT, 'stock_movements is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER `stock_movements_no_delete` BEFORE DELETE ON `stock_movements`
BEGIN
  SELECT RAISE(ABORT, 'stock_movements is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER `purchases_no_update` BEFORE UPDATE ON `purchases`
BEGIN
  SELECT RAISE(ABORT, 'purchases is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER `purchases_no_delete` BEFORE DELETE ON `purchases`
BEGIN
  SELECT RAISE(ABORT, 'purchases is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER `preparations_no_update` BEFORE UPDATE ON `preparations`
BEGIN
  SELECT RAISE(ABORT, 'preparations is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER `preparations_no_delete` BEFORE DELETE ON `preparations`
BEGIN
  SELECT RAISE(ABORT, 'preparations is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER `sales_no_update` BEFORE UPDATE ON `sales`
BEGIN
  SELECT RAISE(ABORT, 'sales is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER `sales_no_delete` BEFORE DELETE ON `sales`
BEGIN
  SELECT RAISE(ABORT, 'sales is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER `sale_items_no_update` BEFORE UPDATE ON `sale_items`
BEGIN
  SELECT RAISE(ABORT, 'sale_items is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER `sale_items_no_delete` BEFORE DELETE ON `sale_items`
BEGIN
  SELECT RAISE(ABORT, 'sale_items is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER `sale_refunds_no_update` BEFORE UPDATE ON `sale_refunds`
BEGIN
  SELECT RAISE(ABORT, 'sale_refunds is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER `sale_refunds_no_delete` BEFORE DELETE ON `sale_refunds`
BEGIN
  SELECT RAISE(ABORT, 'sale_refunds is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER `sale_refund_lines_no_update` BEFORE UPDATE ON `sale_refund_lines`
BEGIN
  SELECT RAISE(ABORT, 'sale_refund_lines is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER `sale_refund_lines_no_delete` BEFORE DELETE ON `sale_refund_lines`
BEGIN
  SELECT RAISE(ABORT, 'sale_refund_lines is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER `payments_no_update` BEFORE UPDATE ON `payments`
BEGIN
  SELECT RAISE(ABORT, 'payments is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER `payments_no_delete` BEFORE DELETE ON `payments`
BEGIN
  SELECT RAISE(ABORT, 'payments is append-only');
END;
--> statement-breakpoint
-- Last line of defence behind the services: stock can never go below zero.
CREATE TRIGGER `stock_movements_enough` BEFORE INSERT ON `stock_movements`
WHEN NEW.`quantity_milli` < 0 AND
  (SELECT coalesce(sum(`quantity_milli`), 0) FROM `stock_movements` WHERE `item_id` = NEW.`item_id`) + NEW.`quantity_milli` < 0
BEGIN
  SELECT RAISE(ABORT, 'not enough stock');
END;
--> statement-breakpoint
-- A stamp already used, or cancelled, cannot be used for another reward.
CREATE TRIGGER `sale_refund_lines_enough` BEFORE INSERT ON `sale_refund_lines`
WHEN (SELECT coalesce(sum(l.quantity), 0) FROM sale_refund_lines l WHERE l.sale_item_id = NEW.sale_item_id) + NEW.quantity
  > (SELECT i.quantity FROM sale_items i WHERE i.id = NEW.sale_item_id)
BEGIN SELECT RAISE(ABORT, 'more returned than sold'); END;--> statement-breakpoint
CREATE TRIGGER `loyalty_stamps_single_use` BEFORE UPDATE OF `redemption_id` ON `loyalty_stamps`
WHEN NEW.`redemption_id` IS NOT NULL AND (OLD.`redemption_id` IS NOT NULL OR OLD.`cancelled_at` IS NOT NULL)
BEGIN
  SELECT RAISE(ABORT, 'stamp already used');
END;
--> statement-breakpoint
-- Starting points given by the boutique. All can be changed by the administrator.
INSERT INTO `bottle_sizes` (`volume_milli`, `deduct_bottle`, `is_active`) VALUES (30000, 0, 1), (50000, 0, 1), (80000, 0, 1);
--> statement-breakpoint
-- Four different perfumes bought, the fifth free. Inactive until the administrator
-- has said which bottle may be given away.
INSERT INTO `loyalty_rules`
  (`name`, `required_count`, `distinct_perfumes`, `counts_discounted`, `reward_limit`, `is_active`, `updated_at`)
VALUES ('Le 5e parfum offert', 4, 1, 1, 'undecided', 0, 0);
