# M10 — Renderer raster de torres

## Alcance

- Integrar los cuatro PNG transparentes de torres generados para M10 como objetos `Image` reales de Phaser.
- Mantener un fallback geométrico si alguna textura no está disponible.
- Conservar selección, niveles, orientación, retroceso, movimiento reducido y lectura isométrica.
- Dar mayor presencia al campo de batalla ilustrado v3 sin perder cuadrícula ni rutas.

## Decisiones

- Cada defensa activa conserva un sprite asociado por `defenseId`; al vender o reiniciar, el objeto vuelve a un pool reutilizable.
- La previsualización de colocación utiliza un único sprite reutilizable.
- La proyección del PNG no se rota libremente porque deformaría la perspectiva isométrica dibujada: la orientación se comunica con `flipX`, un lean máximo de 0,025 radianes y el retroceso opuesto al objetivo.
- Los niveles 1–3 aumentan el tamaño un 7,5% por nivel y muestran de uno a tres indicadores con el color funcional de la defensa.
- El movimiento reducido conserva orientación y nivel, pero elimina lean y retroceso.
- Las torres raster se ordenan entre sí con `getIsoDepth`; el `Graphics` de entidades queda en un plano intermedio para evitar que todas las unidades queden siempre por delante o detrás.
- El mapa v3 se muestra sin tintado, con un velo oscuro ligero. La cuadrícula queda sutil durante combate y aumenta su contraste al elegir una defensa; las rutas conservan contraste permanente.

## Archivos

- `src/app/GameScene.ts`
- `src/render/towerSprites.ts`
- `tests/unit/tower-sprites.test.ts`
- `.logs/2026-08-02-m10-sprite-renderer.md`

## Comandos y pruebas

- `npm run lint` — correcto.
- `npm run typecheck` — correcto.
- `vitest run tests/unit/tower-sprites.test.ts` — 4/4 pruebas correctas.
- `npm test` — 32/32 pruebas correctas en 7 archivos.
- `npm run build` — correcto; los cinco assets M10 quedan resueltos. Persiste únicamente el aviso conocido de chunk Phaser superior a 500 kB.
- `playwright test --project=chromium` — 10/10 flujos correctos, incluidos los cuatro viewports objetivo.

## Inventario de QA visual

| Afirmación/estado | Comprobación funcional | Evidencia visual esperada |
| --- | --- | --- |
| El mapa v3 sustituye al tablero vacío | Iniciar una operación | Isla, costa, carreteras y ciudad visibles bajo cuadrícula y rutas |
| Las cuatro defensas usan sus PNG | Construir con teclas `1–4` en casillas libres | Cuatro siluetas raster distintas, sin fondos ni fragmentos |
| Escala y origen coherentes | Colocar torres contiguas y separadas | Bases ancladas a las casillas, sin gigantismo ni solapamiento absurdo |
| Selección y niveles continúan legibles | Seleccionar y mejorar una torre | Bracket de selección y dos indicadores de nivel visibles |
| Facing y retroceso no rompen la proyección | Observar una torre durante disparo | Cambio lateral/recoil breve, sin rotar toda la base de forma antinatural |
| Pool y preview no dejan residuos | Vender una torre, cambiar varias veces de tarjeta y volver a construir | Sin sprites fantasma ni preview retenida |
| Movimiento reducido conserva información | Activar el ajuste y repetir colocación/disparo | Misma silueta/nivel, sin lean ni recoil |

Exploración adicional: construir/vender/reconstruir repetidamente para forzar reutilización; observar una oleada con enemigos pasando delante y detrás del plano medio de torres.

## Incidencias

- La primera ejecución paralela dentro del sandbox falló con `EPERM` al resolver el directorio de usuario. Las mismas verificaciones se ejecutaron correctamente con los prefijos aprobados fuera del sandbox.
- Los primeros recortes de Vigía y Bastión conservaban fragmentos mínimos en el borde. La colección final se volvió a limpiar antes de QA y ya no presenta residuos visibles.

## QA ejecutada

- Playwright Interactive a `1280×720`, con interacción normal de teclado y ratón.
- Construidas Vigía, Bastión, Alborán y Nexo en cuatro casillas distintas: cuatro altas correctas y consola limpia.
- Mapa v3 visible bajo la cuadrícula contextual; costa, carreteras y distrito urbano permanecen reconocibles tanto en combate como en modo de despliegue.
- Las bases de las cuatro siluetas quedan ancladas a su casilla con una escala coherente de `57–66 px` lógicos.
- Bastión seleccionado y mejorado de nivel 1 a 2: rango, bracket, nivel y panel de unidad permanecen legibles.
- Bastión vendido, ciclo rápido por `1–4` y reconstrucción completada: el pool no deja sprites ni previews fantasma.
- Movimiento reducido activado desde Ajustes; la información visual permanece y las pruebas puras confirman ausencia de recoil/lean.
- Oleada observada con proyectiles y enemigos en el plano intermedio: no se detectó clipping, fondo opaco, distorsión ni profundidad visual gravemente incorrecta.
- Evidencia: `.logs/screenshots/m10-sprite-renderer-1280x720.png`.

## Siguiente paso

- Integrar esta evidencia en el cierre global de M10 y mantener el servidor local abierto para la revisión del usuario.
