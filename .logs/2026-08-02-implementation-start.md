# Implementation start — 2026-08-02

## Scope

Materialize the approved PLAN.md and begin M0 through M6 in one implementation pass.

## Decisions

- The remote repository was empty, so the approved plan is the initial source of truth.
- Use Phaser 3.90 with Vite and strict TypeScript.
- Keep deterministic simulation code independent from Phaser.
- Context7 is not available in this session; official Phaser 3.90 documentation is the approved fallback.

## Evidence

- Official Phaser documentation confirms Vite support, TypeScript definitions, isometric tilemaps and FIT scaling.
- Initial project manifests and governance files added.

## Next

Install dependencies, implement the deterministic core, presentation, tests and generated visual assets.

