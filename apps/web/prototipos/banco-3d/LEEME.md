# Banco 3D, prototipo local: cómo retomar (23-12-2026)

Guía de uso en `docs/banco/entorno.md`. Los modelos y las capturas nunca van al repo ni a internet. Funciona la primera versión (102 modelos). La tanda de piezas nuevas está **estudiada, sin código**. Las rutas son de la carpeta local de modelos.

## Por hacer, por orden
1. **Carga por partes.** HTML ligero y un `modelos/<id>.js` por GLB que deje su base64 en una variable global: `<script src>` funciona con doble clic y `fetch` no. Miniaturas solo de las tarjetas visibles; soltar de memoria lo que no esté montado.
2. **Clasificar con los `catalogo.json`** de `fabrica/*` (tipo, familia, ranura, montaje, oculta, usos) en vez de por nombre. No enseñar las notas internas.
3. **Boca:** silenciador, bocacha, compensador, trazador y punta. En pistola, `silp_*`, `comp_*`, `boc_pistola_*`, `tra_corto`, `tra_caja` y `sil_ref_04` sobre `ada_rosca_pistola`, con el dispositivo en x 4,8 mm (Glock) y 6,1 mm (Hi-Capa). Veredicto: sin confirmar.
4. **Varios:** cargadores `car*`, `ar*` y `caj01` (`montaje.pozo_m4`) en (-45,75, -74, 0) mm del GLB, ocultando `cargador` y `base_cargador`. Bípodes `bip01`-`bip10` en el raíl inferior, girados 180° sobre X. Láseres y linternas en los lados. Lo que no tiene réplica donde ponerse queda fuera.
5. **Muebles de M4:** guardamanos, pistoletes, palancas y cuerpos, sin transformar, ocultando los nodos de `oculta`. Con otro guardamanos, la mira delantera va a `socket.mira_delantera`, la empuñadura a `socket.foregrip` y la sujeción la da `montaje_delantero` (hay que rehacer la instantánea del catálogo).
6. **AK modular** (`modulos.json`): sustituye a la AK entera. Cada GLB cuelga de su `socket.*` de `cuerpo.glb`, sin girar. `guardamanos-rail` ofrece `socket.rail` con Picatinny. Los `ak-*` de muebles usan los ejes de la AK entera.
7. **Piezas externas limpias:** solo las ya limpias y permitidas por su nota de permiso, con títulos genéricos; si figuran en los créditos, enseñar autor, licencia y «modificada». Ejes distintos: boca en -Z, derecha +X, cañón a y 31 mm. Paso a la M4 (calculado, sin ver): x' = -z, z' = x, y' = y - 31; pistoletes, x' - 102; bocacha, x' + 13.
8. **Magnificador:** propuesta, en x -135 mm con la óptica en -25 mm y sin mira trasera.

## Fallos vistos y arreglo propuesto
- **Nombres cortados:** «De serie» o «Añadir» en vez del nombre entero, y dos líneas para lo cambiado. Con la bandeja abierta, solo el nombre de la ranura.
- **Linterna y empuñadura amontonadas:** ranuras M-LOK cada 40 mm. Empuñadura a x 78 mm y linterna a x 198 mm (a 118 mm en guardamanos cortos).
- **Linterna grande en pistolas:** usar `lin08`-`lin13`, `lin15`, `lin16`, `las04` y `lpi01`, y quitar `linterna`.
- **Tapa de óptica como disco suelto:** nodos `tapa_del` y `tapa_tras` de `tubo-tapas`. Falta decidir si se giran sobre su bisagra o se rehacen.
