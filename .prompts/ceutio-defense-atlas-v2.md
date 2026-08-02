# CEUTIO — Defense atlas v2

## Herramienta

- OpenAI ImageGen, herramienta integrada (`image_gen`).
- Uso: `stylized-concept`.
- Transparencia: fondo cromático integrado + eliminación local con el helper oficial de la skill ImageGen.

## Referencias

- `public/assets/ceutio-battlefield-v3.png`: paleta, iluminación y ángulo de cámara.
- `public/assets/ceutio-defense-atlas-v1.png`: detalle/materiales, sin copiar diseños.

## Prompt final

```text
Use case: stylized-concept
Asset type: production isometric tower sprite atlas for a browser tower-defense RTS.
Input images: Image 1 is the exact environment palette, lighting and camera-angle reference; Image 2 is material/detail reference only. Create four brand-new original tower designs, not copies.
Primary request: a perfectly aligned 2 by 2 atlas containing exactly four distinct Mediterranean near-future defensive towers, all rendered from the same high 3/4 isometric orthographic camera and at the same gameplay scale.
Layout, exact: top-left VIGÍA, top-right BASTIÓN, bottom-left ALBORÁN, bottom-right NEXO. Do not include labels or separators.
Tower 1, top-left: Vigía rapid-response tower — narrow tall coastal sensor mast on a compact octagonal limestone-and-steel base, one elegant fast autocannon barrel, cyan optic, antenna fins, light silhouette.
Tower 2, top-right: Bastión anti-armour tower — low broad armored bunker with a massive twin-coil siege cannon, layered gunmetal and limestone slabs, restrained amber hazard accents, unmistakably heavy silhouette.
Tower 3, bottom-left: Alborán area-control tower — medium circular emitter with three radial projector petals and a contained turquoise energy halo, ceramic/bronze details, low wide silhouette, no conventional gun barrel.
Tower 4, bottom-right: Nexo support tower — tall faceted relay prism on four compact pylons, cyan energy core, aerial arcs and signal vanes, support silhouette, no conventional weapon.
Style/medium: original painterly pre-rendered 3D game sprites, crisp hand-authored edges, chunky readable forms, premium modern RTS clarity, same pale limestone, charcoal gunmetal, weathered bronze, muted terracotta, cyan and amber language as Image 1.
Lighting: consistent upper-left coastal daylight, readable highlights and contact-free shading on the objects themselves.
Composition: each tower centered within its own equal quadrant, identical base footprint scale, generous clear padding on every side, no overlap between quadrants, all structures completely visible.
Background: perfectly flat solid #ff00ff chroma-key background for background removal. One uniform color only: no shadows, gradients, texture, floor plane, horizon, reflections or lighting variation. Do not use #ff00ff anywhere inside the towers.
Constraints: exactly four towers; no people, vehicles, enemies, flags, insignia, logos, text, numbers, watermark, cast shadows, contact shadows, franchise-specific shapes or copied game assets.
Avoid: black background, transparent checkerboard, inconsistent camera angles, cropped weapons, tiny detail that vanishes at gameplay size, magenta rim light.
```

## Procesado

- Clave detectada: `#fa02f8`.
- Helper: `remove_chroma_key.py --auto-key border --soft-matte --transparent-threshold 12 --opaque-threshold 220 --despill`.
- Cada cuadrante se separó, se conservó el componente alfa principal, se recortó al contenido y se añadió padding transparente.

## Salidas

- Fuente ImageGen: `C:/Users/yeye_/.codex/generated_images/019fbf9a-1b09-73c2-93a4-dbefeea84755/exec-d51b7b9b-01de-4aec-ac05-bb41a9b2bffe.png`
- Fuente cromática: `assets/source/ceutio-defense-atlas-v2-chroma.png`
- Atlas con alfa: `assets/source/ceutio-defense-atlas-v2.png`
- `public/assets/towers/ceutio-vigia-v2.png`
- `public/assets/towers/ceutio-bastion-v2.png`
- `public/assets/towers/ceutio-alboran-v2.png`
- `public/assets/towers/ceutio-nexo-v2.png`
