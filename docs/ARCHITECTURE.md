# Архитектура Minecraft by Neon

Документ описывает устройство рендера, многопоточного мешера, игровой симуляции и фуллстек-сервисов проекта. Строгие инварианты и интерфейсы межмодульного взаимодействия зафиксированы в **[docs/CONTRACTS.md](CONTRACTS.md)**.

---

## 1. Общая схема системы

```mermaid
flowchart TB
  subgraph Browser["Браузер (React 19 + Three.js WebGPU / WebGL2 TSL + Rust WASM)"]
    UI["src/App.tsx + src/hooks/useModalHotkeys.ts + ленивые модалки<br/>(HUD, Кодекс Q, Варочная стойка, MineAI Studio, Decision 2, Google UI)"]
    MineAI["src/services/mineAiEngine.ts + src/game/mineAi.ts<br/>MineAI v0.1 (телеметрия ~1 Гц, память 32, скорер 8 ситуаций)"]
    Engine["src/engine/MinecraftEngine.ts<br/>Координатор сцены, физики, данжей, алхимии и кадра"]
    Subsystems["src/engine/systems/* (21 подсистема)<br/>inputBinding · blockInteraction · terrainMaterials · ultraModels · dropSystem<br/>mapSampler · tntSystem · projectileSystem · vehicleSystem · horseSystem<br/>beaconSystem · campfireJukeboxSystem · endDimensionSystem · worldSimulationSystem<br/>explosionLightSystem · chatCommandSystem · geoMarkers · savePersistence · worldStorage<br/>witherBossSystem · chunkStreamingHelpers"]
    DH["src/engine/distantHorizons.ts<br/>Многоуровневые LOD-кольца Ultra-Horizon до 512 чанков (8.2 км)"]
    Post["src/engine/postProcessing.ts<br/>Bloom, солнечная корона, подводная оптика, 8-bit дизеринг"]
    Workers["Пул Web Workers (ChunkWorkerManager) + Rust WASM (mc_canary.wasm)<br/>chunkWorker.ts → chunkMesherCore.ts + mesher/* + RGB lighting.ts<br/>(0 КБ Three.js внутри воркера, приоритет по дистанции и фрустуму)"]
  end

  subgraph Backend["Сервер (server.ts — Express + ws)"]
    API["REST API (/api/health, /api/rooms, /api/decision, /api/cloud/*)"]
    WS["WebSocket Мультиплеер (/ws)<br/>позы, блоки, чат, 30s heartbeat & graceful shutdown"]
    Sec["Security Middleware<br/>Rate Limits · Headers · Compression · Firebase Auth"]
  end

  subgraph Cloud["Облачные сервисы (опционально)"]
    PG["PostgreSQL 16 + Drizzle ORM<br/>Облачные миры, метки и статистика"]
    FB["Firebase Auth + Firestore<br/>(ленивая загрузка по запросу)"]
    GM["Google Maps / Drive / Sheets / Workspace"]
  end

  UI <--> Engine
  UI <--> MineAI
  Engine --> Subsystems
  Engine --> DH
  Engine --> Post
  Engine <-->|"Transferable ArrayBuffers (zero-copy)"| Workers
  Engine <-->|"WebSocket JSON + Ping/Pong"| WS
  UI <-->|"Lazy import()"| FB
  UI <-->|"OAuth / Maps SDK (lazy)"| GM
  UI --> Sec --> API --> PG
```

---

## 2. Пайплайн многопоточного мешинга чанков (Web Workers + Rust WASM)

Чтобы избежать микрофризов при быстром полёте и прогрузке до 512 чанков Ultra-Horizon, тяжёлый расчёт освещения и жадного объединения граней вынесен в пул воркеров и Rust WASM (`mc_canary.wasm` ABI `10500`) без импорта `three`:

```mermaid
sequenceDiagram
  participant Main as Главный поток (MinecraftEngine)
  participant Mgr as ChunkWorkerManager
  participant Worker as Web Worker (chunkWorker.ts)

  Main->>Mgr: enqueue(cx, cz, ChunkMeshSnapshot) + prioritizeNear(pcx, pcz)
  Note over Main,Mgr: Редактирование блоков игроком строится синхронно (0 кадров задержки),<br/>потоковый ландшафт сортируется по дистанции и фрустуму (chunkStreamingHelpers.ts)
  Mgr->>Worker: postMessage(snapshot, [Transferable ArrayBuffers])
  Worker->>Worker: computeChunkBlockLightFromNeighbors (3D BFS / Rust WASM)
  Worker->>Worker: buildChunkMeshBuffersFromSnapshot (Greedy Meshing + aTileRect)
  Worker-->>Mgr: postMessage(SerializableChunkMeshes, [positions, normals, uvs, indices])
  Mgr->>Main: Проверка generation-токена (защита от устаревших миров/измерений)
  Main->>Main: hydrateChunkMeshes (~0.05 мс) → attach to THREE.Scene
```

