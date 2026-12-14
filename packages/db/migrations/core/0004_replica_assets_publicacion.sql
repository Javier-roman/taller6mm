ALTER TABLE `assets` ADD `attribution` text;--> statement-breakpoint
ALTER TABLE `assets` ADD `derivation` text;--> statement-breakpoint
ALTER TABLE `assets` ADD `provenance_reviewed_by` text;--> statement-breakpoint
ALTER TABLE `assets` ADD `provenance_reviewed_on` text;--> statement-breakpoint
-- Estado de publicación. El CHECK va en la columna porque SQLite no deja añadir uno de tabla sin reconstruirla (la
-- migración tiene que ser aditiva). Reglas: `publico` exige publishable, no ser de demostración, no ser una referencia de
-- terceros y llevar quién y cuándo revisó la procedencia (docs/05 §5); `preview` nunca es una referencia de terceros.
ALTER TABLE `assets` ADD `publication_state` text DEFAULT 'interno' NOT NULL CONSTRAINT `assets_publication_ck` CHECK (
  `publication_state` IN ('interno','preview','publico')
  AND (`publication_state` <> 'publico' OR (`publishable` = 1 AND `is_demo` = 0 AND `license_status` <> 'third-party-reference' AND `provenance_reviewed_by` IS NOT NULL AND `provenance_reviewed_on` IS NOT NULL))
  AND (`publication_state` <> 'preview' OR `license_status` <> 'third-party-reference')
);
