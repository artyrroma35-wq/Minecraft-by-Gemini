import * as THREE from 'three/webgpu';
import { BlockId, isBlockSolid } from '../../game/blocks';
import { canBreedMobWithItem } from '../../game/farming';
import {
  WITHER_MAX_HP,
  WITHER_REGEN_PER_SEC,
  computeWitherIncomingDamage,
  evaluateWitherPhase,
  getWitherVolleySpec,
  type WitherDamageSource,
} from '../../game/witherBoss';
import { createWitherArmorShieldMesh } from '../systems/witherBossSystem';
import { canHostileSpawnAtLight, sampleWorldBlockLight } from '../../game/lighting';
import { createMobAnimState, MobAnimState, stepMobAnimation } from '../../game/mobAnimation';
import {
  accumulateMobSeparation,
  computeEyeContactPitch,
  computePanicFleeYaw,
  computeRangedStrafeVelocityInto,
  isStepSafeForMob,
  type MobVec2,
} from '../../game/mobAi';
import { VoxelWorld } from '../../game/world';
import { findEndermanTeleportTarget, isPlayerLookingAtEnderman } from '../../game/endDimension';
import { createPixelSkinNormalTexture, createPixelSkinTexture, PixelSkinStyle } from '../textures';
import { MOB_GLB_MODEL_MAP, type MinecraftGlbModelId } from '../../game/ultraAssets';
import type { ArticulatedMobGlbRig } from '../systems/ultraModels';
import {
  isRustLiveWorldReady,
  RUST_MOB_FLAG_CAN_AGGRO,
  RUST_MOB_FLAG_CHICKEN,
  RUST_MOB_FLAG_DOLPHIN,
  RUST_MOB_FLAG_GUARDIAN,
  RUST_MOB_FLAG_HOVERING,
  RUST_MOB_FLAG_SPIDER,
  RUST_MOB_FLAG_WITHER,
  type RustLiveMobInput,
  stepMobsBatchInRust,
} from '../../services/rustLiveLogic';

import type { MobKind } from '../mobs';

export let sharedShadowGeo: THREE.CircleGeometry | null = null;
export let sharedShadowMat: THREE.MeshBasicMaterial | null = null;

// --- Shared Mob Resource Caches (zero duplicate GPU buffers, canvases, or shader programs across mobs!) ---
export const BOX_GEO_CACHE = new Map<string, THREE.BoxGeometry>();
export const SKIN_TEX_CACHE = new Map<string, THREE.CanvasTexture>();
export const PART_MAT_CACHE = new Map<string, THREE.MeshStandardMaterial>();
export const EMISSIVE_MAT_CACHE = new Map<string, THREE.MeshStandardMaterial>();

// Shared tint overlay materials (material-swap avoids mutating shared materials or cloning per mob!)
export let sharedHitFlashMat: THREE.MeshStandardMaterial | null = null;
export let sharedBurnFlashMat: THREE.MeshStandardMaterial | null = null;
export let sharedTelegraphMat: THREE.MeshStandardMaterial | null = null;

export const TINT_NONE = 0;
export const TINT_HIT = 1;
export const TINT_BURN = 2;
export const TINT_TELEGRAPH = 3;

export const OVERWORLD_HOSTILE_POOL: readonly MobKind[] = ['zombie', 'skeleton', 'creeper', 'spider', 'enderman'];

export function getSharedBoxGeo(w: number, h: number, d: number): THREE.BoxGeometry {
  const key = `${Math.round(w * 1000)}_${Math.round(h * 1000)}_${Math.round(d * 1000)}`;
  let geo = BOX_GEO_CACHE.get(key);
  if (!geo) {
    geo = new THREE.BoxGeometry(w, h, d);
    BOX_GEO_CACHE.set(key, geo);
  }
  return geo;
}

export function getSharedEmissiveMat(
  color: number,
  emissive: number,
  emissiveIntensity: number,
  roughness = 0.2,
): THREE.MeshStandardMaterial {
  const key = `${color}_${emissive}_${Math.round(emissiveIntensity * 100)}_${Math.round(roughness * 100)}`;
  let mat = EMISSIVE_MAT_CACHE.get(key);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity, roughness });
    EMISSIVE_MAT_CACHE.set(key, mat);
  }
  return mat;
}

export function getTintOverlayMat(state: number): THREE.MeshStandardMaterial {
  if (state === TINT_HIT) {
    if (!sharedHitFlashMat) {
      sharedHitFlashMat = new THREE.MeshStandardMaterial({
        color: 0xff6b6b,
        emissive: 0xff3333,
        emissiveIntensity: 0.7,
        roughness: 0.75,
      });
    }
    return sharedHitFlashMat;
  }
  if (state === TINT_BURN) {
    if (!sharedBurnFlashMat) {
      sharedBurnFlashMat = new THREE.MeshStandardMaterial({
        color: 0xff9b42,
        emissive: 0xff6b14,
        emissiveIntensity: 0.75,
        roughness: 0.7,
      });
    }
    return sharedBurnFlashMat;
  }
  if (!sharedTelegraphMat) {
    sharedTelegraphMat = new THREE.MeshStandardMaterial({
      color: 0xf4f4f4,
      emissive: 0xffffff,
      emissiveIntensity: 0.55,
      roughness: 0.65,
    });
  }
  return sharedTelegraphMat;
}

export function getContactShadowResources(): { geo: THREE.CircleGeometry; mat: THREE.MeshBasicMaterial } {
  if (!sharedShadowGeo || !sharedShadowMat) {
    sharedShadowGeo = new THREE.CircleGeometry(0.55, 16);
    sharedShadowGeo.rotateX(-Math.PI / 2);

    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    grad.addColorStop(0, 'rgba(0,0,0,0.46)');
    grad.addColorStop(0.65, 'rgba(0,0,0,0.22)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);

    const tex = new THREE.CanvasTexture(canvas);
    sharedShadowMat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
    });
  }
  return { geo: sharedShadowGeo, mat: sharedShadowMat };
}

export function createPart(
  w: number,
  h: number,
  d: number,
  color: number,
  roughness = 0.85,
  skinStyle?: PixelSkinStyle,
  seed = 1,
): THREE.Mesh {
  const matKey = `${color}_${Math.round(roughness * 100)}_${skinStyle ?? 'flat'}_${skinStyle ? seed : 0}`;
  let mat = PART_MAT_CACHE.get(matKey);
  if (!mat) {
    if (skinStyle) {
      const texKey = `${color}_${skinStyle}_${seed}`;
      let tex = SKIN_TEX_CACHE.get(texKey);
      if (!tex) {
        tex = createPixelSkinTexture(color, skinStyle, seed);
        SKIN_TEX_CACHE.set(texKey, tex);
      }
      const normalTex = createPixelSkinNormalTexture(skinStyle, seed);
      mat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: tex,
        normalMap: normalTex,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughness,
        metalness: 0.04,
      });
    } else {
      mat = new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.05 });
    }
    PART_MAT_CACHE.set(matKey, mat);
  }
  return new THREE.Mesh(getSharedBoxGeo(w, h, d), mat);
}

/**
 * Builds composite blocky Minecraft mobs pivoted at bottom-center (y = 0)
 * so they sit flush on voxel ground with articulated limbs and clear silhouettes.
 */
