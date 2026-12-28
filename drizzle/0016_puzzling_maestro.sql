ALTER TABLE `settings` ADD `eaters` text;--> statement-breakpoint
ALTER TABLE `users` ADD `recovery_hash` text;--> statement-breakpoint
ALTER TABLE `users` ADD `sessions_from` integer DEFAULT 0 NOT NULL;