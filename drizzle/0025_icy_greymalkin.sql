CREATE TABLE `invites` (
	`email` text PRIMARY KEY NOT NULL,
	`code_hash` text NOT NULL,
	`until` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `invites_code_hash_unique` ON `invites` (`code_hash`);