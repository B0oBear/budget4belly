CREATE TABLE `base_prices` (
	`item` text PRIMARY KEY NOT NULL,
	`price` integer NOT NULL,
	`source` text NOT NULL,
	`priced_on` text NOT NULL
);
