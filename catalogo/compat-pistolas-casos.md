# Casos de veredicto candidatos: pistolas de gas (Hi-Capa, Glock 17/19 y P226; B5, tanda 4)

Generado el 2026-12-21 a partir de `catalogo/semilla-pistolas-tanda4.json` y de las tablas oficiales de Tokyo Marui. Son **candidatos**: ningún caso está sembrado ni lo calcula todavía el motor; sirven a B1/B2 y a los builds de oro. Los casos de matriz se comprueban contra la propia tabla al generar este archivo.

## Cómo leerlos
- **Veredicto**: el del ADR-0016 (`compatible`, `compatible_con_adaptador`, `requiere_modificacion`, `incompatible`, `desconocido`).
- **Casilla «●»** de las tablas oficiales = `compatible` (confianza alta). **Casilla vacía** = `incompatible` con confianza `media`: la leyenda oficial dice «空欄=非対応» (no soportado), que es una declaración del fabricante pero no una prueba física. **Número** = nota al pie: la 1 remite a la tabla de monturas (`compatible_con_adaptador`), la 2 limita a la función de linterna y la 4 exige otra pieza.
- **Cruces de marca y de mecanismo** (gas frente a CO2 frente a eléctrica): `desconocido` salvo que una ficha lo diga de forma expresa.
- Tablas: cargadores y gas https://www.tokyo-marui.co.jp/products/option_supply/table3/index.html · opciones https://www.tokyo-marui.co.jp/products/option_supply/table7/index.html · suministros https://www.tokyo-marui.co.jp/products/option_supply/table11/index.html.
- **GBB frente a AEG**: Tokyo Marui separa sus tablas de gas y de eléctricas, y existen dos «Glock 18C» distintas (una de gas, que es la sembrada, y otra eléctrica). La regla cruzada con fuente directa que sí hay es la de la LED Pro Light (M1). Los cargadores de la pistola eléctrica no se leyeron (M9).

## 1. Cargadores

| # | Pieza | Sobre réplica | Veredicto | Motivo | Evidencia | Conf. |
|---|---|---|---|---|---|---|
| C1 | TM cargador Hi-Capa 4.3 (28) | TM Hi-Capa 5.1 | compatible | Las cinco filas de cargador Hi-Capa tienen «●» en todos los Hi-Capa de la tabla; el de 4.3 entra en el 5.1 | tabla de cargadores y depósitos de gas (tabla 3, actualizada en abril de 2026, consultada el 2026-12-21) | alta |
| C2 | TM cargador largo Hi-Capa de 50 | TM Hi-Capa D.O.R | compatible | «●» en la fila y la columna | tabla de cargadores y depósitos de gas (tabla 3, actualizada en abril de 2026, consultada el 2026-12-21) | alta |
| C3 | TM cargador Glock 17 (25) | TM Glock 19 Gen4 | compatible | «●»: el de G17 entra en la G19; la capacidad publicada es 25 frente a los 22 del propio de la G19 | tabla de cargadores y depósitos de gas (tabla 3, actualizada en abril de 2026, consultada el 2026-12-21) | alta |
| C4 | TM cargador SIG P226 E2 (25) | TM SIG P226 Rail | compatible | «●» en las tres P226 | tabla de cargadores y depósitos de gas (tabla 3, actualizada en abril de 2026, consultada el 2026-12-21) | alta |
| C5 | TM cargador largo SIG negro (37) | TM SIG P226 E2 | compatible | «●» en la fila y la columna | tabla de cargadores y depósitos de gas (tabla 3, actualizada en abril de 2026, consultada el 2026-12-21) | alta |
| C6 | TM cargador Glock 19 (22) | TM Glock 17 Gen4 | incompatible | Casilla vacía; la leyenda dice «空欄=非対応» (no soportado). El de G19 solo figura en G26 y las G19 | tabla de cargadores y depósitos de gas (tabla 3, actualizada en abril de 2026, consultada el 2026-12-21) | media |
| C7 | TM cargador Glock 26 (15) | TM Glock 17 Gen4 | incompatible | Casilla vacía («非対応») | tabla de cargadores y depósitos de gas (tabla 3, actualizada en abril de 2026, consultada el 2026-12-21) | media |
| C8 | TM cargador Glock 17 | TM Hi-Capa 5.1 | incompatible | Casilla vacía («非対応»); además el pozo es otro (pozo-glock-gbb frente a pozo-hi-capa) | tabla de cargadores y depósitos de gas (tabla 3, actualizada en abril de 2026, consultada el 2026-12-21) | media |
| C9 | TM cargador Hi-Capa 5.1 | TM SIG P226 Rail | incompatible | Casilla vacía («非対応») | tabla de cargadores y depósitos de gas (tabla 3, actualizada en abril de 2026, consultada el 2026-12-21) | media |

