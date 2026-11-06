CREATE TABLE `customer_payment_methods` (
	`id` text PRIMARY KEY NOT NULL,
	`payment_id` text NOT NULL,
	`method` text NOT NULL,
	`amount` integer NOT NULL,
	`created_at` text NOT NULL,
	FOREIGN KEY (`payment_id`) REFERENCES `customer_payments`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `customer_payment_methods_payment_id_idx` ON `customer_payment_methods` (`payment_id`);--> statement-breakpoint
-- Every existing payment had exactly one method; give it a one-row breakdown before the
-- `method` column is dropped, so past payments keep their method on the receipt and ledger.
INSERT INTO `customer_payment_methods` (`id`, `payment_id`, `method`, `amount`, `created_at`)
SELECT
  lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-' || lower(hex(randomblob(2))) || '-' || lower(hex(randomblob(2))) || '-' || lower(hex(randomblob(6))),
  `id`,
  `method`,
  `amount_received`,
  `created_at`
FROM `customer_payments`;--> statement-breakpoint
ALTER TABLE `customer_payments` DROP COLUMN `method`;