<div align="center">

# Minecraft by Gemini

**Full-featured 3D Minecraft 1.21.4+ voxel sandbox in the browser built with Three.js WebGPU/WebGL2 TSL, Rust V2.0 WASM, MineAI v1.0 AGI, React 19 & Web Workers**

[🇷🇺 Русский](README.md) · **🇬🇧 English**

[![Version](https://img.shields.io/badge/Version-v5.0.0%20Rust%20V2.0%20%2B%20MineAI%20v1.0-22c55e.svg)](CHANGELOG.md)
[![CI](https://github.com/artyrroma35-wq/Minecraft-by-Gemini/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/artyrroma35-wq/Minecraft-by-Gemini/actions/workflows/ci.yml)
[![CodeQL](https://github.com/artyrroma35-wq/Minecraft-by-Gemini/actions/workflows/codeql.yml/badge.svg?branch=main)](https://github.com/artyrroma35-wq/Minecraft-by-Gemini/actions/workflows/codeql.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-22c55e.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-7-3178c6.svg)](https://www.typescriptlang.org/)
[![Three.js](https://img.shields.io/badge/Three.js-WebGPU%20%2F%20WebGL2-111827.svg)](https://threejs.org/)
[![React](https://img.shields.io/badge/React-19-0ea5e9.svg)](https://react.dev/)
![Rust](https://img.shields.io/badge/Rust%20WASM-V2.0%20%2B%20V1.5-dea584.svg)

**[Play Live Demo](https://minecraft-by-gemini.ai.studio)** · **[Architecture & Diagrams](docs/ARCHITECTURE.md)** · **[Module Contracts](docs/CONTRACTS.md)** · **[Developer Guide](docs/DEVELOPMENT.md)** · **[Changelog](CHANGELOG.md)** · **[Contributing](CONTRIBUTING.md)**

</div>

---

An authentic, serious Minecraft Java Edition clone in the browser featuring **Vibrant Visuals (V2)** on **Three.js WebGPU / WebGL2 TSL** with **linear-calibrated Rayleigh/Mie sky, Beer-Lambert + Fresnel + Snell's Window water optics, 3-channel RGB colored block lighting**, **16K PBR + POM (`16384×16384`, 1024px/tile)** quadrant atlases with safe GPU/canvas fallback, **26 articulated cubic Blender `.glb` models (547,752 triangles)**, **1.21.4+ core mechanics** (Pale Garden, Creaking, Trial Chambers, Mace, Crafter), **MineAI v1.0 AGI** (3D A* companion, `gemini-helium` GoalPlan planner, `gemini-embedding-2` semantic memory, `gemini-4-live` voice bridge, `/mineai` & `/companion`), **Sound Engine 2.0** (44 lossless FLAC tracks, 3D HRTF spatial audio, cave reverb & underwater filtering), true **4-neighbor Smooth Lighting**, **authentic block physics**, **upgraded Mob AI**, **procedural Underground Crypts, Alchemy & Brewing Stand (12 potions), two-phase Wither Boss (300 HP), and Adventure Quest Codex**, three playable dimensions (**Overworld**, **The Nether**, **The End**), **5 World Generation Presets**, up to **512-chunk Ultra-Horizon LOD**, multi-threaded **Web Worker** Greedy Meshing + **Rust V2.0 WASM (`ABI 20000` / `V1.5 ABI 15000`)**, **40 slash commands**, offline PWA, WebSocket multiplayer, PostgreSQL, and Google Maps Geo-Worlds.

> [!NOTE]
> **🚀 Release `v5.0.0` (Stage 1) — Rust V2.0 WASM (`ABI 20000`) · 1.21.4+ Core · MineAI v1.0 AGI (`/companion`)!** Introduces pure-Rust bounded fluid simulation & 3D A* pathfinding (`mc_canary.wasm` **543 KB**), **Pale Garden / Creaking / Trial Chambers / Mace / Crafter** core mechanics, articulated **MineAI v1.0** 3D companion, server-side `gemini-helium` GoalPlan planner, `gemini-embedding-2` semantic memory, and `gemini-4-live` voice bridge (40 slash commands). Stage 2 (`v5.1.0`: Render V3 & Multiplayer 2.0) follows next. See [CHANGELOG.md](CHANGELOG.md).

---

## Screenshots

### Title Screen & Live 3D Panorama (v5.0.0 Rust V2.0 + MineAI v1.0)
![Minecraft by Gemini Title Screen](docs/screenshots/title-screen.png)

### Overworld — Vibrant Visuals, 16K PBR, Water Optics & Blender `.glb` Mobs
![Overworld Vibrant Visuals & Smooth Lighting](docs/screenshots/overworld-vibrant.png)

### Golden Sunset — Rayleigh/Mie Scattering, 3D Clouds & Fresnel Water Reflections
![Vibrant Visuals Sunset & Water Reflections](docs/screenshots/overworld-sunset.png)

### Interactive World Map, Click-to-Pin & Live Waypoint Navigation
![Interactive World Map](docs/screenshots/world-map.png)

---

## Key Features

### Vibrant Visuals Rendering (V2), RGB Colored Lighting & Sound Engine 2.0
- **WebGPU / WebGL2 TSL Vibrant Visuals (`terrainMaterials.ts`, `sky.ts`, `graphicsMath.ts`)**: Linear-RGB calibrated Rayleigh + Henyey-Greenstein Mie sky dome with 8-bit anti-banding dithering (day, golden sunset, starry midnight, storm rain, snowfall, arid Dry Rain, and Soul Sand Valley cyan fog), directional-lit 3D blocky clouds, square Sun + corona, cratered pixel Moon; **16K PBR + POM (`16384×16384` quadrants, 1024px/tile)** with safe GPU/canvas negotiation (`16K → 8K → 4K → 2K → 1K`), Snow SSS, Beer-Lambert depth absorption, exact Schlick Fresnel (`F0 = 0.02`), underwater **Snell's Window (`48.6°`)**, sun-projected underwater caustics, and dual Sun/Moon water glints.
- **3-Channel RGB Colored Block Lighting + 4-Neighbor Smooth Lighting (`lighting.ts`, `chunkMesherCore.ts`, `Web Workers`)**: Zero-GC 3D RGB BFS propagation (amber torches/lava, oceanic cyan sea lanterns/beacons/sculk, violet portals/amethyst, crimson redstone) with smooth 4-corner RGB interpolation and anisotropy-free diagonal flipping (`shouldFlipQuadDiagonal`), running in a zero-Three.js worker pool (**~90 KB** worker bundle, **~22 KB** gzip) with zero-copy `Transferable ArrayBuffers`.
- **26 Articulated Blender `.glb` Voxel Models (547,752 Triangles, `ultraModels.ts`, `mobs.ts`)**: Ultra-detailed cubic Minecraft-authentic `.glb` rigs for all 21 mobs and 5 props with independent skeletal limb and head animation and a deduplicated PBR material pool (**338 → ~13 shared materials**).
- **MineAI v1.0 AGI (`mineAi.ts`, `mineAiCompanion.ts`, `mineAiEngine.ts`, `mineAiCompanionSystem.ts`, `mineAiService.ts`, `MineAiModal.tsx`)**: Articulated 3D companion powered by Rust V2.0 A* (`/companion`), server-side `gemini-helium` function-calling planner (`POST /api/mineai/plan`), semantic episodic memory (`gemini-embedding-2` + local lexical fallback), bidirectional `gemini-4-live` voice bridge (`WS /ws/mineai-live`, 16→24 kHz PCM), ~1 Hz perception bus, impulse sandbox, and Gemini Decision 2 bridge.
- **Sound Engine 2.0 v1 Beta (24-bit / 192 kHz · 7.1 Surround + 32f 655 kHz Rust DSP)**: 44 lossless `.flac` tracks, 192 kHz true-stereo convolution reverb IRs, 7.1 Discrete / 7.1 HRTF + 58 Hz LFE sub-bass, wall occlusion raytracing, and underwater low-pass filtering.
- **Distant Horizons Ultra-Horizon (Up to 512 Chunks / 8.2 km)**: `2..32` 100% pure full-detail voxel chunks + concentric multi-ring LOD (`distantHorizons.ts`) projecting terrain out to **512 chunks (~824,629 chunks)** in `<= 12` GPU draw calls with sky-matched Mie atmospheric haze and an `AdaptivePerformanceController`.
- **Strict Bundle Discipline & Dual-Cache PWA**: Vite 8 / Rolldown code splitting keeps `vendor-firebase`, `vendor-maps`, multiplayer, and all modals strictly lazy-loaded on demand, while `public/sw.js` (`v5.0.0`) splits the app shell cache from a persistent media cache (`stale-while-revalidate`) so version bumps never wipe ~49 MB of audio/models/textures.

### Gameplay, Physics, Mob AI & Full-Stack
- **Authentic Minecraft Block Physics (`physics.ts`)**: Low-friction Ice gliding, Soul Sand slowdown, Cobweb snare & MLG fall negation, Hay Bale (`-80%`) and Bed (`-50%` + bounce) fall cushioning, sprint-jump forward impulse, pitch-directed underwater sprint-swimming, and smooth exact slab/stair step-up.
- **Living Mob AI (`mobAi.ts`, `mobs.ts`)**: Cliff-drop and lava hazard avoidance, passive mob hurt panic-fleeing, herd/pack soft separation, directional ranged strafing reversals, and vertical eye-contact head tracking.
- **Camera & Viewmodel Polish (`gameplayPolish.ts`)**: Exponential crouch & slab step-up eye glide, directional Minecraft Java damage tilt, weighted viewmodel turn inertia sway, and critically damped landing springs.
- **3 Dimensions & 5 World Presets**: Overworld, The Nether, and The End (Ender Dragon boss fight); **Default**, **Amplified**, **Superflat**, **Skyblock**, and **Neo Archipelago**.
- **Deep Survival Mechanics**: Crafting, smelting, anvil, enchanting, smithing (Netherite), beacon pyramids, redstone & sculk sensors, rails, minecarts, boats, rideable horses, campfires, jukebox discs, farming, fishing, villager trading, pillager raids, 4-tier `/difficulty`, and `/gamerule`.
- **Builder Toolkit & WorldEdit-Lite (`MMB / X`, `/build`, `/fill`, `/sphere`, `/pyramid`, `/kit`, `/undo`, `Ctrl+Z`)**: Smart Pick Block, **10 oriented 3D blueprints**, 20-step undo history, Command Palette (`K` / `Ctrl+K`, 40 actions), Photo Mode (`F4`), Mastery Journal (`J`), World Map (`M`) with live compass waypoint tracking, and WAILA block inspector.
- **Multiplayer & Cloud Persistence**: Express + WebSocket (`/ws`) rooms with 30s ping/pong heartbeat & graceful shutdown, PostgreSQL + Drizzle ORM cloud saves, Google Workspace integrations, strict default-deny `firestore.rules`, rate limiting, and hardened security headers.

---

## Controls

| Action | Keys |
| --- | --- |
| Move | `W` `A` `S` `D` |
| Sprint / Fast Swim | `2×W` or `Ctrl` |
| Jump / Swim Up / Fly (Creative) | `Space` (`2×Space` toggles flight) |
| Sneak / Descend | `Shift` |
| Mine Block / Attack | `Left Click` |
| Place Block / Interact / Mount | `Right Click` |
| Pick Block from Crosshair (Survival & Creative) | `Middle Click` or `X` |
| Undo Last `/build` Structure | `Ctrl+Z` (`Cmd+Z`) |
| Hotbar Slot | `1`–`9` or Mouse Wheel |
| Swap Offhand | `F` |
| Adventure Quest Codex & Contracts | `Q` |
| Drop Active Item | `Shift+Q` |
| Inventory & Crafting | `E` |
| World Map, Click-to-Pin & Compass Waypoint Tracking | `M` |
| Advancements Journal (29 Goals) & World Statistics | `L` |
| Controls & Commands Quick Guide | `H` |
| Chat & Commands (`Tab` autocomplete, `↑`/`↓` history) | `T` or `/` |
| Mastery Journal (8 Challenges, 5 Ranks) | `J` |
| Command Palette (40 Actions) | `K` or `Ctrl+K` |
| Photo Mode (Sun, Weather, FOV, LUTs, Shaders) | `F4` |
| Cinematic Mode (Hide HUD) | `F1` |
| Instant PNG Screenshot | `F2` |
| Debug Overlay v5.0.0 (FPS, sparkline, chunks, Rust V2.0 WASM, MineAI v1.0, WebGPU/WebGL2) | `F3` |
| Camera (1st / 3rd Person) | `F5` |
| Zoom | `Z` or `C` |
| Mute Audio | `N` |
| Pause, Difficulty, Game Rules & Graphics Settings | `Esc` |

Full mobile touch controls are also built in.

---

## Slash Commands (`/`)

Press `T` or `/` to open chat with `Tab` autocomplete, live hints, and `↑`/`↓` command history:

| Command | Description |
| --- | --- |
| `/help` | List all available commands |
| `/gamerule <rule> [true\|false]` | Toggle `keepInventory`, `doDaylightCycle`, `doWeatherCycle`, or `doMobSpawning` |
| `/difficulty <peaceful\|easy\|normal\|hard>` | Change world difficulty |
| `/gamemode <survival\|creative>` | Switch game mode |
| `/time <dawn\|day\|sunset\|night>` · `/day` · `/night` | Set time of day |
| `/weather <clear\|rain\|snow>` | Set world weather |
| `/tp <x> <y> <z>` · `/spawn` | Teleport to coordinates or return to spawn |
| `/give <item> [count]` | Give a block or item |
| `/summon <mob>` · `/raid` | Spawn a mob or start a pillager raid |
| `/dim <overworld\|nether\|end>` | Switch dimension |
| `/waypoint <name>` · `/locate` | Save a waypoint or locate nearest structures |
| `/decision` · `/director` · `/tactics` · `/architect` · `/critic` | Open Gemini Decision 2 hub, live AI World Director, Combat Tactics, 3D Architect, or Scene Critic |
| `/build <house\|tower\|bridge\|portal\|farm\|castle\|lighthouse\|mansion\|pagoda\|observatory>` | Instantly construct one of 10 oriented 3D blueprints in front of the player |
| `/fill <block\|air> [radius]` | Lay a flat platform under your feet or clear a walking corridor (`air`) |
| `/sphere <block> [radius] [hollow]` | Sculpt a solid or hollow voxel sphere/dome (e.g. `/sphere glass 5 hollow`) |
| `/pyramid <block> [radius] [hollow]` | Build a solid or hollow stepped voxel pyramid (e.g. `/pyramid sandstone 7`) |
| `/shader <off\|standard\|vibrant\|neo>` | Switch shader tier (`off`, `standard`, `vibrant`, `neo`) |
| `/grade <neo\|golden\|nordic\|retro>` | Switch live color grading LUT |
| `/undo` | Revert the last `/build`, `/fill`, `/sphere`, or `/pyramid` batch (also `Ctrl+Z`, 20 steps) |
| `/kit <miner\|builder\|knight\|redstone>` | Equip a curated item kit (Miner, Builder, Knight, or Redstone Engineer) |
| `/worldinfo` | Print a live world summary (seed, world preset, dimension, difficulty, undo depth) |
| `/effect <speed\|regen\|fireres\|nightvision\|jump\|clear> [sec]` | Apply or clear status effects (Night Vision, Jump Boost, Speed, etc.) |
| `/xp <levels>` | Grant experience levels to the player |
| `/dungeon [tp]` | Locate the nearest Underground Crypt or teleport to its entrance |
| `/wither` | Summon the two-phase Wither Boss (300 HP) ahead of the player |
| `/brew` | Open the Brewing Stand Alchemy modal and 12-recipe guide |
| `/mineai` | Open the **MineAI v1.0 AGI** studio (3D companion, planner, voice, memory) |
| `/companion [spawn\|follow\|guard\|build\|gather\|explore\|idle\|hide]` | Control the MineAI v1.0 3D companion (Rust V2.0 A*) |
| `/heal` · `/seed` · `/clear` | Restore health/hunger, show world seed, or clear chat |

---

## Quick Start & Self-Hosting

### Local Development (Node.js >= 22.6)
```bash
npm install
npm run dev
```
Open `http://localhost:3000`. No external API keys or database are required for local single-player gameplay.

### Full Stack via Docker Compose (App + PostgreSQL 16)
```bash
docker compose up --build
```

### Verification & Benchmarks
```bash
npm run check:all   # Full quality gate: TypeScript strict, 266 TS/WASM tests (+216 Rust = 482 total), Firestore rules, benchmark, build, bundle budgets, PWA/SEO & v5.0.0/command parity
npm run check       # CI gate: TypeScript, Firestore rules, all unit & HTTP/WS tests, production build
npm test            # Run all 266 unit & live HTTP/WebSocket integration tests (node:test via tsx)
npm run bench       # Run deterministic Voxel World, Greedy Mesher & Minimap throughput benchmarks
npm run typecheck   # TypeScript type checking (tsc --noEmit)
npm run lint:rules  # Firestore security rules audit (ESLint)
npm run build       # Production Vite 8 / Rolldown bundle build
```

---

## Documentation, Security & License

- **Architecture & Mermaid Diagrams:** [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- **Module Contracts & Boundaries:** [docs/CONTRACTS.md](docs/CONTRACTS.md)
- **Developer Guide:** [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)
- **Changelog:** [CHANGELOG.md](CHANGELOG.md)
- **Contributing:** [CONTRIBUTING.md](CONTRIBUTING.md)
- **Code of Conduct:** [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)
- **Security Policy:** [SECURITY.md](SECURITY.md)
- **License:** [MIT](LICENSE)
