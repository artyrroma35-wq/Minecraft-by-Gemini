# Архитектура Minecraft by Gemini

Документ описывает устройство рендера, многопоточного мешера, игровой симуляции и фуллстек-сервисов проекта. Строгие инварианты и интерфейсы межмодульного взаимодействия зафиксированы в **[docs/CONTRACTS.md](CONTRACTS.md)**.

---

## 1. Общая схема системы

```mermaid
flowchart TB
  subgraph Browser["Браузер (React 19 + Three.js WebGPU / WebGL2 TSL + Rust WASM)"]
    UI["src/App.tsx + src/hooks/useModalHotkeys.ts + ленивые модалки<br/>(HUD, Кодекс Q, Варочная стойка, MineAI Studio, Decision 2, Google UI)"]
    MineAI["src/services/mineAiEngine.ts + src/game/mineAiCompanion.ts<br/>MineAI v1.0 AGI (3D-напарник A*, GoalPlan, память 64, голос)"]
    Engine["src/engine/MinecraftEngine.ts<br/>Координатор сцены, физики, данжей, алхимии и кадра"]
    Subsystems["src/engine/systems/* (22 подсистемы)<br/>mineAiCompanion · inputBinding · blockInteraction · terrainMaterials · ultraModels · dropSystem<br/>mapSampler · tntSystem · projectileSystem · vehicleSystem · horseSystem<br/>beaconSystem · campfireJukeboxSystem · endDimensionSystem · worldSimulationSystem<br/>explosionLightSystem · chatCommandSystem · geoMarkers · savePersistence · worldStorage<br/>witherBossSystem · chunkStreamingHelpers"]
    DH["src/engine/distantHorizons.ts<br/>Многоуровневые LOD-кольца Ultra-Horizon до 512 чанков (8.2 км)"]
    Post["src/engine/postProcessing.ts<br/>Bloom, солнечная корона, подводная оптика, 8-bit дизеринг"]
    Workers["Пул Web Workers (ChunkWorkerManager) + Rust V2.0 WASM (mc_canary.wasm)<br/>chunkWorker.ts → chunkMesherCore.ts + fluidSimV2.ts + RGB lighting.ts<br/>(ABI 20000 fluid+A* + V1.5 ABI 15000, 0 КБ Three.js в воркере)"]
  end

  subgraph Backend["Сервер (server.ts — Express + ws)"]
    API["REST API (/api/health, /api/rooms, /api/mineai/plan, /api/mineai/embed, /api/decision, /api/cloud/*)"]
    WS["WebSocket (/ws мультиплеер + /ws/mineai-live голос gemini-4-live)<br/>noServer upgrade router, 30s heartbeat & graceful shutdown"]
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
| **Чистая игровая логика** | `src/game/` | Нет | Генерация мира + 5 пресетов, **Подземные склепы** (`dungeons.ts`), **Алхимия** (`brewing.ts`), **Иссушитель** (`witherBoss.ts`), **Кодекс квестов** (`quests.ts`), ядро **1.21.4+** (`content1214.ts`: Pale Garden, Скрипун, Залы испытаний, Булава, Автоверстак), адаптер **Rust V2.0** (`fluidSimV2.ts`), **MineAI v1.0 AGI** (`mineAi.ts`, `mineAiCompanion.ts`), физика, ИИ мобов, RGB-свет, Greedy Mesher, оптика воды, каталоги 16K/8K PBR/GLB/FLAC. Покрыта **TS/Node/WASM тестами** и **216 Rust-тестами** (9 крейтов). |
| **Подсистемы 3D-движка** | `src/engine/systems/` | Three.js / WebGPU TSL | Изолированные подсистемы, включая 3D-напарника **`mineAiCompanionSystem.ts`** (A* Rust V2.0), ввод, PBR+POM, 26 `.glb` ригов с пулом общих материалов, щит Иссушителя, стриминг чанков, чат и **40 слэш-команд** (`chatCommandSystem.ts`), сохранения и IndexedDB. |
| **Рендер, воркеры и Rust WASM** | `src/engine/`, `canary-rust/`, `src/services/mineAiEngine.ts` | Three.js WebGPU / WebGL2 / WASM | Координатор `MinecraftEngine.ts`, шина `mineAiRuntime` (`window.__MINE_AI__`), воркеры, `mc_canary.wasm` (**Rust V2.0 `ABI 20000` + `V1.5 ABI 15000`**, 543 КБ), `distantHorizons.ts`, `postProcessing.ts`, `texPbrLoader.ts`, Звук 2.0 (44 FLAC). |
| **Интерфейс, хуки и PWA** | `src/components/`, `src/hooks/`, `public/` | React 19 | Пиксельный HUD, `DebugOverlay` v5.0.0 (`F3`), 4-вкладочная студия **`MineAiModal` v1.0 AGI** (`/mineai`), `RustCanaryModal` (V2.0/V1.5), `BrewingModal`, `QuestJournalModal`, `GeminiDecisionsModal`, `PauseModal` и двухконтурный PWA (`public/sw.js` v5.0.0). |
| **Сервер, тесты и CI** | `server.ts`, `src/server/mineAiService.ts`, `scripts/*`, `src/db/`, `src/middleware/` | Node.js | Express + WebSocket (`/ws` и голосовой мост `/ws/mineai-live` для `gemini-4-live`), `/api/mineai/plan` (`gemini-helium`), `/api/mineai/embed` (`gemini-embedding-2`), живые E2E тесты, CLI-бенчмарк, quality gate (`scripts/check-project.ts` со сверкой v5.0.0 и 40 слэш-команд), Drizzle ORM + PostgreSQL 16. |
