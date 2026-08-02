# QA inventory — 2026-08-02

## User-visible claims and controls

| Claim/control | Functional check | Visual state/evidence |
| --- | --- | --- |
| Original isometric CEUTIO battlefield | Start a seeded run; canvas renders and advances | Menu and active-board screenshots at 1280×720 and 1920×1080 |
| Three live routes that cannot all be blocked | Build on free cells; unit tests exhaust route-blocking placements | Active board with route overlays and placement preview |
| Four buildable/upgradable/sellable defenses | Hotkeys 1–4, click, U and X | Board after placement and selection range |
| Infinite waves and escalating contacts | Deterministic 36,000-tick simulation reaches 10+ waves | Dense seeded simulation screenshot where practical |
| Six businesses drive income and integrity | Core tests cover infiltration, reduced income and repair | City panel in healthy and damaged states |
| EMP, barrier and emergency repair | Core tests and keyboard/button activation | Ability deck ready/cooldown states |
| Pause, 1×/2×, restart and menu states | Full button/key cycles | Pause and result screenshots |
| Audio and reduced-motion preferences persist | Toggle, reload and defensive storage tests | Settings overlay at 1024×640 |
| Desktop viewport is fully usable | Numeric bounds plus screenshot review | 1920×1080, 1440×900, 1280×720, 1024×640 |
| Keyboard and semantic controls are accessible | Role/name interactions, focus loop and visible focus | Menu/settings/help overlays |

## Exploratory scenarios

1. Rapidly alternate pause/resume, speed and restart while a build order is selected; verify no duplicated RAF loop, held order or audio ambience.
2. Attempt occupied, reserved and route-blocking placements while enemies are moving; verify rejection feedback and unchanged credits/routes.
3. Hide the tab during a wave and return; verify automatic pause and no catch-up burst.
4. Use corrupt/disabled localStorage and unavailable Web Audio; verify the game still starts and remains playable.

## Evidencia de cierre

- `npm run check`: correcto; 16/16 pruebas unitarias y de simulación.
- `npm run test:e2e`: correcto; 10/10 escenarios en Chromium.
- Playwright Interactive recorrió con ratón y teclado reales construcción, mejora, venta, Q/W/E, pausa, velocidad, daño, reparación, ajustes, ayuda, derrota y reinicio.
- Las capturas revisadas están en `.logs/screenshots/`; no presentan scroll, clipping ni errores de consola en los cuatro viewports objetivo.
- Benchmark de simulación con 120 enemigos y 18 torres: mediana `0,015881 ms/step`; colecciones acotadas y valores finitos.
