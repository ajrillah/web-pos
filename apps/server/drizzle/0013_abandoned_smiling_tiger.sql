CREATE TABLE `doc_number_counters` (
	`id` text PRIMARY KEY NOT NULL,
	`prefix` text NOT NULL,
	`day` text NOT NULL,
	`last_seq` integer NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `doc_number_counters_prefix_day_idx` ON `doc_number_counters` (`prefix`,`day`);