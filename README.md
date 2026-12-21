# Cyclone Foundry

A machine for making weather. An interactive 3D experience where a colossal weather engine stands on a grassy steppe and visibly forges storms: it spins, moistens and electrifies air into a real supercell, then harvests the rain to drive its own flywheel.

[![Live Demo](https://img.shields.io/badge/Live%20Demo-cyclone--foundry.vercel.app-ffbe5c?style=flat-square)](https://cyclone-foundry.vercel.app)
[![CI](https://img.shields.io/github/actions/workflow/status/devtechedge/cyclone-foundry/ci.yml?style=flat-square&label=CI)](https://github.com/devtechedge/cyclone-foundry/actions)
![Stack](https://img.shields.io/badge/Stack-Three.js%20%7C%20Vite%20%7C%20React-3b82f6?style=flat-square)
![License](https://img.shields.io/badge/License-MIT-9fc6a1?style=flat-square)

![Hero wide](docs/screenshots/hero_b_wide.png)

## Live Demo

https://cyclone-foundry.vercel.app

> Fully client-side and offline: all geometry, shaders, textures and audio are generated locally. No backend, no external requests, no analytics.

## What it is

A photoreal, interactive scene built as a single-page web experience. The hero machine, the terrain and the station props are authored in Blender 5.3.1 (procedural Geometry Nodes style bpy scripts, exported as glTF/GLB) and rendered live with Three.js. Weather is simulated in a fixed-timestep grid that advects vapor and heat, forms cloud, drives rain and charge, and can be steered by the visitor.

- Forge a storm: raise Updraft Heat, Moisture Feed and Wind Shear.
- Reach the supercell: high heat + high shear + moisture push the sim into its electric state, with rain curtains, lightning and thunder.
- Harvest: open the Master Valve. Rain fills the moat, the waterwheel turns, and the storm dissipates into the reservoir.
- Strike lightning: click or tap any point on the ground to direct a bolt.
- Cinematic presets: wide, ring walk, hub close, plinth detail, from the field.
- Observation log: stamp moments into the in-scene field journal.
- Fully offline and self-synthesized: no external assets, no network requests at runtime, audio generated with Web Audio (silent until first interaction).

![Storm](docs/screenshots/hero_b_storm.png)
![Harvest](docs/screenshots/hero_b_harvest.png)

## Controls

| Control | Action |
| --- | --- |
| Drag | Orbit the camera |
| Scroll / pinch | Zoom |
| Dials | Updraft Heat, Moisture Feed, Wind Shear |
| Master Valve | Open/close harvest mode |
| Click ground | Strike lightning |
| Camera chips | Cinematic preset shots |
| Stamp | Record an observation |
| ? | Help panel |

## Stack

| Area | Choice |
| --- | --- |
| Web | Vite 7, React 19, TypeScript strict |
| 3D | Three.js 0.187 (WebGL2), custom post chain |
| State | Zustand |
| Assets | Blender 5.3.1 (bpy / scripts), glTF/GLB |
| Quality | Auto tiers (high / medium / low) with manual override |

## Repository layout

```
blender/            Blender 5.3.1 production scripts (build + hero renders)
assets/source/      Editable .blend scene sources
public/assets/glb/  Runtime-ready glTF/GLB assets
src/scene/          AtmosphereCore, Machine, WeatherFX, Environment, AudioSys
src/app/            UI shell
scripts/            Screenshot + QA tooling (headless Chromium/CDP)
docs/screenshots/   Cycles hero stills + runtime captures
```

## Run locally

```bash
bun install
bun run dev
# or: node node_modules/vite/bin/vite.js dev
```

Production build:

```bash
bun run build
node node_modules/vite/bin/vite.js preview
```

## Asset pipeline

All hero geometry is generated procedurally with Blender 5.3.1 and exported with the built-in glTF exporter:

```bash
blender -b --python blender/build_machine.py   # builds + exports GLB assets
blender -b --python blender/render_hero.py     # Cycles hero stills
```

The Blender sources are committed under `assets/source/` so every asset can be regenerated and re-rendered from scripts.

## Quality and verification

- `npm run build` / strict typecheck gate in CI.
- CDP-based QA script (`scripts/qa.mjs`) asserts: page ready, storm lifecycle stages, harvest transition, strike API, zero console errors, zero failed requests.
- Runtime GL-buffer capture (`scripts/dump.mjs`) verifies actual rendered pixels.

## License

MIT. See LICENSE.
