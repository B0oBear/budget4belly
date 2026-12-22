CREATE TABLE `stock` (
	`user_id` integer NOT NULL,
	`week` text NOT NULL,
	`item` text NOT NULL,
	`qty` real NOT NULL,
	PRIMARY KEY(`user_id`, `week`, `item`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `meals` ADD `leftover` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `settings` ADD `day_guide` integer DEFAULT true NOT NULL;