ALTER TABLE `settings` ADD `food_period` text DEFAULT 'week' NOT NULL;--> statement-breakpoint
ALTER TABLE `settings` ADD `monthly_food` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `settings` ADD `monthly_food_min` integer DEFAULT 0 NOT NULL;