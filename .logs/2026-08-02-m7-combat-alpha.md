# M7 â€” Alpha de combate (2026-08-02)

## Alcance

- Ajuste de las primeras quince oleadas y de los cuatro roles defensivos.
- PrevisiÃ³n determinista y pura de la siguiente oleada, sin estado de UI.
- TelemetrÃ­a local, serializable e inmutable derivada de `GameEvent`.

## Decisiones

- Las oleadas 1â€“8 usan pesos de composiciÃ³n explÃ­citos; desde la 8 se mantiene la composiciÃ³n madura. El nÃºmero es `min(120, 6 + 2 * oleada)` y el intervalo nunca baja de 0,25 s.
- Las familias aparecen en orden de aprendizaje: explorador/asaltante, saboteador, blindado, dron e ingeniero. El comandante conserva una apariciÃ³n final en cada quinta oleada.
- VigÃ­a es respuesta rÃ¡pida, BastiÃ³n atraviesa armadura, AlborÃ¡n deniega grupos mediante radio de impacto y Nexo controla movimiento con ralentizaciÃ³n. El nuevo `armorPierce` sÃ³lo afecta al daÃ±o de BastiÃ³n.
- `previewNextWave(state)` es exacto durante el descanso con el campo `exact`; `deriveCombatTelemetry` y `recordMatchTelemetry` no mutan ni escriben almacenamiento.

## Archivos

- `src/game/config.ts`, `src/game/combat.ts`, `src/game/waves.ts`, `src/game/telemetry.ts`, `src/game/index.ts`
- `tests/unit/m7-combat.test.ts`

## Evidencia

- `npm run typecheck` pasa.
- `npm test -- --run tests/unit/m7-combat.test.ts tests/unit/game-core.test.ts tests/simulation/long-run.test.ts` pasa: 3 archivos, 17 pruebas.
- `npm run lint` sigue detectando cinco errores ajenos preexistentes de `no-case-declarations` en `src/render/drawPrimitives.ts` (lÃ­neas 611, 612, 706, 753 y 754); no se modificÃ³ ese archivo por coordinaciÃ³n de M8.

## Siguiente paso

- El consumidor de HUD puede llamar a `deriveCombatTelemetry` tras cada `stepGame` y mostrar `nextWave` exclusivamente durante descansos.
