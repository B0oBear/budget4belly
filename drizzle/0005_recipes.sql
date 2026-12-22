CREATE TABLE `recipes` (
	`id` integer PRIMARY KEY NOT NULL,
	`user_id` integer NOT NULL,
	`name` text NOT NULL,
	`slot` text NOT NULL,
	`servings` integer NOT NULL,
	`portion` integer,
	`mins` integer,
	`ingredients` text NOT NULL,
	`steps` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `recipes_user` ON `recipes` (`user_id`);