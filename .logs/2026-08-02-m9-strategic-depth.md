# M9 — Profundidad estratégica

## Alcance

- Tres distritos derivados de sus dos negocios, con estados `active`, `degraded` y `fallen`.
- Poniente multiplica el ingreso global por 1,20 / 1,10 / 1,00.
- Miramar multiplica la recuperación de recarga por 1,20 / 1,10 / 1,00.
- El Foso multiplica el daño defensivo por 1,15 / 1,075 / 1,00.
- Las reparaciones ordinarias y la reparación de emergencia recuperan los bonos al elevar la condición agregada.
- El comandante de cada quinta oleada proyecta un enlace de mando: aliados vivos de su carril reciben un 30% menos de daño de defensas y EMP. El comandante queda expuesto y la protección desaparece al eliminarlo.
- El panel urbano muestra los tres bonos, su estado y potencia; el estado inferior explica el enlace hostil cuando hay un comandante vivo.

## Decisiones y tradeoffs

- El estado distrital es derivado y puro; no se duplica en `GameState`, no usa tiempo de pared y no requiere migración de persistencia.
- Umbral activo: condición media del distrito mayor o igual a 70. Entre 0 y 70 queda degradado; a 0 queda caído.
- La protección del comandante se deriva del arquetipo y carril ya existentes. No añade escudos persistentes ni un estado imposible de limpiar.
- Los multiplicadores son moderados para que reparar compita con construir/mejorar/habilidad sin convertir un distrito en requisito absoluto.

## Archivos

- `src/game/districts.ts`, `src/game/types.ts`, `src/game/economy.ts`, `src/game/abilities.ts`, `src/game/combat.ts`, `src/game/index.ts`
- `src/main.ts`, `src/ui/types.ts`, `src/ui/controller.ts`, `src/styles.css`
- `tests/unit/m9-strategy.test.ts`
- `PLAN.md`

## Coordinación transversal

- Se preservó `armorPierce` de M7 en `combat.ts`; el bono del Foso y el enlace de comandante se aplican después de calcular la armadura efectiva.
- Se preservaron `previewNextWave` y los exports de telemetría M7 en `game/index.ts`.
- No se tocaron `config.ts`, `waves.ts`, `GameScene.ts`, `render/**` ni `audio/**`; los cambios visuales M8 permanecen intactos. En `styles.css` sólo se añadieron dos reglas de color para el subtítulo distrital degradado/caído.

## Verificación

- `npm test -- tests/unit/m9-strategy.test.ts` — 5/5.
- `npm test` — 6 archivos, 28/28.
- `npm run lint` — correcto.
- `npm run typecheck` — correcto.
- `npm run build` — correcto; permanece el aviso conocido del chunk Phaser superior a 500 kB.
- Inspección en la instancia local `127.0.0.1:4173`: HUD con `3/3`, ingreso `+42`, seis subtítulos de bono accesibles, sin clipping visible ni errores/avisos de consola.
- Playwright CLI no pudo iniciar su webServer porque el puerto 4173 ya estaba ocupado por la instancia local; se verificó esa misma instancia mediante inspección DOM y captura en vivo sin detenerla.