## 2. Linternas

| # | Pieza | Sobre réplica | Veredicto | Motivo | Evidencia | Conf. |
|---|---|---|---|---|---|---|
| L1 | TM CQ-FLASH negra | TM SIG P226 Rail | compatible | «●»; la P226 Rail trae subraíl «ピカティニー規格（20mm幅）» | tabla de opciones (tabla 7, actualizada en abril de 2026, consultada el 2026-12-21) | alta |
| L2 | TM CQ-FLASH negra | TM Glock 26 | incompatible | Casilla vacía («非対応») en la G26; sí figura en la G26 Advance | tabla de opciones (tabla 7, actualizada en abril de 2026, consultada el 2026-12-21) | media |
| L3 | TM LED Pro Light | TM Hi-Capa 5.1 | compatible | Nota 2: «フラッシュライト機能のみ使用可能（外部バッテリー機能は非対応）»: sirve de linterna, no de batería externa | tabla de opciones (tabla 7, actualizada en abril de 2026, consultada el 2026-12-21) | alta |
| L4 | TM interruptor remoto LED Pro Light | TM Hi-Capa 4.3 | compatible_con_adaptador | Nota 4: «「LEDプロライト」が別途必要です»: hace falta la LED Pro Light, que se vende aparte | tabla de opciones (tabla 7, actualizada en abril de 2026, consultada el 2026-12-21) | alta |
| L5 | TM Micro Light CQX negra | TM Hi-Capa 4.3 | incompatible | Casilla vacía («非対応»); sí figura en el Hi-Capa 5.1 | tabla de opciones (tabla 7, actualizada en abril de 2026, consultada el 2026-12-21) | media |
| L6 | TM Micro Light CQX negra | TM Hi-Capa 5.1 | compatible | «●» | tabla de opciones (tabla 7, actualizada en abril de 2026, consultada el 2026-12-21) | alta |

## 3. Ópticas y monturas

| # | Pieza | Sobre réplica | Veredicto | Motivo | Evidencia | Conf. |
|---|---|---|---|---|---|---|
| O1 | TM Micro Pro Sight negro | TM Hi-Capa D.O.R | compatible | «●»; la ficha del D.O.R dice que admite el Micro Pro Sight | tabla de opciones (tabla 7, actualizada en abril de 2026, consultada el 2026-12-21) | alta |
| O2 | TM Micro Pro Sight negro | TM Glock 17 Gen5 MOS | compatible | «●» directo (corredera MOS) | tabla de opciones (tabla 7, actualizada en abril de 2026, consultada el 2026-12-21) | alta |
| O3 | TM Micro Pro Sight negro | TM Glock 17 Gen4 | compatible_con_adaptador | Nota 1: «ver la tabla de monturas»; la montura Glock (A/B) es una pieza aparte | tabla de opciones (tabla 7, actualizada en abril de 2026, consultada el 2026-12-21) | media |
| O4 | TM Micro Pro Sight negro | TM Glock 18C (gas) | incompatible | Casilla vacía («非対応»); la ficha de la montura Glock dice «グロック18C非対応» | tabla de opciones (tabla 7, actualizada en abril de 2026, consultada el 2026-12-21) | media |
| O5 | TM Micro Pro Sight negro | TM SIG P226 E2 | incompatible | Casilla vacía («非対応») | tabla de opciones (tabla 7, actualizada en abril de 2026, consultada el 2026-12-21) | media |
| O6 | TM Micro Pro Sight negro | TM Hi-Capa 5.1 | incompatible | Casilla vacía («非対応»): entre los Hi-Capa solo figuran los D.O.R | tabla de opciones (tabla 7, actualizada en abril de 2026, consultada el 2026-12-21) | media |
| O9 | TM Micro Pro Sight negro | TM Glock 19 Gen3 | compatible_con_adaptador | Nota 1: ver la tabla de monturas; hace falta la montura Glock (A/B) | tabla de opciones (tabla 7, actualizada en abril de 2026, consultada el 2026-12-21) | media |
| O10 | TM Micro Pro Sight negro | TM Glock 34 | compatible_con_adaptador | Nota 1: ver la tabla de monturas; hace falta la montura Glock (A/B) | tabla de opciones (tabla 7, actualizada en abril de 2026, consultada el 2026-12-21) | media |
| O8 | TM montura Micro Pro Sight para Glock | TM Glock 17 Gen5 MOS | incompatible | Casilla vacía («非対応»): la Gen5 MOS lleva ya el corte de corredera | tabla de opciones (tabla 7, actualizada en abril de 2026, consultada el 2026-12-21) | media |

