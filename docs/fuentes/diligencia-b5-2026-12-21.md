# Diligencia de la tanda 2 de contenido (B5) · 21-12-2026

Lecturas puntuales de fichas de fabricante para la semilla M4/AR (`catalogo/semilla-m4-tanda2.json`). Una petición cada 5 s por dominio, User-Agent identificado (`Taller6mmBot/0.1`, sin datos personales), sin login ni evasión de bloqueos. Ningún dominio de tienda. Se guardaron solo hechos (cifras, URL, fecha); las páginas descargadas quedan fuera del repo.

## Leídas
| Dominio | robots.txt y Content-Signal | Qué se leyó |
|---|---|---|
| tokyo-marui.co.jp | 404: sin restricciones; sin Content-Signal | 5 fichas de réplicas, 4 fichas de opciones, 3 listados de opciones y el PDF de compatibilidad |
| aps-concept.com | Devuelve la portada (no hay robots.txt); sin Content-Signal | 6 listados de categoría y 67 fichas de producto (unas 55 se usan) |
| holosun.com | Sin Disallow ni Content-Signal | sitemap y 13 fichas (12 usadas) |

## Descartadas
| Fuente | Motivo |
|---|---|
| dytac.com | Dominio en venta (llms.txt): no hay ficha de fabricante. |
| madbull.com | robots.txt responde 403. |
| angrygun.com | Tienda Shopify multimarca con precios; su robots.txt remite a interfaces para agentes. No es ficha de fabricante. |
| surefire.com | Su robots.txt veta de forma expresa a los bots de IA (no se copia el texto). SureFire queda fuera: se retiraron `surefire-m300c` y `surefire-m600df` de la tanda 1. Se puede reabrir si cambia el robots.txt o con permiso de la marca. |
| streamlight.com y vortexoptics.com (fichas nuevas) | Permitido para `*`, pero no hacen falta más para el umbral. Vortex pide `Crawl-delay: 10` y bloquea URL con parámetros. |
| armorerworks.com y matrixairsoft.com | Son tiendas con catálogo propio; no se leyó ninguna ficha. |
| cyma.com.hk, king-arms.com.tw, gg-armament.com, element-airsoft.com, lancer-tactical.com, ptsairsoft.com | El dominio probado no resuelve. |
| tokyo-marui.co.jp/pdf/p_pdf2.pdf | Tabla de compatibilidad: prohíbe expresamente reutilizar su contenido. No se usa. |
| holosun.com/products/hs403b | 404 (ya constaba; fue una petición extra, sin datos). |
| aps-concept.com `product_id=3` | Petición extra a una ficha que no se usó. |
| angrygun.com (sitemap) | Una sola petición al sitemap de una tienda: no se usó ningún dato y no se repetirá. Regla: ni tiendas ni sus sitemaps. |

Peticiones sobrantes, sin consecuencia: `holosun.com/products/hs403b` (404 ya conocido), una ficha de APS de prueba (`product_id=3`) y el `sitemap.xml` de angrygun.com (una sola petición, sin usar sus datos).

## Pendiente
- Leer las condiciones de uso de APS y Holosun antes de producción. Las de Tokyo Marui se leyeron el 22-12-2026 (ver `docs/catalogo/banco-m4-sopmod.md`).
- Documentar el opt-out cuando exista la página `/bot`.
