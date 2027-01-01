CREATE TABLE `kitchen` (
	`id` integer PRIMARY KEY NOT NULL,
	`user_id` integer NOT NULL,
	`name` text NOT NULL,
	`item` text,
	`place` text NOT NULL,
	`qty` real NOT NULL,
	`low` real,
	`lasts` integer,
	`since` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `kitchen_user` ON `kitchen` (`user_id`);--> statement-breakpoint
ALTER TABLE `stock` ADD `from_kitchen` integer DEFAULT false NOT NULL;