## 4. Consumibles

| # | Pieza | Sobre réplica | Veredicto | Motivo | Evidencia | Conf. |
|---|---|---|---|---|---|---|
| K1 | TM Non-Flon Gun Power 300 g | TM Hi-Capa 5.1 | compatible | «●» | tabla de suministros (tabla 11, actualizada en abril de 2026, consultada el 2026-12-21) | alta |
| K2 | TM Gun Power HFC134a 400 g | TM Glock 17 Gen4 | compatible | «●» | tabla de suministros (tabla 11, actualizada en abril de 2026, consultada el 2026-12-21) | alta |
| K3 | TM Finest BB 0,2 g (1 kg) | TM SIG P226 E2 | compatible | «●» | tabla de suministros (tabla 11, actualizada en abril de 2026, consultada el 2026-12-21) | alta |
| K4 | TM Finest BB 0,25 g (1 kg) | TM Hi-Capa 5.1R negro | incompatible | Casilla vacía («非対応»): los Hi-Capa 5.1R no admiten 0,25 g. Réplica fuera de esta semilla; se anota por si entra | tabla de suministros (tabla 11, actualizada en abril de 2026, consultada el 2026-12-21) | media |

## 5. Monturas y adaptadores

| # | Pieza | Sobre réplica | Veredicto | Motivo | Evidencia | Conf. |
|---|---|---|---|---|---|---|
| A1 | TM subraíl de la Hi-Capa 5.1 Government | TM Hi-Capa 5.1 Government | requiere_modificacion | La ficha dice «専用工具でフレームに穴を空け» (taladrar el armazón con la plantilla); el paquete incluye subraíl, tornillos y una «取付穴加工治具» (plantilla para taladrar los agujeros de montaje) | Ficha oficial gas/blowback/55 | alta |
| A2 | TM subraíl de la Hi-Capa 5.1 Stainless | TM Hi-Capa 5.1 Stainless | requiere_modificacion | Mismo paquete: subraíl y plantilla de taladrado | Ficha oficial gas/blowback/214 | alta |
| A3 | TM raíl de montaje del Hi-Capa D.O.R | TM Hi-Capa D.O.R | requiere_modificacion | El paquete incluye raíl de montaje, tornillos y plantilla de taladrado | Ficha oficial gas/blowback/464 | media |
| A4 | TM raíl de montaje del Hi-Capa White D.O.R | TM Hi-Capa White D.O.R | requiere_modificacion | Mismo paquete que el D.O.R negro | Ficha oficial gas/blowback/513 | media |
| A7 | TM montura Micro Pro Sight para Glock | TM Glock 19 Gen4 | compatible | La tabla de monturas marca «●» para esa montura en la G19 Gen4; la nota 1 de la tabla de opciones remite a ella | Tabla de monturas ópticas (enero 2026); ficha option/4/397 | alta |
| A5 | TM montura media y alta para Micro Pro Sight | Base de 20 mm genérica | compatible | La ficha dice que sirve para bases de 20 mm (incluida la norma Picatinny) y que es solo para el Micro Pro Sight; en la tabla de monturas, las pistolas de gas que aparecen (las Glock) tienen «×» para esta montura y las Hi-Capa y P226 no figuran, así que no se afirma para ninguna réplica de la tanda | Ficha oficial option/4/405; tabla de monturas ópticas (enero 2026) | media |
| A6 | TM montura Micro Pro Sight para Glock | TM Glock 18C (gas) | incompatible | La ficha lo dice de forma expresa: «グロック18C非対応» | Ficha oficial option/4/397 | alta |

