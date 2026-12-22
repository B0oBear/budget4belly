CREATE TABLE `bills` (
	`id` integer PRIMARY KEY NOT NULL,
	`user_id` integer NOT NULL,
	`name` text NOT NULL,
	`amount` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);

--> statement-breakpoint
CREATE INDEX `bills_user` ON `bills` (`user_id`);
--> statement-breakpoint
CREATE TABLE `expenses` (
	`id` integer PRIMARY KEY NOT NULL,
	`user_id` integer NOT NULL,
	`date` text NOT NULL,
	`category` text NOT NULL,
	`note` text NOT NULL,
	`amount` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);

--> statement-breakpoint
CREATE INDEX `expenses_user` ON `expenses` (`user_id`,`date`);
--> statement-breakpoint
CREATE TABLE `marks` (
	`user_id` integer NOT NULL,
	`week` text NOT NULL,
	`item` text NOT NULL,
	`state` text NOT NULL,
	PRIMARY KEY(`user_id`, `week`, `item`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);

--> statement-breakpoint
CREATE TABLE `meals` (
	`user_id` integer NOT NULL,
	`date` text NOT NULL,
	`slot` text NOT NULL,
	`recipe_id` text NOT NULL,
	PRIMARY KEY(`user_id`, `date`, `slot`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);

--> statement-breakpoint
CREATE TABLE `prices` (
	`user_id` integer NOT NULL,
	`item` text NOT NULL,
	`price` integer NOT NULL,
	PRIMARY KEY(`user_id`, `item`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);

--> statement-breakpoint
CREATE TABLE `savings` (
	`id` integer PRIMARY KEY NOT NULL,
	`user_id` integer NOT NULL,
	`date` text NOT NULL,
	`amount` integer NOT NULL,
	`week` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);

--> statement-breakpoint
CREATE UNIQUE INDEX `savings_user_week` ON `savings` (`user_id`,`week`);
--> statement-breakpoint
CREATE TABLE `settings` (
	`user_id` integer PRIMARY KEY NOT NULL,
	`currency` text NOT NULL,
	`people` integer NOT NULL,
	`diet` text NOT NULL,
	`weekly_food` integer NOT NULL,
	`monthly_income` integer NOT NULL,
	`monthly_saving` integer NOT NULL,
	`goal_name` text NOT NULL,
	`goal_target` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
