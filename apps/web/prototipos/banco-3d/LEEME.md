# Banco 3D, prototipo local: estado (24-12-2026)

Guía de uso en `docs/banco/entorno.md`. Los modelos y las capturas nunca van al repo ni a internet.

## Hecho
Boca, miras, muebles de M4 y AK, varios y AK modular están dentro, con carga por archivo. Arreglados los nombres cortados, la linterna y la empuñadura amontonadas y la linterna grande en pistolas. Las tapas de `tubo-tapas` van abiertas hacia arriba y con bisagra: lo hace `tapas.ts` al cargar, porque el modelo las trae colgando.

Los rifles tienen hasta quince partes cambiables: en la vista general solo llevan nombre las cinco zonas (`ZONAS` en `catalogo.ts`), y dentro de cada una, sus partes. Las pistolas, con tres, no las necesitan. Con un guardamanos más corto que el de serie, el cañón de la M4 se cambia por `m4-canon`, horneado al aire (el de la réplica trae pintada la sombra). En las pistolas, todo lo de la boca va pegado a la corredera: la punta del cañón y el adaptador de rosca quedan por dentro.

## Fuera a propósito
- **Piezas externas:** su limpieza está sin revisar. Al entrar: títulos genéricos y, si figuran en los créditos, autor, licencia y «modificada». Ejes distintos: boca en -Z, derecha +X, cañón a y 31 mm. Paso a la M4 (calculado, sin ver): x' = -z, z' = x, y' = y - 31; pistoletes, x' - 102; bocacha, x' + 13.
- **Conjuntos superiores (`cs-*`):** repiten cuerpo, guardamanos y cañón, que ya se cambian por separado. **Cuerpos `-308`:** más largos que esta M4.
- **Sin sitio comprobado en estas réplicas:** cargadores de pistola, de AK de la fábrica `varios` (`ak01`, `ak02`) y de otras familias, correas, fundas de silenciador, monturas de visor sueltas, elevadores y miras metálicas de pistola.

## Por mejorar
- La bisagra de `tubo-tapas` se dibuja en el prototipo; el modelo de la fábrica sigue sin ella.

## Rehacer `m4-canon`
En el PC de renders, solo CPU: carpeta `m4-3d/canon-solo` con `cache/canon.npz` y la misma `fuente`, y `horneado.py` por fases (`malla --tris 3000`, `uv`, `hornos --mapa 2048 --cpu`, `cierre`). Se empaqueta en el portátil con `ak-modular/fuente/empaqueta-canon-m4.mjs` como `canon-solo/salida/canon.glb`.
