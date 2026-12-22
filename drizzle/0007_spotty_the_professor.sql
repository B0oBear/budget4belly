CREATE TABLE `items` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`pack` integer NOT NULL,
	`unit` text NOT NULL,
	`each` integer,
	`aisle` text NOT NULL,
	`diet` text NOT NULL,
	`levels` text NOT NULL,
	`kcal` real NOT NULL,
	`protein` real NOT NULL,
	`has_nutrition` integer NOT NULL,
	`veg` text NOT NULL
);
