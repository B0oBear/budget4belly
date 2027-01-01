CREATE TABLE `kitchen_log` (
	`id` integer PRIMARY KEY NOT NULL,
	`user_id` integer NOT NULL,
	`date` text NOT NULL,
	`kind` text NOT NULL,
	`name` text NOT NULL,
	`item` text,
	`qty` real NOT NULL,
	`worth` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `kitchen_log_user` ON `kitchen_log` (`user_id`,`date`);--> statement-breakpoint
ALTER TABLE `kitchen` ADD `counted` text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE `kitchen` ADD `use_by` text;--> statement-breakpoint
ALTER TABLE `kitchen` ADD `price` integer;--> statement-breakpoint
ALTER TABLE `kitchen` ADD `hints` integer DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE `marks` ADD `away` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `meals` ADD `cooked` text;--> statement-breakpoint
ALTER TABLE `todos` ADD `away` integer DEFAULT false NOT NULL;