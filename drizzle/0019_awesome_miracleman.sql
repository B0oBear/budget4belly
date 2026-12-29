CREATE TABLE `recipe_tags` (
	`user_id` integer NOT NULL,
	`recipe_id` text NOT NULL,
	`tag` text NOT NULL,
	PRIMARY KEY(`user_id`, `recipe_id`, `tag`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
