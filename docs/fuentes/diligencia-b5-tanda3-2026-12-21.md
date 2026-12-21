# Diligencia de la tanda 3 de contenido (B5): MP5, G36 y SCAR · 21-12-2026

Lecturas puntuales de fichas de fabricante para `catalogo/semilla-tanda3-mp5-g36-scar.json`. Una petición cada 6 s, un solo hilo, User-Agent `Taller6mmBot/0.1` (sin datos personales), sin login ni evasión de bloqueos. Ningún dominio de tienda. Se guardaron solo hechos (cifras, URL, fecha); las páginas descargadas quedan fuera del repo.

## Leídas
| Dominio | robots.txt y Content-Signal | Qué se leyó |
|---|---|---|
| `www.tokyo-marui.co.jp` | `/robots.txt` responde 404: sin reglas ni `Content-Signal` | listados de serie (Next Generation, Standard, gas, opciones) y 2 de blowback, 17 fichas de réplica (8 Next Generation y 9 Standard), 13 selectores de opciones por modelo (`option/index.html?productid=…`) y 14 fichas de opción |
| `www.lctairsoft.com` | `/robots.txt` responde 404: sin reglas ni `Content-Signal` | índice de productos, 6 listados (series TP5 AEG y EBB, y 4 de accesorios), 2 fichas de réplica TP5 y la ficha del cargador TP001 |

## Descartadas
| Fuente | Motivo |
|---|---|
| `icsbb.com` | Su robots.txt veta de forma expresa a los bots de IA y declara `ai-train=no`. Fuera (como SureFire en la tanda 2). |
| `classicarmy.com` | Tienda Shopify, no ficha de fabricante. Solo se leyó el robots.txt. |
| `store.kwausa.com` | Tienda; su robots.txt responde 403. |
| `cybergun.com` | Sitio comercial y de licencias. Solo se pidió el índice del sitemap (una petición sin usar datos). Fuera. |
| `umarex.com` | Sitio corporativo de la matriz (armas de aire y fuego). El robots.txt permite, pero no se exploró en busca de airsoft. |
| `ghkairsoft.com` | Permitido; GHK no figura entre los fabricantes de estas plataformas en `plataformas.json`. No se leyó ficha. |
| `jinggong.com` | robots.txt 404; no se confirmó que sea el dominio oficial del fabricante. Sin fichas leídas. |
| VFC, G&G, Cyma, Ares, WE, ICS, Classic Army | Los dominios probados a ciegas (`vfcairsoft.com`, `vfc-airsoft.com`, `ics-airsoft.com.tw`, `gandg.com.tw`, `cymaairsoft.com`, `ares-airsoft.com`, `ares-airsoft.com.tw`, `we-tech.com.tw`, `classicarmy.com.hk`) no resuelven. Las búsquedas web solo devolvieron tiendas, que no se leen. |
| `lctairsoft.com` portada | 403 en la portada (no se insistió); el listado de receptores TP5 está vacío («No data»). |
| Tokyo Marui `option/3/122`, `3/283`, `3/456`, `2/086`, `1/370` | Opciones que Marui lista para estas réplicas, pero ya sembradas por otras tandas con otro id. Se citan en los casos solo por la ruta, para no duplicar piezas. |

## Peticiones sobrantes
Sin consecuencia, sin datos usados: el índice del sitemap de `cybergun.com`, los `robots.txt` de los dominios que no se sembraron, `lctairsoft.com/en/` (403), un listado de LCT con ruta equivocada (404) y las portadas de listado de Marui `blowbackr/` y `electric/blowback/` (comprobar que no hubiera SCAR o G36 de gas o blowback; no los hay).

## Sobre el 403 de LCT
La portada `/en/` respondió 403 a una petición con el User-Agent identificado. No se reintentó con otro User-Agent ni se evadió nada; las páginas de producto y los listados del mismo dominio respondieron 200 con el mismo User-Agent y el mismo ritmo, por lo que no se interpretó como un bloqueo al bot. Si LCT confirmara que sí lo es, se retiran sus fichas (2 réplicas y 1 accesorio).

## Limitaciones
- El texto de cada ficha se leyó con un extractor propio de HTML y se repasaron a mano las cifras que acaban en el JSON.
- Las fichas de réplica de Marui para SCAR (`256`, `264`, `270`) dicen «Flat Dark Earth» en el título y listan también el color negro en la misma página: una sola ficha por modelo.
- La ficha de la LCT TP5 A2 publica un peso imposible (`29.4kgs`): no se usa.
- No se leyó la tabla PDF oficial de compatibilidad de Marui (símbolos no extraíbles como texto) ni las condiciones de uso de ninguno de los dos dominios.
