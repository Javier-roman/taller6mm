# Fuentes de la semilla de pistolas de gas, tanda 4 (B5, 21-12-2026 UTC)

Pistolas: Hi-Capa, Glock 17/19 y P226. Solo páginas oficiales de fabricantes del grupo A de `marcas.md`, una lectura puntual cada vez, un hilo, al menos 6 s entre peticiones y `User-Agent: Taller6mmBot/0.1`. Nada de tiendas, sitemaps, login, `--live` ni evasión de bloqueos.

## Leídas
| Dominio | robots.txt | Qué se leyó |
|---|---|---|
| `www.tokyo-marui.co.jp` | `/robots.txt` responde 404 (sin reglas ni `Content-Signal`); la portada declara `robots: index, follow` | Listados de gas blowback y de ráfaga; 24 fichas de réplica (9 Hi-Capa, 12 Glock, 3 P226); listados de opciones por modelo (`option/index.html?productid=…`); las tablas oficiales de compatibilidad de gas (cargadores, opciones, suministros, monturas ópticas); fichas de opciones: Micro Pro Sight, montura Glock, montura media/alta, CQ-FLASH, Micro Light CQX, LED Pro Light y su interruptor, gas sin flúor y bolas Finest |
| `www.umarexusa.com` (Umarex) | Permite el rastreo salvo rutas de carrito, cuentas y similares; sin `Content-Signal` ni veto a bots de IA | 4 páginas de producto Glock (G17 Gen5 MOS, G19 Gen5 MOS, G34 Gen4 y G19 Gen3 CO2) y el listado de pistolas de airsoft |

La página de Umarex es la tienda de la propia marca (precio y carrito): sus cifras se **citan** (`cited`), nunca se marcan `verified`. Decisión para Javi: ¿se acepta como fuente oficial o se retiran esas cuatro réplicas?

## Descartadas
| Fuente | Motivo |
|---|---|
| Tiendas y sus sitemaps | No son fabricante; no se leyó ninguna. |
| Otro fabricante del grupo A con P226 | Devolvió un reto anti-bot de JavaScript en lugar de `robots.txt`: no se evade; fuera. |
| Otros fabricantes de Hi-Capa y Glock del grupo A | Sin `robots.txt` legible no hay diligencia posible: no se leyeron. |
| Series Warrior de Tokyo Marui | Basadas en el M.E.U. Pistol (1911), no en el Hi-Capa. |
| Umarex G42 y 2011 | Fuera de las plataformas de la tanda. |
| Pistolas eléctricas (AEG) de Tokyo Marui | No se leyeron sus tablas; la tanda es solo de gas. |

## Lo que falta frente al umbral del ADR-0016
| Concepto | Mínimo | Tanda 4 | Por qué |
|---|---|---|---|
| Réplicas Hi-Capa / Glock / P226 | 8 por plataforma | 9 / 16 / **3** | De las fuentes leídas, solo Tokyo Marui publica fichas P226 de gas; falta ≥ 5 |
| Accesorios con ficha | ≥ 45 | **35** | Sembrados: 17 cargadores, 5 linternas y un interruptor, 3 miras, 2 monturas, 3 gas y 4 bolas. La tabla oficial de suministros lista más consumibles (otra lata sin flúor, 6 filas de bolas, cargadores de bolas, spray de mantenimiento) que no se sembraron: sembrarlos sube la cuenta, pero no el nº de tipos de pieza útiles |
| Tipos de pieza con ≥ 3 | ≥ 8 | **5** (cargador, linterna, mira, gas, bolas) | Para estas pistolas no hay silenciadores, cañones ni empuñaduras oficiales en las fuentes leídas (la Tactical Silencer es de gas, pero solo para FNX-45, HK45 y Mk23) |
| Adaptadores y monturas con fuente | ≥ 6 | 8 | Cumple |
| Casos por veredicto | ≥ 4 cada uno | 15 / 5 / 4 / 16 / 6 | Cumple |

La GBB de pistola ya figura como «próximamente» en el ADR-0016 (decisión 4), así que el déficit no bloquea el Banco v1.

## Limitaciones
- Las fichas de Tokyo Marui están en japonés: las cifras se extrajeron con un lector de HTML propio y se repasaron a mano contra la página (longitud, cañón, capacidad). Los pesos van en notas (el catálogo no tiene unidad de masa).
- La longitud del cañón no aclara si es interno o exterior.
- La compatibilidad por modelo sale de las tablas oficiales (casilla «●», vacía y notas numeradas); vacía se traduce como `incompatible` con confianza `media` (la leyenda dice «no soportado»).
- Los marcajes y logos de Glock no se reproducen (SB199 es solo parte del nombre de producto de Umarex). La protección de la forma de la Glock como marca no está verificada: riesgo legal pendiente de Javi antes de cualquier 3D o imagen.
- Los precios aparecen en las páginas y no se guardan.
