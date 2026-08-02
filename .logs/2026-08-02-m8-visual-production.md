# M8 — Producción visual

## Alcance

- Integración del campo de batalla mediterráneo `ceutio-battlefield-v2.png` bajo la cuadrícula, con fallback a la vista M4.
- Lenguaje de proyectil propio por defensa y trayectorias hacia los objetivos reales del evento `defense-fired`.
- Impactos retardados, destello de daño, retroceso/orientación de torres, infiltración y daño urbano más expresivos.
- Animación procedural diferenciada para las siete familias enemigas, incluido un tratamiento de comandante inequívoco.
- Edificios urbanos con tres bandas visuales de daño, humo/fuego y estado destruido.
- Movimiento reducido: elimina balanceo, bob, rotor, humo móvil y acorta/limpia efectos transitorios.

## Decisiones y tradeoffs

- Toda animación se deriva de `state.tick`, IDs estables o tiempo visual; no se modifica la simulación ni su determinismo.
- Los proyectiles se limitan a 96 y los efectos a 160 para impedir crecimiento sostenido en oleadas densas.
- Se muestran como máximo ocho blancos por evento de disparo; conserva la lectura de ataques de área sin saturar el frame.
- El atlas raster de defensas generado durante la sesión no se integra todavía: la escena compone todas las entidades en un único `Graphics` ordenado y una capa de `Image` rompería la intercalación isométrica. Las primitivas mejoradas siguen siendo el renderer de producción.

## Archivos

- `src/app/GameScene.ts`
- `src/render/drawPrimitives.ts`
- `src/render/combatMotion.ts`
- `tests/unit/combat-motion.test.ts`
- `public/assets/ceutio-battlefield-v2.png` (creado por el agente principal)

## Verificación

- `npm run lint` — correcto.
- `npm run typecheck` — correcto.
- `vitest run tests/unit/combat-motion.test.ts` — 3/3.
- `npm test` — 28/28.
- `npm run build` — correcto; permanece el aviso conocido de chunk Phaser superior a 500 kB.

## Siguiente paso

- QA visual y de frame time en los cuatro viewports objetivo; el agente principal realizará capturas y ajuste final de opacidades.
