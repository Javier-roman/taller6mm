ALTER TABLE `parts` ADD `version` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `parts` ADD `updated_at` text;--> statement-breakpoint
ALTER TABLE `parts` ADD `deleted_at` text;--> statement-breakpoint
ALTER TABLE `platforms` ADD `version` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `platforms` ADD `updated_at` text;--> statement-breakpoint
ALTER TABLE `platforms` ADD `deleted_at` text;