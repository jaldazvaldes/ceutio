# CEUTIO

Tower defense isométrico de supervivencia infinita ambientado en una Ceuta alternativa de futuro cercano. Defiende tres flancos, redirige las rutas enemigas y repara los seis negocios que sostienen la economía urbana.

## Ejecutar

Requiere Node.js 20 o posterior.

```bash
npm install
npm run dev
```

Vite mostrará la URL local de la partida. No hay backend, cuentas ni servicios externos durante la ejecución.

## Controles

- Ratón: colocar y seleccionar defensas; elegir celda o flanco para habilidades.
- `1`–`4`: Vigía, Bastión, Alborán y Nexo.
- `Q`, `W`, `E`: EMP, barrera y reparación de emergencia.
- `U`: mejorar; `X`: vender; `Espacio`: alternar velocidad.
- `Esc`: cancelar la orden actual o pausar.

## Verificación

```bash
npm run lint
npm run typecheck
npm test
npm run build
npm run test:e2e
```

La simulación pura vive en `src/game` y no depende de Phaser, audio, almacenamiento ni tiempo de pared. Consulta [PLAN.md](./PLAN.md) para el diseño y el estado de los hitos, y [AGENTS.md](./AGENTS.md) para las reglas permanentes de desarrollo.
