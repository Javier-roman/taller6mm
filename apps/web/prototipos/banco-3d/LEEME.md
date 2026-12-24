# Banco 3D, prototipo local: estado (23-12-2026)

Guía de uso en `docs/banco/entorno.md`. Los modelos y las capturas nunca van al repo ni a internet.

## Hecho
Boca, miras, muebles de M4 y AK, varios y AK modular están dentro, con carga por archivo. Arreglados los nombres cortados, la linterna y la empuñadura amontonadas, la linterna grande en pistolas y la tapa suelta (`tubo-tapas` se dibuja sin tapas).

Los rifles tienen hasta quince partes cambiables: en la vista general solo llevan nombre las cinco zonas (`ZONAS` en `catalogo.ts`), y dentro de cada una, sus partes. Las pistolas, con tres, no las necesitan. El cañón de la M4 se dibuja con acero liso cuando el guardamanos es más corto que el de serie (la textura trae pintada su sombra), y los compensadores de pistola van pegados a la corredera.

## Fuera a propósito
- **Piezas externas:** su limpieza está sin revisar. Al entrar: títulos genéricos y, si figuran en los créditos, autor, licencia y «modificada». Ejes distintos: boca en -Z, derecha +X, cañón a y 31 mm. Paso a la M4 (calculado, sin ver): x' = -z, z' = x, y' = y - 31; pistoletes, x' - 102; bocacha, x' + 13.
- **Conjuntos superiores (`cs-*`):** repiten cuerpo, guardamanos y cañón, que ya se cambian por separado. **Cuerpos `-308`:** más largos que esta M4.
- **Sin sitio comprobado en estas réplicas:** cargadores de pistola, de AK de la fábrica `varios` (`ak01`, `ak02`) y de otras familias, correas, fundas de silenciador, monturas de visor sueltas, elevadores y miras metálicas de pistola.

## Por mejorar
- Bisagra de verdad para las tapas de `tubo-tapas` (en la fábrica).
- El acero liso del cañón es un apaño: lo suyo es rehornearlo sin guardamanos (Blender).
- Silenciadores y trazadores de pistola dejan ver el anillo de su adaptador, que es solo visual.
