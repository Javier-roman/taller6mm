-- Banco: ranuras de UNA réplica y exclusiones entre interfaces, con fuente, confianza y fecha (docs/banco/motor.md §3 y §4).
-- Solo CREATE: aditiva. La 0009 está reservada a otra rama; ninguna de las dos depende de la otra.
CREATE TABLE `interface_exclusions` (
	`id` text PRIMARY KEY NOT NULL,
	`slot_interface_id` text NOT NULL,
	`part_interface_id` text NOT NULL,
	`source_kind` text NOT NULL,
	`source_urls` text NOT NULL,
	`source_checked_on` text NOT NULL,
	`confidence` text NOT NULL,
	`is_demo` integer NOT NULL,
	`version` integer DEFAULT 0 NOT NULL,
	`updated_at` text,
	`deleted_at` text,
	FOREIGN KEY (`slot_interface_id`) REFERENCES `interfaces`(`id`),
	FOREIGN KEY (`part_interface_id`) REFERENCES `interfaces`(`id`),
	CONSTRAINT "interface_exclusions_distinct_ck" CHECK("interface_exclusions"."slot_interface_id" <> "interface_exclusions"."part_interface_id"),
	CONSTRAINT "interface_exclusions_source_kind_ck" CHECK("interface_exclusions"."source_kind" IN ('estandar','fabricante','manual')),
	CONSTRAINT "interface_exclusions_confidence_ck" CHECK("interface_exclusions"."confidence" IN ('high','medium','low')),
	CONSTRAINT "interface_exclusions_sourced_ck" CHECK(json_valid("interface_exclusions"."source_urls") AND json_array_length("interface_exclusions"."source_urls") BETWEEN 1 AND 8 AND json_extract("interface_exclusions"."source_urls", '$[0]') LIKE 'https://%' AND "interface_exclusions"."source_checked_on" GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `interface_exclusions_pair_uq` ON `interface_exclusions` (`slot_interface_id`,`part_interface_id`) WHERE "interface_exclusions"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `interface_exclusions_part_idx` ON `interface_exclusions` (`part_interface_id`);--> statement-breakpoint
CREATE TABLE `replica_slots` (
	`id` text PRIMARY KEY NOT NULL,
	`replica_id` text NOT NULL,
	`slot_key` text NOT NULL,
	`accepts_interface_id` text NOT NULL,
	`cardinality` text NOT NULL,
	`required` integer NOT NULL,
	`position_x` real,
	`position_y` real,
	`position_status` text DEFAULT 'ilustrativa' NOT NULL,
	`source_kind` text NOT NULL,
	`source_urls` text NOT NULL,
	`source_checked_on` text NOT NULL,
	`confidence` text NOT NULL,
	`is_demo` integer NOT NULL,
	`version` integer DEFAULT 0 NOT NULL,
	`updated_at` text,
	`deleted_at` text,
	FOREIGN KEY (`replica_id`) REFERENCES `replicas`(`id`),
	FOREIGN KEY (`accepts_interface_id`) REFERENCES `interfaces`(`id`),
	CONSTRAINT "replica_slots_key_ck" CHECK(length("replica_slots"."slot_key") BETWEEN 1 AND 64 AND "replica_slots"."slot_key" NOT GLOB '*[^a-z0-9._]*'),
	CONSTRAINT "replica_slots_cardinality_ck" CHECK("replica_slots"."cardinality" IN ('one','many')),
	CONSTRAINT "replica_slots_position_status_ck" CHECK("replica_slots"."position_status" IN ('ilustrativa','citada')),
	CONSTRAINT "replica_slots_position_ck" CHECK(("replica_slots"."position_x" IS NULL AND "replica_slots"."position_y" IS NULL) OR ("replica_slots"."position_x" IS NOT NULL AND "replica_slots"."position_y" IS NOT NULL AND "replica_slots"."position_x" BETWEEN 0 AND 1 AND "replica_slots"."position_y" BETWEEN 0 AND 1)),
	CONSTRAINT "replica_slots_source_kind_ck" CHECK("replica_slots"."source_kind" IN ('estandar','fabricante','manual')),
	CONSTRAINT "replica_slots_confidence_ck" CHECK("replica_slots"."confidence" IN ('high','medium','low')),
	CONSTRAINT "replica_slots_sourced_ck" CHECK(json_valid("replica_slots"."source_urls") AND json_array_length("replica_slots"."source_urls") BETWEEN 1 AND 8 AND json_extract("replica_slots"."source_urls", '$[0]') LIKE 'https://%' AND "replica_slots"."source_checked_on" GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `replica_slots_key_uq` ON `replica_slots` (`replica_id`,`slot_key`) WHERE "replica_slots"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `replica_slots_accepts_idx` ON `replica_slots` (`accepts_interface_id`);