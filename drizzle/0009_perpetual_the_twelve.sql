CREATE TABLE `ratings` (
	`user_id` integer NOT NULL,
	`recipe_id` text NOT NULL,
	`rating` text NOT NULL,
	PRIMARY KEY(`user_id`, `recipe_id`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
