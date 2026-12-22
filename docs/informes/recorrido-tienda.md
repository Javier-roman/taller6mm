# Recorrido como tienda y como cliente (22-12-2026)

Qué ve en diez minutos el dueño de una tienda que abre Taller6mm por primera vez, y qué le pasa a su cliente cuando intenta montar una M4 o una AK. Recorrido real en local, a 1440 px, sobre `feat/b6-demo-socio` (PR #117). El móvil no se ha mirado (aparcado).

## Veredicto
**Hoy una tienda no lo compraría, y con razón: no se puede montar ni una pieza.** La causa no es el aspecto, sino los datos. El catálogo tiene **cero ranuras** (`slots`), cero montajes (`mounts`) y cero adaptadores (`adapters`), y ninguna rama revisada los siembra: solo los insertan los tests. El motor (PR #111) y la interfaz nueva (`feat/b8-banco-entorno`) no lo arreglarán por sí solos.

Lo que sí convence ya: datos con enlace al fabricante y fecha, el visor 3D de la AKM y que la integración avisa a la web de la tienda. La demo y el guion se apoyan ahora en eso y dicen lo que falta antes de que la tienda lo descubra.

**Siguiente paso recomendado**: antes de enseñarlo como configurador, una M4 concreta con 5 o 6 ranuras y unas 15 piezas, todo con fuente, donde al menos una pieza **no** encaje y se explique por qué.

## Fricciones, por daño a la venta
Estado: ✅ arreglado en esta rama · 📌 anotado, es de otro agente o decisión de Javi.

| # | Qué pasa | Por qué daña | Estado |
|---|---|---|---|
| 1 | No se puede montar ninguna pieza: el desplegable «Ranura» está vacío en M4 y AK | Es el producto. El guion anterior pedía «añade una pieza» y habría fallado en directo | 📌 Datos (semillas del Banco). ✅ La demo y el guion lo dicen |
| 2 | El configurador dice «Estado global: Compatible» sin piezas y sin motor | Un «compatible» que no ha comprobado nada destruye la confianza en todos los demás | 📌 `packages/banco/src/evaluator.ts`: con 0 piezas no debería haber veredicto. ✅ El panel de la demo ya no lo repite |
| 3 | El configurador incrustado parece un panel de depuración: botones pegados («DeshacerRehacerVista 2DVista 3D»), «Datos técnicos (depuración)» | Es lo que verían los clientes de la tienda | 📌 Rediseño del Banco. ✅ Aviso «En construcción» encima |
| 4 | El guion prometía veredictos con fuente, vistas 2D/3D, cambio de idioma y «3 líneas es toda la integración» | Una promesa que falla en la reunión cuesta la venta | ✅ Guion nuevo, con lista de qué no enseñar ni prometer |
| 5 | La demo empezaba por un producto falso con una silueta pobre y un panel para programadores | El dueño no es programador: no veía qué gana | ✅ «Qué recibes», «qué funciona hoy», «qué no», «qué te pediríamos»; código plegado |
| 6 | No hay siguiente paso: ni precio, ni contacto, ni condiciones, ni páginas legales | Aunque le guste, no puede decir que sí | 📌 Javi (ver preguntas) |
| 7 | «Monta tu réplica», el botón principal de La Armería, abre una hoja que dice que llega en la Fase 3 | El cliente choca en el primer clic | 📌 La Armería (no se toca ahora). El guion lo evita |
| 8 | Las 8 réplicas con ficha de fabricante (6 Tokyo Marui, 2 APS) daban 404, aunque el configurador las ofrecía | Son las únicas que un cliente reconoce, y lo mejor documentado del catálogo | ✅ Visibles fuera de producción |
| 9 | La AK no llega a la demo: solo ofrece M4. El Banco lista además `ak105-lamoot`, retirada de las fichas | Medio catálogo del cliente no existe, y hay dos listas que no coinciden | 📌 Banco y semilla AK (PR #106) |
| 10 | El guion decía que recibimos «ningún» dato, pero el servidor ve la IP del visitante | Una tienda con asesor legal lo detecta | ✅ Panel y guion corregidos. 📌 Falta el criterio legal |
| 11 | Los filtros de marca y plataforma se desactivaban en accesorios diciendo que no tenían esos datos; sí los tienen | Impide lo primero que hace un comprador | ✅ Funcionan y aclaran que no comprueban si encaja |
| 12 | «mira holografica» daba 0 resultados | Es como busca la gente | ✅ Salen las coincidencias parciales, con aviso |
| 13 | Fichas con columnas enteras de «Desconocida» y 11 veces «Relación sin fuente» | La honestidad se leía como catálogo vacío | ✅ Una línea que nombra lo que falta; el aviso, por grupo |
| 14 | Cifras de ejemplo en La Armería: «8 tiendas», «3 bajadas», «135 accesorios» (el buscador da 152), «0 réplicas publicadas», y el lema «Todo el mercado del airsoft» | Llevan la marca DEMO, pero juntas parecen más de lo que hay | 📌 La Armería |
| 15 | En un checkout limpio, La Armería sale vacía y las réplicas con la imagen rota | Riesgo real el día de la reunión | ✅ Lista previa en el guion |
| 16 | Títulos con texto japonés | Parecen un error | ✅ Título legible; el nombre original, en los datos |
| 17 | Notas internas a la vista («Ficha oficial del fabricante (electric/standard/40)») y una plataforma llamada «Colt M4A1 / M4 CQB», marca de arma real | Resta oficio; lo segundo es además una duda de marcas | 📌 Datos del catálogo |

## Capturas
Carpeta `capturas/2026-12-22-recorrido-tienda/`. Solo hay pantallas propias.

| | Antes | Después |
|---|---|---|
| Demo | ![Demo antes](capturas/2026-12-22-recorrido-tienda/antes-demo.png) | ![Demo después](capturas/2026-12-22-recorrido-tienda/despues-demo.png) |
| Réplica elegida, sin ranuras | ![Sin ranuras, antes](capturas/2026-12-22-recorrido-tienda/antes-demo-sin-ranuras.png) | ![Réplica elegida, después](capturas/2026-12-22-recorrido-tienda/despues-demo-replica-elegida.png) |
| Réplicas | ![Réplicas antes](capturas/2026-12-22-recorrido-tienda/antes-replicas.png) | ![Réplicas después](capturas/2026-12-22-recorrido-tienda/despues-replicas.png) |
| Tokyo Marui M4A1 | ![404 antes](capturas/2026-12-22-recorrido-tienda/antes-ficha-tokyo-marui.png) | ![Ficha después](capturas/2026-12-22-recorrido-tienda/despues-ficha-tokyo-marui.png) |
| Plataforma M4 | ![M4 antes](capturas/2026-12-22-recorrido-tienda/antes-plataforma-m4.png) | ![M4 después](capturas/2026-12-22-recorrido-tienda/despues-plataforma-m4.png) |
| Accesorios | ![Accesorios antes](capturas/2026-12-22-recorrido-tienda/antes-accesorios.png) | ![Accesorios después](capturas/2026-12-22-recorrido-tienda/despues-accesorios.png) |

La Armería, sin cambios (fricción 7): ![Monta tu réplica](capturas/2026-12-22-recorrido-tienda/armeria-monta-tu-replica.png)

## Argumento comercial (propuesta)
> **Tu cliente sabe si la pieza le vale antes de comprarla, sin salir de tu tienda.**

1. **Menos dudas antes de comprar.** El cliente elige su réplica y ve qué encaja y por qué, con la fuente delante.
2. **La venta es tuya.** No vendemos ni cobramos: el botón de cada pieza lleva a tu ficha.
3. **Poco trabajo para empezar.** Dos líneas de código, tus colores y tu dominio en la lista. El botón de compra necesita además relacionar tus referencias.
4. **No te hacemos quedar mal.** Si no sabemos algo, lo decimos.

Los puntos 1 y 2 describen el **objetivo de la v1**, no lo que hay hoy: no se pueden usar en presente hasta cerrar la fricción 1. Tampoco se debe afirmar que reduce devoluciones o aumenta ventas, porque no hay ningún dato. Es una hipótesis para medir con la primera tienda.

**Oferta para la primera tienda**: piloto con una plataforma (M4) y las piezas que esa tienda vende. Ella aporta sus 20 preguntas de compatibilidad más repetidas y revisa los veredictos; a cambio, participa en qué se construye. Precio y duración los decide Javi.

## Preguntas que hará una tienda y no sabemos contestar
**Negocio**
1. ¿Cuánto cuesta, y cuánto costará después del piloto?
2. ¿Cuándo se podrá usar de verdad?
3. ¿Mis clientes verán piezas que yo no vendo, o enlaces a mi competencia?
4. ¿Lo tendrá también la tienda de al lado?
5. ¿Qué tiendas lo usan ya y qué resultados tienen? (Hoy, ninguna.)

**Catálogo**

6. ¿Cuántas de las réplicas y piezas que vendo están? ¿Quién añade las que faltan y en cuánto tiempo?
7. ¿Quién relaciona mis referencias con vuestras piezas y quién lo mantiene? ¿Tiene que ser público ese mapa? (Hoy lo sería.)
8. ¿Podéis enseñar mi precio y mi stock? (En v1, no.)

**Responsabilidad y soporte**

9. Si decís que encaja y no encaja, ¿quién paga la devolución?
10. ¿A quién llamo si falla un sábado? ¿Qué pasa en mi web si os caéis?
11. ¿Qué pasa si el proyecto se para?

**Legal**

12. ¿Hace falta un contrato de tratamiento de datos? ¿Qué pongo en mi política de privacidad?
13. ¿Tenéis permiso para usar los nombres de las marcas y los modelos 3D?

**Técnica**

14. ¿Funciona con PrestaShop, WooCommerce o Shopify? (No se ha probado en ninguna.)
15. ¿Funciona en móvil? (No está revisado.) ¿En otros idiomas? (Solo español.)
16. ¿Hace más lenta mi web? El cargador pesa unos 1,7 KB comprimido; el efecto del configurador completo en una página ajena no está medido.
17. ¿Podéis cambiar el código que cargo sin avisarme? (Hoy, sí: falta una URL versionada con `integrity`.)
18. ¿Me diréis cuánta gente lo usa y qué monta? (No hay analítica.)

**Para decidir antes de la primera reunión**: 1, 3, 7, 9 y 12. Las demás admiten un «todavía no lo sabemos».

## Qué se ha comprobado
- E2E a 1440 px de demo, catálogo y réplicas: 52 en verde y 1 omitido (el de producción, que necesita otro entorno). Incluyen axe en las páginas tocadas.
- Tests unitarios de `apps/web` y `packages/db`, tipos y Biome, en verde.
- **No comprobado**: `pnpm verify` completo, Lighthouse, móvil, preview desplegada ni una web de tienda real.
