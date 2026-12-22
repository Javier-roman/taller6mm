-- Compatibilidad del Banco (B1, ADR-0015/0016): ranuras, monturas, adaptadores y excepciones, todas con fuente, confianza y fecha.
-- Solo CREATE: aditiva. Sin acciones de clave foránea (el comportamiento por defecto de SQLite es NO ACTION).
CREATE TABLE `adapters` (
	`id` text PRIMARY KEY NOT NULL,
	`from_interface_id` text NOT NULL,
	`to_interface_id` text NOT NULL,
	`part_id` text NOT NULL,
	`source_kind` text NOT NULL,
	`source_urls` text NOT NULL,
	`source_checked_on` text NOT NULL,
	`confidence` text NOT NULL,
	`is_demo` integer NOT NULL,
	`version` integer DEFAULT 0 NOT NULL,
	`updated_at` text,
	`deleted_at` text,
	FOREIGN KEY (`from_interface_id`) REFERENCES `interfaces`(`id`),
	FOREIGN KEY (`to_interface_id`) REFERENCES `interfaces`(`id`),
	FOREIGN KEY (`part_id`) REFERENCES `parts`(`id`),
	CONSTRAINT "adapters_distinct_ck" CHECK("adapters"."from_interface_id" <> "adapters"."to_interface_id"),
	CONSTRAINT "adapters_source_kind_ck" CHECK("adapters"."source_kind" IN ('estandar','fabricante','manual')),
	CONSTRAINT "adapters_confidence_ck" CHECK("adapters"."confidence" IN ('high','medium','low')),
	CONSTRAINT "adapters_sourced_ck" CHECK(json_valid("adapters"."source_urls") AND json_array_length("adapters"."source_urls") BETWEEN 1 AND 8 AND json_extract("adapters"."source_urls", '$[0]') LIKE 'https://%' AND "adapters"."source_checked_on" GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `adapters_from_to_part_uq` ON `adapters` (`from_interface_id`,`to_interface_id`,`part_id`) WHERE "adapters"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `adapters_from_idx` ON `adapters` (`from_interface_id`);--> statement-breakpoint
CREATE INDEX `adapters_to_idx` ON `adapters` (`to_interface_id`);--> statement-breakpoint
CREATE INDEX `adapters_part_idx` ON `adapters` (`part_id`);--> statement-breakpoint
CREATE TABLE `compat_overrides` (
	`id` text PRIMARY KEY NOT NULL,
	`part_id` text NOT NULL,
	`target_platform_id` text,
	`target_replica_id` text,
	`target_part_id` text,
	`slot_key` text,
	`verdict` text NOT NULL,
	`reason` text NOT NULL,
	`source_kind` text NOT NULL,
	`source_urls` text NOT NULL,
	`source_checked_on` text NOT NULL,
	`confidence` text NOT NULL,
	`is_demo` integer NOT NULL,
	`version` integer DEFAULT 0 NOT NULL,
	`updated_at` text,
	`deleted_at` text,
	FOREIGN KEY (`part_id`) REFERENCES `parts`(`id`),
	FOREIGN KEY (`target_platform_id`) REFERENCES `platforms`(`id`),
	FOREIGN KEY (`target_replica_id`) REFERENCES `replicas`(`id`),
	FOREIGN KEY (`target_part_id`) REFERENCES `parts`(`id`),
	CONSTRAINT "compat_overrides_one_target_ck" CHECK(("compat_overrides"."target_platform_id" IS NOT NULL) + ("compat_overrides"."target_replica_id" IS NOT NULL) + ("compat_overrides"."target_part_id" IS NOT NULL) = 1),
	CONSTRAINT "compat_overrides_verdict_ck" CHECK("compat_overrides"."verdict" IN ('compatible','compatible_con_adaptador','requiere_modificacion','incompatible','desconocido')),
	CONSTRAINT "compat_overrides_reason_ck" CHECK(length(trim("compat_overrides"."reason")) BETWEEN 1 AND 500),
	CONSTRAINT "compat_overrides_slot_key_ck" CHECK("compat_overrides"."slot_key" IS NULL OR (length("compat_overrides"."slot_key") BETWEEN 1 AND 64 AND "compat_overrides"."slot_key" NOT GLOB '*[^a-z0-9._]*')),
	CONSTRAINT "compat_overrides_source_kind_ck" CHECK("compat_overrides"."source_kind" IN ('estandar','fabricante','manual')),
	CONSTRAINT "compat_overrides_confidence_ck" CHECK("compat_overrides"."confidence" IN ('high','medium','low')),
	CONSTRAINT "compat_overrides_sourced_ck" CHECK(json_valid("compat_overrides"."source_urls") AND json_array_length("compat_overrides"."source_urls") BETWEEN 1 AND 8 AND json_extract("compat_overrides"."source_urls", '$[0]') LIKE 'https://%' AND "compat_overrides"."source_checked_on" GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]')
);
--> statement-breakpoint
CREATE INDEX `compat_overrides_part_idx` ON `compat_overrides` (`part_id`);--> statement-breakpoint
CREATE INDEX `compat_overrides_platform_idx` ON `compat_overrides` (`target_platform_id`);--> statement-breakpoint
CREATE INDEX `compat_overrides_replica_idx` ON `compat_overrides` (`target_replica_id`);--> statement-breakpoint
CREATE INDEX `compat_overrides_target_part_idx` ON `compat_overrides` (`target_part_id`);--> statement-breakpoint
CREATE TABLE `mounts` (
	`id` text PRIMARY KEY NOT NULL,
	`part_id` text NOT NULL,
	`slot_class` text NOT NULL,
	`required_interface_id` text NOT NULL,
	`rail_footprint_slots` integer,
	`footprint_status` text DEFAULT 'pending' NOT NULL,
	`source_kind` text NOT NULL,
	`source_urls` text NOT NULL,
	`source_checked_on` text NOT NULL,
	`confidence` text NOT NULL,
	`is_demo` integer NOT NULL,
	`version` integer DEFAULT 0 NOT NULL,
	`updated_at` text,
	`deleted_at` text,
	FOREIGN KEY (`part_id`) REFERENCES `parts`(`id`),
	FOREIGN KEY (`required_interface_id`) REFERENCES `interfaces`(`id`),
	CONSTRAINT "mounts_class_ck" CHECK(length("mounts"."slot_class") BETWEEN 1 AND 64 AND "mounts"."slot_class" NOT GLOB '*[^a-z0-9._]*'),
	CONSTRAINT "mounts_footprint_status_ck" CHECK("mounts"."footprint_status" IN ('cited','pending')),
	CONSTRAINT "mounts_footprint_honest_ck" CHECK(("mounts"."footprint_status" = 'pending' AND "mounts"."rail_footprint_slots" IS NULL) OR ("mounts"."footprint_status" = 'cited' AND "mounts"."rail_footprint_slots" IS NOT NULL AND "mounts"."rail_footprint_slots" >= 1)),
	CONSTRAINT "mounts_source_kind_ck" CHECK("mounts"."source_kind" IN ('estandar','fabricante','manual')),
	CONSTRAINT "mounts_confidence_ck" CHECK("mounts"."confidence" IN ('high','medium','low')),
	CONSTRAINT "mounts_sourced_ck" CHECK(json_valid("mounts"."source_urls") AND json_array_length("mounts"."source_urls") BETWEEN 1 AND 8 AND json_extract("mounts"."source_urls", '$[0]') LIKE 'https://%' AND "mounts"."source_checked_on" GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `mounts_part_class_iface_uq` ON `mounts` (`part_id`,`slot_class`,`required_interface_id`) WHERE "mounts"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `mounts_interface_idx` ON `mounts` (`required_interface_id`);--> statement-breakpoint
CREATE TABLE `slots` (
	`id` text PRIMARY KEY NOT NULL,
	`platform_id` text,
	`part_id` text,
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
	FOREIGN KEY (`platform_id`) REFERENCES `platforms`(`id`),
	FOREIGN KEY (`part_id`) REFERENCES `parts`(`id`),
	FOREIGN KEY (`accepts_interface_id`) REFERENCES `interfaces`(`id`),
	CONSTRAINT "slots_one_owner_ck" CHECK(("slots"."platform_id" IS NULL) <> ("slots"."part_id" IS NULL)),
	CONSTRAINT "slots_key_ck" CHECK(length("slots"."slot_key") BETWEEN 1 AND 64 AND "slots"."slot_key" NOT GLOB '*[^a-z0-9._]*'),
	CONSTRAINT "slots_cardinality_ck" CHECK("slots"."cardinality" IN ('one','many')),
	CONSTRAINT "slots_position_status_ck" CHECK("slots"."position_status" IN ('ilustrativa','citada')),
	CONSTRAINT "slots_position_ck" CHECK(("slots"."position_x" IS NULL AND "slots"."position_y" IS NULL) OR ("slots"."position_x" IS NOT NULL AND "slots"."position_y" IS NOT NULL AND "slots"."position_x" BETWEEN 0 AND 1 AND "slots"."position_y" BETWEEN 0 AND 1)),
	CONSTRAINT "slots_source_kind_ck" CHECK("slots"."source_kind" IN ('estandar','fabricante','manual')),
	CONSTRAINT "slots_confidence_ck" CHECK("slots"."confidence" IN ('high','medium','low')),
	CONSTRAINT "slots_sourced_ck" CHECK(json_valid("slots"."source_urls") AND json_array_length("slots"."source_urls") BETWEEN 1 AND 8 AND json_extract("slots"."source_urls", '$[0]') LIKE 'https://%' AND "slots"."source_checked_on" GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `slots_platform_key_uq` ON `slots` (`platform_id`,`slot_key`) WHERE "slots"."platform_id" IS NOT NULL AND "slots"."deleted_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `slots_part_key_uq` ON `slots` (`part_id`,`slot_key`) WHERE "slots"."part_id" IS NOT NULL AND "slots"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX `slots_accepts_idx` ON `slots` (`accepts_interface_id`);