## 6. Regla cruzada: mecanismo y marca

| # | Pieza | Sobre réplica | Veredicto | Motivo | Evidencia | Conf. |
|---|---|---|---|---|---|---|
| M1 | Función de batería externa de la TM LED Pro Light | TM Glock 17 Gen4 (gas) | incompatible | La ficha dice que la batería sirve en pistolas eléctricas (AEG); la nota 2 de la tabla la excluye en las de gas | Ficha oficial option/5/361; tabla de opciones nota 2 | alta |
| M2 | TM Pro Silencer (14 mm CCW) | TM Glock 17 Gen4 (gas) | incompatible | En la tabla de opciones de gas, solo los fusiles tienen «●»; ninguna pistola de esta tanda figura (casilla vacía = «非対応») | Tabla de opciones (Pro Silencer, filas Knights y Short) | media |
| M3 | TM Tactical Silencer (16 mm CW) | TM SIG P226 E2 | incompatible | Solo figuran FNX-45, HK45 y Mk23; la P226 tiene casilla vacía | Tabla de opciones (Tactical Silencer) | media |
| M4 | Gas HFC134a de TM | Umarex Glock 17 Gen5 MOS (CO2) | incompatible | Umarex dice que esta réplica usa solo cápsulas de CO2 de 12 g; TM vende su gas para sus pistolas de gas | Página de producto Umarex SKU 2276361 (citada, sin verificar) | media |
| M5 | Cargador TM Glock 17 (gas) | Umarex Glock 17 Gen5 MOS (CO2) | desconocido | Cruce de marcas y de mecanismo: TM no declara cruces y Umarex no publica el pozo ni si admite cargadores ajenos | Ficha TM option listing 526; Umarex SKU 2276361 | media |
| M6 | Cargador Umarex G34 (gas) | TM Glock 34 | desconocido | Cruce de marcas: la tabla de TM no lista cargadores ajenos | Umarex SKU 2276373; tabla de cargadores TM | media |
| M7 | Placas MOS de Umarex (4 incluidas) | TM Micro Pro Sight | desconocido | Umarex habla de «most micro reflex sights» sin dar las huellas; TM no publica la huella del Micro Pro Sight | Umarex SKU 2276361; ficha TM option/3/396 | media |
| M8 | Placas MOS de Umarex | TM Glock 19 Gen5 MOS | desconocido | Cruce de marcas: no hay ficha que una placa Umarex con una corredera TM | Umarex SKU 2276366; ficha TM gas/blowback/526 | media |
| M9 | Cargador de pistola eléctrica (AEG) de TM | TM Glock 18C (gas) | desconocido | TM publica tablas separadas para gas y para AEG; no se leyeron las tablas de cargadores de AEG (la de monturas sí incluye pistolas eléctricas) y no hay ficha que declare el cruce | Tabla de cargadores de gas (fila de la G18C de gas) | media |
| M10 | Rosca de boca 14 mm CCW de la Umarex G17 Gen5 MOS | Silenciador o trazador TM de 14 mm CCW | desconocido | La rosca coincide en el diámetro y el sentido publicados, pero cruza marcas y TM no lo declara para esa pistola | Umarex SKU 2276361; ficha TM option/2/086 | media |

## Recuento por veredicto

| Veredicto | Casos |
|---|---|
| compatible | 15 |
| compatible_con_adaptador | 4 |
| requiere_modificacion | 4 |
| incompatible | 16 |
| desconocido | 6 |

## Lo que falta
- Las tablas de Tokyo Marui no cubren pistolas de otras marcas (Umarex): por eso hay tantos `desconocido`.
- `requiere_modificacion`: A1 y A2 lo dicen las fichas («専用工具でフレームに穴を空け», confianza alta); A3 y A4 son inferencia desde la plantilla de taladrado (media).
- Las interfaces no reproducen la matriz oficial por modelo (p. ej. cargador G19 frente a G17, Micro Pro Sight directo en D.O.R y MOS): el motor necesita `compat_overrides` por réplica.
