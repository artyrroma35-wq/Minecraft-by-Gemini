import { evaluateShaderFallback } from '../../game/shaderPack';
import { AdaptivePerformanceController } from '../../game/perfOptimizer';
import { BlockId } from '../../game/blocks';
import { addItemToInventory, consumeSlotItem } from '../../game/crafting';
import { createBrewingStandState, isBrewingBottle, isBrewingFuel, isBrewingIngredient, refuelBrewingStand } from '../../game/brewing';
import { getGraphicsPresetConfig } from '../../game/dimensions';
import { loadRustCanaryWasm, syncRustCanaryStart } from '../../services/rustCanaryWasm';
import { tItemName } from '../../game/i18n';
import type { HudSnapshot, PreloadProgress } from './engineTypes';
export async function preloadInitialResourcesImpl(this: any): Promise<void> {
    if (this.disposed || this.preloadProgress.ready) return;

    // 1. Rust WASM Kernel (ensures even spawn chunks are meshed natively by Rust)
    this.updatePreloadProgress(12, 'Ядро Rust WASM', 'Загрузка и компиляция mc_canary.wasm...');
    await this.yieldPreloadFrame();
    try {
      await loadRustCanaryWasm('/wasm/mc_canary.wasm');
      if (this.disposed) return;
      this.world.syncAllChunksToRust();
      syncRustCanaryStart(this.world.seed, this.mode === 'creative', this.renderDistance);
    } catch {
      // Resilient fallback if WASM fails
    }

    // 2. PBR Texture Atlases (negotiates 16K -> 8K -> 4K -> 2K -> 1K -> 512 safely per GPU cap)
    if (this.ultraAssetPrefs.enable4kTextures) {
      this.updatePreloadProgress(22, '16K PBR текстуры', 'Загрузка Diffuse / Normal / Height / ARM...');
      await this.apply4kTexturesAsync(true, false, (frac: number, detail: string) => {
        this.updatePreloadProgress(22 + frac * 40, '16K PBR текстуры', detail);
      });
      if (this.disposed) return;
    }

    // 3. 26 Blender 3D GLB Models (547.8K triangles, smooth 4-model batches)
    this.ultraModels.reanchor(
      this.player.x,
      this.player.z,
      (x: number, z: number) => this.overworldWorld.findHighestSolidY(x, z),
    );
    this.ultraModels.setEnabled(this.ultraAssetPrefs.enableUltraModels);
    if (this.ultraAssetPrefs.enableUltraModels) {
      this.updatePreloadProgress(64, '3D модели (547.8K треугольников)', 'Загрузка 3D моделей (0 / 26)...');
      await this.ultraModels.preloadAll((loaded: number, total: number) => {
        const frac = total > 0 ? loaded / total : 1;
        this.updatePreloadProgress(
          64 + frac * 26,
          '3D модели (547.8K треугольников)',
          `Загрузка GLB моделей: ${loaded} / ${total}`,
        );
      });
      if (this.disposed) return;
      this.mobs.syncVoxelModels();
    }

    // 4. Starter Pure Rust Voxel Chunks + background FLAC audio pack
    this.updatePreloadProgress(92, 'Сборка чанков на Rust', `Построение стартовых чанков с ${this.texturesPbrTier} PBR...`);
    await this.yieldPreloadFrame();
    this.rebuildInitialChunks();
    if (this.ultraAssetPrefs.enableFlacAudio) {
      this.sound.preloadFlacPack();
    }

    // 5. Warm GPU shader compilation & texture upload behind the loading screen so frame 1 is 100% smooth
    this.updatePreloadProgress(97, 'Компиляция шейдеров GPU', `Загрузка ${this.texturesPbrTier} текстур в видеопамять...`);
    await this.yieldPreloadFrame();
    if (this.disposed) return;
    this.step(0.016);
    if (this.rendererReady && this.renderer.initialized) {
      const warmRes = this.postPipeline.render();
      if (!warmRes.ok) {
        this.triggerAutoShaderFallback('compile_error', false);
        this.postPipeline.render();
      }
    }
    await this.yieldPreloadFrame();
    if (this.disposed) return;

    this.lastFrameTime = performance.now();
    this.updatePreloadProgress(100, 'Готово', 'Все ресурсы загружены', true);
    this.syncDocumentState();
}

