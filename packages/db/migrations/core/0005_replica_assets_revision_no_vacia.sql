-- Revisión humana de procedencia no vacía (revisor de seguridad, 11-12-2026). El CHECK de 0004 solo exige que el revisor y la
-- fecha no sean NULL; SQLite no deja endurecer un CHECK de columna sin reconstruir la tabla, así que se añade (aditivo) con
-- disparadores: un asset `publico` necesita un revisor con texto y una fecha ISO (AAAA-MM-DD).
CREATE TRIGGER `assets_publico_revision_ins` BEFORE INSERT ON `assets`
WHEN NEW.`publication_state` = 'publico' AND (
  trim(COALESCE(NEW.`provenance_reviewed_by`, '')) = ''
  OR COALESCE(NEW.`provenance_reviewed_on`, '') NOT GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
)
BEGIN
  SELECT RAISE(ABORT, 'assets: publico exige revisor con texto y fecha ISO');
END;
--> statement-breakpoint
CREATE TRIGGER `assets_publico_revision_upd` BEFORE UPDATE ON `assets`
WHEN NEW.`publication_state` = 'publico' AND (
  trim(COALESCE(NEW.`provenance_reviewed_by`, '')) = ''
  OR COALESCE(NEW.`provenance_reviewed_on`, '') NOT GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
)
BEGIN
  SELECT RAISE(ABORT, 'assets: publico exige revisor con texto y fecha ISO');
END;
