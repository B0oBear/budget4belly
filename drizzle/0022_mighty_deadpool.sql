CREATE TABLE `recipe_exchanges` (
	`user_id` integer NOT NULL,
	`recipe_id` text NOT NULL,
	`item` text NOT NULL,
	`instead` text NOT NULL,
	PRIMARY KEY(`user_id`, `recipe_id`, `item`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
