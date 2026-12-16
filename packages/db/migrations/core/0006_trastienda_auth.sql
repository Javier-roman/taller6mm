CREATE TABLE `audit_log` (
	`id` text PRIMARY KEY NOT NULL,
	`actor_id` text,
	`accion` text NOT NULL,
	`entidad` text NOT NULL,
	`entidad_id` text,
	`antes_json` text,
	`despues_json` text,
	`cuando` text NOT NULL,
	`ip_hash` text,
	`request_id` text
);
--> statement-breakpoint
CREATE INDEX `audit_log_cuando_idx` ON `audit_log` (`cuando`);--> statement-breakpoint
CREATE INDEX `audit_log_actor_idx` ON `audit_log` (`actor_id`);--> statement-breakpoint
CREATE INDEX `audit_log_entidad_idx` ON `audit_log` (`entidad`,`entidad_id`);--> statement-breakpoint
CREATE TABLE `staff_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`created_at` text NOT NULL,
	`last_seen_at` text NOT NULL,
	`expires_at` text NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `staff_users`(`id`)
);
--> statement-breakpoint
CREATE INDEX `staff_sessions_user_idx` ON `staff_sessions` (`user_id`);--> statement-breakpoint
CREATE INDEX `staff_sessions_expires_idx` ON `staff_sessions` (`expires_at`);--> statement-breakpoint
CREATE TABLE `staff_users` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`role` text NOT NULL,
	`password_hash` text NOT NULL,
	`created_at` text NOT NULL,
	`password_changed_at` text NOT NULL,
	`failed_logins` integer DEFAULT 0 NOT NULL,
	`locked_until` text,
	CONSTRAINT "staff_users_role_ck" CHECK("staff_users"."role" IN ('staff','admin')),
	CONSTRAINT "staff_users_email_ck" CHECK("staff_users"."email" = lower(trim("staff_users"."email")) AND instr("staff_users"."email", '@') > 1),
	CONSTRAINT "staff_users_failed_ck" CHECK("staff_users"."failed_logins" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `staff_users_email_unique` ON `staff_users` (`email`);--> statement-breakpoint
-- audit_log es de solo añadir: ni la aplicación ni una consola SQL pueden reescribir la historia, y solo se pueden borrar filas de
-- más de 400 días (retención RGPD, art. 5.1.e: sin esta salida el registro no se podría purgar nunca). Estos disparadores
-- NO están en el esquema Drizzle ni en el snapshot (como los de 0005); packages/db/test/trastienda.test.ts comprueba que siguen
-- en la base. No los quites al regenerar migraciones.
CREATE TRIGGER `audit_log_sin_update` BEFORE UPDATE ON `audit_log`
BEGIN
  SELECT RAISE(ABORT, 'audit_log: solo se puede añadir');
END;
--> statement-breakpoint
CREATE TRIGGER `audit_log_sin_delete` BEFORE DELETE ON `audit_log`
WHEN OLD.`cuando` >= strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '-400 days')
BEGIN
  SELECT RAISE(ABORT, 'audit_log: solo se puede añadir');
END;
