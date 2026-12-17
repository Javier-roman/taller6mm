---
name: revisar-ux
description: Revisión de intuición y lógica de un flujo de usuario (no de estética): recorre la tarea en el navegador, mide pasos y fricción con el subagente arquitecto-ux y corrige lo bloqueante e importante. Hermana de /revisar-ui.
argument-hint: "[flujo, p. ej. 'editar una cota' o 'montar mi réplica']"
---

Revisa el flujo `$ARGUMENTS`. Si está vacío, pregunta cuál (una frase: quién hace qué).

1. Define la **tarea** en una frase y la ruta de inicio. Comprueba que el servidor está en marcha y usa el MCP de Playwright (solo escritorio, 1440 px, salvo que Javi reabra el móvil).
2. **Recorre el flujo tú mismo** de principio a fin y anota pasos, clics y decisiones. Captura cada pantalla del recorrido en `docs/informes/capturas/<fecha>-ux-<flujo>/`.
3. Repítelo solo con teclado y, si procede, sin JavaScript.
4. Delega el análisis al subagente `arquitecto-ux` (solo si Javi ha autorizado lanzar agentes) con las capturas, la tarea y los pasos medidos. Si no hay permiso para agentes, aplica tú la lista de `docs/02-experiencia-y-diseno.md` §7.
5. Aplica las correcciones **bloqueantes** e **importantes**; deja listadas las de **pulido**.
6. Repite el recorrido y entrega el antes y el después: pasos y clics antes/después y un resumen de 3-5 líneas.
