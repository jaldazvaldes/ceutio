# PLAN.md — CEUTIO

## Estado

| Hito | Estado | Evidencia |
| --- | --- | --- |
| M0 — Fundación | Completo | Vite, TypeScript estricto, Phaser, Vitest, ESLint, Playwright y build operativos |
| M1 — Vertical slice | Completo | Tres flancos, A*, construcción, oleadas, infiltración, reparación y reinicio verificados |
| M2 — Ciudad y economía | Completo | Seis negocios, ingresos proporcionales, brigada, integridad y derrota visibles y probados |
| M3 — Defensa completa | Completo | Cuatro defensas, niveles, venta, siete enemigos, tres habilidades, comandantes y escalado infinito |
| M4 — Identidad audiovisual | Completo | Arte ImageGen original, render 2.5D, HUD, partículas y audio procedural integrados |
| M5 — UX y accesibilidad | Completo | Tutorial, pausa, velocidad, ajustes, récord, foco, movimiento reducido y resize robusto |
| M6 — QA y entrega local | Completo | `npm run check` y 10/10 E2E pasan; QA visual en cuatro viewports, consola limpia y benchmark con 120 enemigos |
| M7 — Alpha de combate | Completo | Primeras 15 oleadas afinadas, roles defensivos, briefing exacto y telemetría local visibles; 4 pruebas M7 |
| M8 — Producción visual | Completo | Campo de batalla ImageGen v2, proyectiles, impactos, animación, daño urbano y movimiento reducido; 3 pruebas M8 |
| M9 — Profundidad estratégica | Completo | Tres bonos distritales recuperables, enlace protector de comandante, HUD accesible y 5 pruebas deterministas |
| M10 — Campo de batalla ilustrado | Completo | Mapa RTS ImageGen v3, cuatro torres raster integradas, pooling, HUD pulido, 32/32 unitarias y 10/10 E2E |

## Resumen

Tower defense isométrico de supervivencia infinita ambientado en una Ceuta alternativa de futuro cercano. El jugador defenderá tres flancos frente a una fuerza militar ficticia, construirá laberintos defensivos y reparará negocios dañados para recuperar ingresos e integridad urbana.

Será un juego local para PC, sin backend, cuentas ni despliegue durante el MVP.

## Normas del repositorio

- `PLAN.md` es la fuente de verdad: debe consultarse antes de iniciar cualquier tarea y actualizarse al completar hitos o cambiar alcance.
- `AGENTS.md` contiene las instrucciones permanentes de desarrollo.
- Cada sesión genera `.logs/YYYY-MM-DD-descripción.md` con alcance, decisiones, archivos, comandos, pruebas, incidencias y siguiente paso.
- Cada colección de ImageGen tiene `.prompts/nombre-colección.md` con prompt final, restricciones, herramienta utilizada y rutas de los recursos.
- No se cierra una funcionalidad sin ejecutar al menos typecheck, pruebas relacionadas y build.
- Context7 se usa para Phaser cuando está disponible; en caso contrario, se consulta exclusivamente la documentación oficial de Phaser.

## Diseño e interfaces

- Mapa isométrico de `32 × 20` casillas, tres entradas y tres distritos.
- Colocación libre mediante cuadrícula. A* recalcula rutas al construir o vender y rechaza bloqueos totales.
- Seis negocios con condición `0–100`; sus ingresos son proporcionales a su estado.
- Las infiltraciones dañan negocios. Las reparaciones consumen créditos y tiempo, y todo daño es reversible antes de alcanzar integridad cero.
- Oleadas infinitas, descanso entre oleadas, comandante cada cinco y récord local. No hay victoria terminal.
- Cuatro defensas: Vigía, Bastión, Alborán y Nexo; tres mejoras y venta.
- Siete enemigos ficticios con siluetas y funciones diferenciadas.
- Habilidades: EMP (`Q`), barrera (`W`) y reparación de emergencia (`E`).
- Controles adicionales: `1–4` construir, `U` mejorar, `X` vender, `Espacio` velocidad y `Esc` cancelar/pausar.
- Arte 2.5D mediterráneo original, HUD táctico oscuro y legibilidad propia de un RTS moderno.

Interfaces deterministas principales:

```ts
createGame(seed): GameState
stepGame(state, input, fixedDelta): StepResult
tryPlaceDefense(state, cell, type): PlacementResult
queueRepair(state, businessId): RepairResult
```

Persistencia `ceutio:v1`: mejor puntuación, máxima oleada, sonido y movimiento reducido.

## Hitos

1. **M0 — Fundación**
   - Crear `PLAN.md`, `AGENTS.md`, `.logs/`, `.prompts/` y el proyecto Vite/TypeScript/Phaser.
   - Configurar lint, typecheck, Vitest, Playwright y build.
   - Aceptación: aplicación y build arrancan sin errores.

