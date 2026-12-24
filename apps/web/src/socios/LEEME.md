# Socios del configurador embebido

Un archivo `socios/<id>.json` por socio, con el contrato `PartnerConfigSchema` (`packages/compat/src/contract/partner-config.ts`).
Se valida al cargar; un archivo inválido se ignora (la ruta responde 404 para ese socio) y un test del CI lo detecta.

- `allowedOrigins` alimenta `frame-ancestors`: lista cerrada de orígenes exactos, sin comodines. En producción solo valen `https`.
- `demo/`: socios de **demostración** (datos de ejemplo). Solo se cargan fuera de producción, nunca allí.
- Sin secretos ni claves: el archivo es público en el repositorio. Alta de socios reales: ADR propio cuando toque (ADR-0015 §7).
- Más detalle: `docs/banco/embebido.md`.
