# Mapa de cobertura de réplicas

Fecha: 21-12-2026. Objetivo de Javi: cubrir **todas las réplicas posibles**, sin saltarse la honestidad de datos.

## De dónde sale la lista
Inventario de **nombres de modelos** que ofrece el selector de [Hopup-Lab](https://hopup-lab.app/) (otro configurador gratuito y no comercial), leído una sola vez el 21-12-2026. Los nombres de modelos son hechos públicos y sirven aquí **solo como lista de comprobación de qué cubrir**.

**Qué NO se ha tomado de ese sitio** (principio 5, sin licencia visible): sus imágenes, sus miniaturas de piezas, sus recuentos de piezas ni ningún dato de compatibilidad. Cada réplica del catálogo se rellena con **fuentes oficiales de su fabricante**, con robots.txt respetado y sin rastreo de tiendas. Sus condiciones (página «About & privacy», leída el 21-12-2026) **prohíben extraer, copiar o redistribuir sus ilustraciones de piezas o su biblioteca de piezas, y usarlas en otra app, web, producto o conjunto de datos, sin permiso escrito** de su autor (contacto en su página). Por eso aquí no hay ni una ilustración, ni un recuento de piezas, ni un dato de piezas o de compatibilidad de ese sitio: solo nombres de modelos y familias comerciales, que son denominaciones de producto de sus fabricantes. Si algún día se quisiera usar algo más, hay que pedir permiso por escrito a su autor.

## Estado frente al catálogo
- **Plataformas (familias)**: el catálogo ya tiene 101 (`catalogo/plataformas.json`), que cubren casi toda la lista.
- **Réplicas con fuente**: hoy solo 8, todas M4 (Tokyo Marui y APS). **Este es el hueco real.**

### Familias de la lista que aún no tienen plataforma propia
Por comprobar y dar de alta con su fuente, una a una:
- SMG: APC9 (y variantes P PRO G), SPC9, PP-19 Vityaz, KAC PDW.
- LMG: PKP.
- Pistolas: CZ P-07, P-09 y P-10 (distintas de la CZ 75 ya presente), VP9.
- Variantes de M4 que podrían ser réplica y no plataforma: XM177, M4 PDW, Mk18, Noveske N4.
- DMR: SCAR 20S.

### Familias de la lista que ya existen como plataforma
AK (AK-12, AK-74, AKM, RPK, AS VAL, VSS), AUG, FAMAS, G36, G3, HK416, M14, M16, MCX, SCAR-H/L, Scorpion EVO, UMP, Vector, MP5 (A2, K, SD), MP7, MP9, MPX, SVD, M249, Mk46, PKM, Glock 17, Hi-Capa, P226, M14 EBR y SR-25.

## Orden de cobertura (réplicas con fuente oficial)
1. **M4/AR** (tanda 2 en curso) y **AK** (tanda 1 en curso): las dos plataformas del Banco v1.
2. Siguientes por valor para el jugador y por disponibilidad de fichas oficiales: MP5, G36, SCAR, HK416/416 y MCX; luego pistolas (Hi-Capa, Glock, P226/P229, CZ, VP9); luego las SMG y LMG restantes.
3. Cada tanda: ≈ 8 réplicas por plataforma, con su ficha oficial, y accesorios que las usen.

## Reglas de cada tanda
Solo airsoft. Solo páginas oficiales del fabricante; robots.txt (incluido Content-Signal) comprobado antes de cada dominio; lectura puntual a ritmo bajo; nada de tiendas ni `--live`. Lo que no se verifica queda `null` con nota. Todo `is_demo` hasta la revisión humana de procedencia.

## Riesgos
- Muchas marcas no publican fichas técnicas útiles o bloquean el acceso automático: esa réplica quedará «próximamente», no inventada.
- Glock y Kalashnikov: la protección de la forma como marca está sin verificar (consulta legal de Javi pendiente).
