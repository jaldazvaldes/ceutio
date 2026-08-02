# CEUTIO defense atlas v1

- Date: 2026-08-02
- Tool mode: built-in ImageGen + local chroma-key removal helper
- Use case: `stylized-concept`
- Reference image: `public/assets/ceutio-battlefield-v2.png` (palette, materials, lighting and worldbuilding only)
- Chroma source: `assets/source/ceutio-defense-atlas-v1-chroma.png`
- Final alpha atlas: `public/assets/ceutio-defense-atlas-v1.png`
- Layout: `1254 × 1254`, four `627 × 627` frames ordered Vigía, Bastión, Alborán, Nexo

## Final prompt

```text
Use case: stylized-concept
Asset type: four-frame game defense sprite atlas source for an isometric tower-defense game
Input images: Image 1 is a palette, material, lighting and worldbuilding reference only
Primary request: exactly four original near-future Mediterranean defensive installations presented as isolated isometric game sprites in a clean 2 by 2 arrangement
Subject and fixed order: top-left VIGÍA, a slender fast-response sensor-and-pulse turret; top-right BASTIÓN, a squat heavy kinetic emplacement; bottom-left ALBORÁN, a circular area-control projector with concentric emitter rings; bottom-right NEXO, a diamond-shaped electronic support relay. Do not render these names or any text.
Style/medium: polished hand-painted 2.5D RTS unit sprites, readable silhouette at small scale, shared limestone/graphite/brushed-metal construction with restrained cyan emitters and warm sand accents, original design language
Composition/framing: exact 2 by 2 atlas, one centered full object per equal quadrant, identical isometric three-quarter camera and scale, generous equal padding, no overlap, no dividers, no floor plane
Lighting/mood: consistent soft blue-hour key light, crisp material separation; lighting only on the objects
Background: perfectly flat solid #ff00ff chroma-key background for background removal, one uniform color with no shadows, gradients, texture, reflections or lighting variation
Constraints: exactly four objects; no text, no labels, no numerals, no icons outside the machines, no humans, no flags, no logos, no trademarks, no watermark, no weapons firing, no projectiles, no copied or recognizable franchise assets; no cast shadow, no contact shadow, no reflection; do not use #ff00ff anywhere in the objects; crisp separated edges
```

## Post-processing

```text
remove_chroma_key.py --auto-key border --soft-matte --transparent-threshold 12 --opaque-threshold 220 --despill
```

Detected key `#fa02fa`; `1,076,077` pixels transparent and `16,132` partially transparent.

## Validation

- Alpha channel present with transparent corners and clean antialiased silhouettes.
- Four isolated frames, consistent camera and material family.
- No text, flags, people, logos, watermarks or recognizable franchise assets.