Ключевые гарантии:
- **Zero-Copy передача**: `Float32Array` и `Uint32Array` передаются через `Transferable` без копирования памяти.
- **Zero Three.js в воркере**: размер `chunkWorker.js` защищён жёстким бюджетом `<= 180 КБ` в CI (включает офф-тред генерацию мира, 512-чанковый LOD и обвязку Rust WASM).
- **Приоритезация и восстановление**: при пересечении границ чанков очередь пересортировывается от ближайших к игроку (`prioritizeNear` + `chunkStreamingHelpers.ts`), а при ошибке воркера `activeKey` слота гарантированно освобождается без утечки ключей.
- **Generation Fencing**: при смене измерения (`overworld` / `nether` / `end`) или сида мира инкрементируется счётчик поколения, отбрасывающий устаревшие ответы воркеров.
- **Адаптивный бюджет кадра (WebGPU + SwiftShader)**: `AdaptivePerformanceController` и `resolveStreamingBudget()` динамически балансируют число обрабатываемых чанков, разрешение PBR-атласа (`16384 → 8192 → 4096 → 2048 → 1024 → 512 SW`) и шейдеры.

---

## 3. Разделение слоёв кода

| Слой | Каталог | Зависимость от Three.js / DOM | Назначение |
| --- | --- | --- | --- |
| **Чистая игровая логика** | `src/game/` | Нет | Генерация мира + 5 пресетов (`world.ts`, `worldPresets.ts`, `worldStructures.ts`, `worldGeoStructures.ts`), процедурные **Подземные склепы** (`dungeons.ts`), **Алхимия и Варочная стойка** (`brewing.ts`), двухфазный **Иссушитель** (`witherBoss.ts`), **Кодекс квестов и контрактов** (`quests.ts`), ядро проактивного ИИ **MineAI v0.1** (`mineAi.ts`), биомы, физика блоков (`physics.ts`), ИИ-руление мобов (`mobAi.ts`), плавность камеры (`gameplayPolish.ts`), 3-канальный цветной RGB-свет (`lighting.ts`), padded halo Greedy Mesher (`chunkMesherCore.ts` + `mesher/*`), оптика воды (`graphicsMath.ts`), каталоги 16K квадрантов / 8K PBR / 547.8K GLB / FLAC (`ultraAssets.ts`), крафт, редстоун, рельсы, 4 уровня сложности, `/gamerule`, 3D-звук (`spatialAudio.ts`), протокол мультиплеера. Покрыта **258 модульными и интеграционными тестами (`node:test`)**. |
| **Подсистемы 3D-движка** | `src/engine/systems/` | Three.js / WebGPU TSL | 21 изолированная подсистема: ввод (`inputBindingSystem.ts`), ПКМ-взаимодействие и зелья (`blockInteractionSystem.ts`), Vibrant Visuals 16K/8K PBR+POM + KTX2/Basis (`terrainMaterials.ts`), 26 Blender `.glb` ригов — 547 752 треугольника (`ultraModels.ts`), щит и ритуал Иссушителя (`witherBossSystem.ts`), адаптивный стриминг чанков (`chunkStreamingHelpers.ts`), чат и **39 слэш-команд** (`chatCommandSystem.ts`), дропы, TNT, взрывы и динамический RGB-свет, снаряды, транспорт, лошади, костры/проигрыватель, битва в Краю, симуляция мира, маяки, гео-маркеры, миникарта, сохранения (`savePersistence.ts` с поддержкой варочных стоек, склепов и квестов) и менеджер миров IndexedDB. |
| **Рендер, воркеры и Rust WASM** | `src/engine/`, `canary-rust/`, `src/services/mineAiEngine.ts` | Three.js WebGPU / WebGL2 / WASM | Координатор `MinecraftEngine.ts`, шина `mineAiRuntime` (`window.__MINE_AI__`), пул воркеров (`ChunkWorkerManager.ts`, `chunkWorker.ts` ~165 КБ), `mc_canary.wasm` (ABI `10500`), `distantHorizons.ts` (до 512 чанков), `postProcessing.ts`, `textures.ts` (композитор 16K квадрантов + `probeMaxCanvasSize`), `sky.ts`, `atmosphereParticles.ts`, `mobs.ts`, Звуковой движок 2.0 (`audio.ts` — 44 FLAC + 24-bit/192 кГц 7.1 HRTF). |
| **Интерфейс, хуки и PWA** | `src/components/`, `src/hooks/`, `public/` | React 19 | Классический Minecraft HUD + WAILA, трекер меток, сворачиваемый трекер квестов, необязательный баннер импульсов MineAI и фазовая полоса Иссушителя, `DebugOverlay` v4.1.0 (`F3`), `MineAiModal` (`/mineai`), `BrewingModal` (`/brew`), `QuestJournalModal` (`Q`), `useModalHotkeys.ts`, `GeminiDecisionsModal` (`G`), `RustCanaryModal`, `CommandPaletteModal` (`K`), `PhotoModeOverlay` (`F4`), `PauseModal` и все модалки через `React.lazy()`, плюс офлайн PWA (`public/sw.js` v4.1.0). |
| **Сервер, тесты и CI** | `server.ts`, `server.test.ts`, `scripts/*`, `src/db/`, `src/middleware/` | Node.js | Фабрика `createMinecraftServer()`, живые E2E HTTP+WS тесты, сборщики ассетов (`build-16k-pbr-atlas.mjs`, `build-minecraft-glb-models.mjs`), CLI-бенчмарк (`scripts/bench.ts`), единый 6-этапный quality gate (`scripts/check-project.ts` со сверкой v4.1.0 и 39 слэш-команд), GitHub Actions (CI, CodeQL v4, Release v3 на `npm ci`), Drizzle ORM + PostgreSQL 16. |
