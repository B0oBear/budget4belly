CREATE TABLE `food_needs` (
	`user_id` integer PRIMARY KEY NOT NULL,
	`diet` text NOT NULL,
	`allergies` text NOT NULL,
	`intolerances` text NOT NULL,
	`avoid` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);

--> statement-breakpoint
CREATE TABLE `week_budgets` (
	`user_id` integer NOT NULL,
	`week` text NOT NULL,
	`min` integer NOT NULL,
	`max` integer NOT NULL,
	PRIMARY KEY(`user_id`, `week`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);

--> statement-breakpoint
ALTER TABLE `settings` DROP COLUMN `diet`;