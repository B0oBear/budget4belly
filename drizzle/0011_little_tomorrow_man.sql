CREATE TABLE `bill_changes` (
	`bill_id` integer NOT NULL,
	`user_id` integer NOT NULL,
	`kind` text NOT NULL,
	`date` text NOT NULL,
	`amount` integer NOT NULL,
	PRIMARY KEY(`bill_id`, `kind`, `date`),
	FOREIGN KEY (`bill_id`) REFERENCES `bills`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `bill_changes_user` ON `bill_changes` (`user_id`);--> statement-breakpoint
ALTER TABLE `bills` ADD `category` text DEFAULT 'Other' NOT NULL;--> statement-breakpoint
ALTER TABLE `bills` ADD `repeats` text DEFAULT 'month' NOT NULL;--> statement-breakpoint
ALTER TABLE `bills` ADD `due` text;--> statement-breakpoint
ALTER TABLE `bills` ADD `starts` text;--> statement-breakpoint
ALTER TABLE `bills` ADD `ends` text;