export function interactBrewingStandImpl(
  this: any,
  action:
    | { type: 'refuel'; invSlot: number }
    | { type: 'set_ingredient'; invSlot: number }
    | { type: 'take_ingredient' }
    | { type: 'set_bottle'; bottleIdx: 0 | 1 | 2; invSlot: number }
    | { type: 'take_bottle'; bottleIdx: 0 | 1 | 2 }
    | { type: 'quick_load'; ingredientId: BlockId; bottleId: BlockId },
): boolean {
    if (!this.activeBrewingKey) return false;
    let stand = this.brewingStands.get(this.activeBrewingKey);
    if (!stand) {
      stand = createBrewingStandState(this.activeBrewingKey);
      this.brewingStands.set(this.activeBrewingKey, stand);
    }

    if (action.type === 'refuel') {
      const slot = this.inventory[action.invSlot];
      if (!slot || !isBrewingFuel(slot.id)) return false;
      if (!refuelBrewingStand(stand, slot.id)) return false;
      if (this.mode !== 'creative') consumeSlotItem(this.inventory, action.invSlot, 1);
      this.sound.playPickup();
      this.emitHud(true);
      return true;
    }

    if (action.type === 'set_ingredient') {
      const slot = this.inventory[action.invSlot];
      if (!slot || !isBrewingIngredient(slot.id)) return false;
      if (stand.ingredient) {
        addItemToInventory(this.inventory, stand.ingredient.id, stand.ingredient.count);
      }
      stand.ingredient = { id: slot.id, count: 1 };
      if (this.mode !== 'creative') consumeSlotItem(this.inventory, action.invSlot, 1);
      this.sound.playPickup();
      this.emitHud(true);
      return true;
    }

    if (action.type === 'take_ingredient') {
      if (!stand.ingredient) return false;
      addItemToInventory(this.inventory, stand.ingredient.id, stand.ingredient.count);
      stand.ingredient = null;
      stand.progressSec = 0;
      this.sound.playPickup();
      this.emitHud(true);
      return true;
    }

    if (action.type === 'set_bottle') {
      const slot = this.inventory[action.invSlot];
      if (!slot || !isBrewingBottle(slot.id)) return false;
      const prev = stand.bottles[action.bottleIdx];
      if (prev) {
        addItemToInventory(this.inventory, prev.id, prev.count);
      }
      stand.bottles[action.bottleIdx] = { id: slot.id, count: 1 };
      if (this.mode !== 'creative') consumeSlotItem(this.inventory, action.invSlot, 1);
      this.sound.playPickup();
      this.emitHud(true);
      return true;
    }

    if (action.type === 'take_bottle') {
      const prev = stand.bottles[action.bottleIdx];
      if (!prev) return false;
      addItemToInventory(this.inventory, prev.id, prev.count);
      stand.bottles[action.bottleIdx] = null;
      this.sound.playPickup();
      this.updateHeldViewmodel();
      this.emitHud(true);
      return true;
    }

    if (action.type === 'quick_load') {
      const creative = this.mode === 'creative';
      if (stand.fuelCharges <= 0) {
        const fuelIdx = this.inventory.findIndex((s: any) => s && isBrewingFuel(s.id));
        if (fuelIdx >= 0) {
          refuelBrewingStand(stand, this.inventory[fuelIdx]!.id);
          if (!creative) consumeSlotItem(this.inventory, fuelIdx, 1);
        } else if (creative) {
          stand.fuelCharges = stand.maxFuelCharges;
        } else {
          this.showToast('Нужен Огненный порошок или стержень ифрита для топлива!');
          this.emitHud(true);
          return false;
        }
      }
      if (!stand.ingredient) {
        const ingIdx = this.inventory.findIndex((s: any) => s?.id === action.ingredientId);
        if (ingIdx >= 0) {
          stand.ingredient = { id: action.ingredientId, count: 1 };
          if (!creative) consumeSlotItem(this.inventory, ingIdx, 1);
        } else if (creative) {
          stand.ingredient = { id: action.ingredientId, count: 1 };
        } else {
          this.showToast(`Не хватает ингредиента: ${tItemName(action.ingredientId)}`);
          this.emitHud(true);
          return false;
        }
      }
      let loadedBottle = stand.bottles.some((b: any) => b?.id === action.bottleId);
      for (let i = 0; i < 3; i++) {
        if (stand.bottles[i] !== null) continue;
        const bIdx = this.inventory.findIndex((s: any) => s?.id === action.bottleId);
        if (bIdx >= 0) {
          stand.bottles[i] = { id: action.bottleId, count: 1 };
          if (!creative) consumeSlotItem(this.inventory, bIdx, 1);
          loadedBottle = true;
        } else if (creative && i === 0) {
          stand.bottles[i] = { id: action.bottleId, count: 1 };
          loadedBottle = true;
        }
      }
      if (!loadedBottle) {
        this.showToast(`Не хватает колб: ${tItemName(action.bottleId)}`);
        this.emitHud(true);
        return false;
      }
      this.sound.playPickup();
      this.updateHeldViewmodel();
      this.emitHud(true);
      return true;
    }

    return false;
}

