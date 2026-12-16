CREATE TABLE `reindex_pending` (
	`kind` text NOT NULL,
	`entity_id` text NOT NULL,
	`requested_at` text NOT NULL,
	PRIMARY KEY(`kind`, `entity_id`)
);
--> statement-breakpoint
ALTER TABLE `dimensions` ADD `version` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `dimensions` ADD `updated_at` text;--> statement-breakpoint
ALTER TABLE `interfaces` ADD `version` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `interfaces` ADD `updated_at` text;--> statement-breakpoint
ALTER TABLE `interfaces` ADD `deleted_at` text;