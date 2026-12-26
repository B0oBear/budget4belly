CREATE TABLE `products` (
	`id` integer PRIMARY KEY NOT NULL,
	`sku` text NOT NULL,
	`store` text NOT NULL,
	`name` text NOT NULL,
	`url` text,
	`price` integer NOT NULL,
	`was` integer,
	`member` integer,
	`unit_price` text,
	`offer` text,
	`seen` text NOT NULL,
	`item` text,
	`pack` real,
	`rough` integer DEFAULT false NOT NULL,
	`fixed` integer DEFAULT false NOT NULL,
	`gone` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `products_sku_unique` ON `products` (`sku`);--> statement-breakpoint
CREATE INDEX `products_item` ON `products` (`item`);--> statement-breakpoint
ALTER TABLE `base_prices` DROP COLUMN `source`;--> statement-breakpoint
ALTER TABLE `base_prices` DROP COLUMN `shop`;