2. **M1 — Vertical slice**
   - Mapa provisional, cuadrícula, tres flancos, A*, una torre, un enemigo, oleadas, créditos e infiltración.
   - Aceptación: construir, redirigir, rechazar bloqueos, recibir daño, reparar y reiniciar funcionan.

3. **M2 — Ciudad y economía**
   - Seis negocios, ingresos variables, integridad, brigada de reparación y derrota.
   - Aceptación: daño, caída de ingresos y recuperación son visibles y coherentes.

4. **M3 — Defensa completa**
   - Torres, mejoras, venta, siete enemigos, habilidades, comandantes y escalado infinito.
   - Aceptación: diez oleadas deterministas son jugables sin bloqueos ni estados imposibles.

5. **M4 — Identidad audiovisual**
   - Crear e integrar arte con ImageGen, efectos, partículas, HUD, música y sonido.
   - Guardar todos los prompts reutilizables en `.prompts/`.
   - Aceptación: mapa, rutas, equipos, alcance y estado urbano son legibles a `1280 × 720`.

6. **M5 — UX y accesibilidad**
   - Tutorial, pausa, velocidades, opciones, récord, foco visible, movimiento reducido y resize robusto.
   - Aceptación: partida completa con ratón y teclado sin clipping ni scroll accidental.

7. **M6 — QA y entrega local**
   - Equilibrio, pruebas deterministas, simulaciones largas y QA funcional/visual con Playwright Interactive.
   - Aceptación: lint, typecheck, unitarias y build pasan; cero errores de consola y objetivo de 60 FPS con 120 enemigos.

8. **M7 — Alpha de combate**
   - Afinar economía, descanso, composición y escalado de las primeras quince oleadas.
   - Reforzar el papel de Vigía, Bastión, Alborán y Nexo sin una opción dominante.
   - Añadir telemetría local de partida y una lectura previa de la siguiente oleada.
   - Mejorar feedback inmediato de disparos, bajas, infiltraciones y recompensas.
   - Aceptación: quince oleadas deterministas permanecen válidas, las cuatro defensas tienen utilidad observable y el jugador entiende ritmo, amenaza y resultado de sus decisiones.

9. **M8 — Producción visual**
   - Crear una segunda colección gráfica mediterránea original con ImageGen y archivar sus prompts.
   - Integrar un campo de batalla más rico, siluetas diferenciadas, animación procedural, proyectiles, impactos y estados de daño.
   - Mantener legibilidad de rutas, alcance, objetivos, distritos y efectos con movimiento reducido.
   - Aceptación: las siete familias enemigas y las cuatro defensas se distinguen en movimiento; el feedback visual es estable y legible en los cuatro viewports objetivo.

10. **M9 — Profundidad estratégica**
   - Dar a cada distrito una bonificación operativa ligada al estado de sus dos negocios.
   - Hacer visible cuándo una bonificación está activa, degradada o recuperada mediante reparación.
   - Añadir mecánicas específicas para comandantes y decisiones reales entre construir, mejorar, usar habilidades o reparar.
   - Aceptación: el mismo seed conserva determinismo; perder o recuperar un distrito altera una regla observable; comandantes cambian la prioridad táctica sin crear estados imposibles.

11. **M10 — Campo de batalla ilustrado**
   - Generar con ImageGen un mapa RTS mediterráneo original alineado con la cuadrícula y los tres flancos.
   - Generar e integrar cuatro torres isométricas coherentes, con silueta, función y color propios.
   - Sustituir la apariencia provisional de tablero vacío por terreno, caminos, costa, fortificaciones y distritos legibles.
   - Reforzar materiales, profundidad, contraste, tarjetas de órdenes y atmósfera del HUD sin copiar recursos, nombres o layouts de ninguna franquicia.
   - Mantener interacción, determinismo, movimiento reducido, responsive y rendimiento con oleadas densas.
   - Aceptación: el mapa se percibe como un lugar construido; las cuatro torres generadas aparecen realmente en partida y siguen la profundidad isométrica; rutas, casillas, enemigos y edificios conservan legibilidad en los cuatro viewports objetivo.

## Pruebas obligatorias

- Igual semilla e inputs producen el mismo estado independientemente del renderizado.
- Construir, mejorar o vender nunca bloquea todos los caminos.
- Daño, ingresos, reparación, integridad y derrota se aplican una sola vez.
- Reiniciar elimina entradas retenidas, proyectiles, temporizadores y bucles duplicados.
- Pausa y pestaña oculta congelan la simulación sin saltos posteriores.
- Sesiones prolongadas no generan `NaN`, fugas o crecimiento ilimitado.
- Playwright cubre menú, construcción, mejora, venta, habilidades, daño, reparación, pausa, derrota y reinicio.
- QA visual en `1920×1080`, `1440×900`, `1280×720` y `1024×640`.
- El soporte táctil, backend, multijugador y despliegue quedan explícitamente fuera del MVP.