export function tickImpl(this: any): void {
    if (this.disposed) return;

    // Save 100% GPU, CPU & battery while tab is hidden (no polling timer; resumed on visibilitychange)
    if (this.tabHidden) {
      this.frameId = 0;
      return;
    }

    // While startup preload screen is active, yield 100% of CPU/GPU bandwidth to loading 8K PBR + 26 GLBs + Rust WASM
    if (!this.preloadProgress.ready) {
      if (this.isSoftwareGl) {
        this.frameId = window.setTimeout(this.tick, 50);
      } else {
        this.frameId = requestAnimationFrame(this.tick);
      }
      return;
    }

    const now = performance.now();
    const frameMs = now - this.lastFrameTime;
    const rawDt = frameMs / 1000;
    this.lastFrameTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    // Truthful sliding-window FPS measurement once renderer is actively drawing frames
    if (this.rendererReady && this.renderer.initialized) {
      const fpsSnap = this.fpsTracker.recordFrame(now);
      this.lastReportedFps = fpsSnap.fps;
      this.lastReportedFrameMs = fpsSnap.frameTimeMs;
    }

    // Feed AdaptivePerformanceController & smoothly scale DPR / particles / bloom under sustained load
    const perfBudgets = this.perfController.recordFrame(frameMs);
    const qualityCfg = getGraphicsPresetConfig(this.graphicsQuality);
    const targetParticleScale = Math.min(perfBudgets.particleScale, qualityCfg.particleDensityCap);
    this.particleSystem.setDensityScale(targetParticleScale);
    this.weatherSystem.setDensityScale(targetParticleScale);
    this.atmosphereParticles.setDensityScale(qualityCfg.disableAtmosphereParticles ? 0 : targetParticleScale);
    if (!this.isSoftwareGl && Math.abs(perfBudgets.dprScale - this.appliedDprScale) >= 0.04) {
      this.appliedDprScale = perfBudgets.dprScale;
      const minDpr = Math.min(0.65, this.basePixelRatio);
      this.renderer.setPixelRatio(Math.max(minDpr, this.basePixelRatio * this.appliedDprScale));
      this.postPipeline.setBloomResolutionScale(perfBudgets.isHealthy ? 0.28 : 0.22);
      this.postPipeline.setSize(
        this.container.clientWidth || window.innerWidth,
        this.container.clientHeight || window.innerHeight,
      );
    }

    this.step(dt);

    // Smart Shadow-Map Cadence controlled via sunLight.shadow.needsUpdate (WebGPU-compatible)
    if (this.renderer.shadowMap.enabled && this.sky.sunLight.castShadow) {
      const movedSq =
        (this.player.x - this.lastShadowX) * (this.player.x - this.lastShadowX) +
        (this.player.y - this.lastShadowY) * (this.player.y - this.lastShadowY) +
        (this.player.z - this.lastShadowZ) * (this.player.z - this.lastShadowZ);
      const elapsed = now - this.lastShadowUpdateMs;
      if (this.shadowDirty || (movedSq > 0.015 && elapsed >= 33) || elapsed >= 220) {
        this.sky.sunLight.shadow.needsUpdate = true;
        this.lastShadowUpdateMs = now;
        this.lastShadowX = this.player.x;
        this.lastShadowY = this.player.y;
        this.lastShadowZ = this.player.z;
        this.shadowDirty = false;
      }
    }

    if (this.rendererReady && this.renderer.initialized) {
      let renderRes = this.postPipeline.render();
      if (this.chunkMeshes.size > 0) {
        if (!renderRes.ok || renderRes.calls === 0) {
          this.consecutiveZeroDrawFrames++;
        } else {
          this.consecutiveZeroDrawFrames = 0;
        }
      }
      const fallbackCheck = evaluateShaderFallback({
        currentMode: this.shaderMode,
        usingBaseMaterials: this.usingBaseTerrainMaterials,
        isSoftwareGl: this.isSoftwareGl,
        renderError: !renderRes.ok,
        consecutiveZeroDrawFrames: this.consecutiveZeroDrawFrames,
        loadedChunkMeshes: this.chunkMeshes.size,
      });
      if (fallbackCheck.shouldFallback && fallbackCheck.reason) {
        this.triggerAutoShaderFallback(fallbackCheck.reason, true);
        renderRes = this.postPipeline.render();
      }

      if (this.appState === 'playing' && renderRes.ok && renderRes.calls > 0 && !this.firstPlayFrameRendered) {
        this.firstPlayFrameRendered = true;
        if (this.pendingFirstFrameToast) {
          const startupMsg = this.pendingFirstFrameToast;
          this.pendingFirstFrameToast = null;
          this.showToast(startupMsg, 3.0);
        }
      }
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
}
