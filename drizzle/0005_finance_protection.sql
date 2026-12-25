-- Money records are final, like sales. Mistakes are corrected by an opposite entry.
CREATE TRIGGER `variant_costs_no_update` BEFORE UPDATE ON `variant_costs`
BEGIN
  SELECT RAISE(ABORT, 'variant_costs is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER `variant_costs_no_delete` BEFORE DELETE ON `variant_costs`
BEGIN
  SELECT RAISE(ABORT, 'variant_costs is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER `expenses_no_update` BEFORE UPDATE ON `expenses`
BEGIN
  SELECT RAISE(ABORT, 'expenses is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER `expenses_no_delete` BEFORE DELETE ON `expenses`
BEGIN
  SELECT RAISE(ABORT, 'expenses is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER `cash_movements_no_update` BEFORE UPDATE ON `cash_movements`
BEGIN
  SELECT RAISE(ABORT, 'cash_movements is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER `cash_movements_no_delete` BEFORE DELETE ON `cash_movements`
BEGIN
  SELECT RAISE(ABORT, 'cash_movements is append-only');
END;
--> statement-breakpoint
CREATE TRIGGER `cash_sessions_no_delete` BEFORE DELETE ON `cash_sessions`
BEGIN
  SELECT RAISE(ABORT, 'cash_sessions is append-only');
END;
--> statement-breakpoint
-- The only change allowed is closing: never the opening, never a closed drawer.
CREATE TRIGGER `cash_sessions_close_once` BEFORE UPDATE ON `cash_sessions`
WHEN OLD.`is_open` = 0 OR NEW.`is_open` = 1 OR NEW.`opening_millimes` <> OLD.`opening_millimes`
  OR NEW.`opening_expected_millimes` IS NOT OLD.`opening_expected_millimes` OR NEW.`business_date` <> OLD.`business_date`
  OR NEW.`opened_at` <> OLD.`opened_at` OR NEW.`opened_by` <> OLD.`opened_by`
BEGIN
  SELECT RAISE(ABORT, 'a cash session can only be closed, once');
END;
--> statement-breakpoint
-- Nothing enters or leaves a drawer already counted.
CREATE TRIGGER `cash_movements_open_session` BEFORE INSERT ON `cash_movements`
WHEN NEW.`session_id` IS NOT NULL AND NOT EXISTS (SELECT 1 FROM `cash_sessions` WHERE `id` = NEW.`session_id` AND `is_open` = 1)
BEGIN
  SELECT RAISE(ABORT, 'the cash session is closed');
END;
--> statement-breakpoint
CREATE TRIGGER `payments_open_session` BEFORE INSERT ON `payments`
WHEN NEW.`session_id` IS NOT NULL AND NOT EXISTS (SELECT 1 FROM `cash_sessions` WHERE `id` = NEW.`session_id` AND `is_open` = 1)
BEGIN
  SELECT RAISE(ABORT, 'the cash session is closed');
END;
