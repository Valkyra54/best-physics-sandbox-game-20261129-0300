# TUMBLEWORKS — build it, then wreck it

[![competition](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/Valkyra54/best-physics-sandbox-game-20261129-0300/competition.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/Valkyra54/best-physics-sandbox-game-20261129-0300/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/Valkyra54/best-physics-sandbox-game-20261129-0300/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300)

A rigid-body build-and-wreck playground for the make.fun competition
**best-physics-sandbox-game-20261129-0300** ($100 USDC, 50 places).

Build towers, bridges and vehicles from planks, beams, wheels, ropes and
TNT, then smash them with a wrecking ball, an earthquake or a chain
detonation. Free Build plus six scored challenges: Bridge the Gap, Protect
the Egg, Knockdown, Tower Height, Catapult and Domino Run.

## How to play

- **Build:** pick a part, click to place it. `R` rotates the ghost.
- **Pin:** click two overlapping parts to weld them. Pins snap when pulled
  too hard — that is how bridges fail honestly.
- **Ball:** drag the wrecking ball back, let go.
- **Detonate:** lights every TNT crate (chains included). **Quake:** shakes
  the whole arena.
- **Challenges:** pick a mode, build inside your budget, press Test. Stars
  for finishing, staying under budget, and style.
- Drag empty space to pan, scroll to zoom. `Space` pauses, `Ctrl+Z` undoes.

## Tech

- [matter-js 0.20.0](https://github.com/liabru/matter-js) vendored under
  `game/vendor/` — rigid-body physics at a fixed 120 Hz step.
- All art is procedural (offscreen-canvas wood / steel / concrete / rope
  textures); all sound is a tiny WebAudio synth. No network requests: the
  game loads fully offline.
- `main.ts` (Node 22, standard library only) copies `game/` and
  `screenshots/` to the output directory and writes `dossier.json`.
- Serve locally with `node serve.ts`, then open http://localhost:8080.

## License

MIT — see [LICENSE](LICENSE).
