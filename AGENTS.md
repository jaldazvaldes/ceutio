# CEUTIO

Single-player isometric endless-survival tower defense set in an alternate near-future Ceuta.

Tech Stack:

- Vite and strict TypeScript for the browser application
- Phaser 3 for isometric game rendering, scenes, input and asset management
- HTML and CSS for menus, HUD and accessible controls
- Vitest for deterministic game simulation and unit tests
- Playwright for functional and visual browser testing
- Web Audio API for original procedural sound effects
- localStorage for versioned settings and score persistence
- OpenAI ImageGen for development-time visual asset generation
- No backend, database, cache or deployment target in the MVP

Tips:

- Read PLAN.md before starting any feature and keep its milestone status current
- Use build and test commands as soon as a feature or task is complete
- Log work under .logs, recording decisions, tradeoffs, commands, evidence and known issues
- Use Playwright to test functional behavior and visual output; iterate when the result does not fit the intended RTS presentation
- Use ImageGen for raster game assets; save every reusable prompt collection under .prompts
- Use Context7 MCP for current Phaser documentation when available; otherwise use only official Phaser documentation
- Keep simulation logic independent from Phaser, rendering, audio, storage and wall-clock time
- Preserve deterministic seeds and fixed-step behavior so gameplay can be reproduced in tests
- Do not introduce a backend, multiplayer, accounts or runtime generative AI without updating PLAN.md first
- Do not copy StarCraft assets, units, names, UI or layouts; create an original near-future military identity

