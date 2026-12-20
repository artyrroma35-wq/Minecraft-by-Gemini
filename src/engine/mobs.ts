import * as THREE from 'three/webgpu';
import { BlockId, isBlockSolid } from '../game/blocks';
import { canBreedMobWithItem } from '../game/farming';
import {
  WITHER_MAX_HP,
  WITHER_REGEN_PER_SEC,
  computeWitherIncomingDamage,
  evaluateWitherPhase,
  getWitherVolleySpec,
  type WitherDamageSource,
} from '../game/witherBoss';
import { createWitherArmorShieldMesh } from './systems/witherBossSystem';
import { canHostileSpawnAtLight, sampleWorldBlockLight } from '../game/lighting';
import { createMobAnimState, MobAnimState, stepMobAnimation } from '../game/mobAnimation';
import {
  accumulateMobSeparation,
  computeEyeContactPitch,
  computePanicFleeYaw,
  computeRangedStrafeVelocityInto,
  isStepSafeForMob,
  type MobVec2,
} from '../game/mobAi';
import { VoxelWorld } from '../game/world';
import { findEndermanTeleportTarget, isPlayerLookingAtEnderman } from '../game/endDimension';
import { createPixelSkinNormalTexture, createPixelSkinTexture, PixelSkinStyle } from './textures';
import { MOB_GLB_MODEL_MAP, type MinecraftGlbModelId } from '../game/ultraAssets';
import type { ArticulatedMobGlbRig } from './systems/ultraModels';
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
} from '../services/rustLiveLogic';

// Zero-GC scratch vectors for per-frame mob AI steering
export const _mobStrafeVel: MobVec2 = { x: 0, z: 0 };
export const _mobSepVel: MobVec2 = { x: 0, z: 0 };

export interface MobVoxelProvider {
  isEnabled(): boolean;
  buildArticulatedMobGlb(modelId: MinecraftGlbModelId): ArticulatedMobGlbRig | null;
}

export type MobKind =
  | 'pig'
  | 'sheep'
  | 'cow'
  | 'chicken'
  | 'wolf'
  | 'horse'
  | 'villager'
  | 'zombie'
  | 'skeleton'
  | 'creeper'
  | 'spider'
  | 'blaze'
  | 'wither_boss'
  | 'enderman'
  | 'warden'
  | 'dolphin'
  | 'guardian'
  | 'piglin'
  | 'pillager'
  | 'evoker'
  | 'ravager';

export interface MobEntity {
  id: number;
  kind: MobKind;
  hostile: boolean;
  tamed: boolean;
  isBaby: boolean;
  breedCooldown: number;
  burning: boolean;
  burnDamageAccum: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  hp: number;
  maxHp: number;
  walkPhase: number;
  anim: MobAnimState;
  wanderTimer: number;
  wanderYaw: number;
  moving: boolean;
  panicTimer: number;
  panicTurnTimer: number;
  panicYaw: number;
  strafeSign: number;
  strafeFlipTimer: number;
  hitFlashTimer: number;
  attackCooldown: number;
  telegraphTimer: number;
  dyingTimer: number;
  dead: boolean;
  mesh: THREE.Group;
  bodyRoot: THREE.Group;
  headPivot: THREE.Group;
  torsoMesh: THREE.Mesh;
  collarMesh?: THREE.Mesh;
  saddleMesh?: THREE.Group;
  riderControlled?: boolean;
  angry?: boolean;
  teleportCooldown?: number;
  legs: THREE.Object3D[];
  arms: THREE.Object3D[];
  bodyMeshes: THREE.Mesh[];
  baseMaterials: THREE.Material[];
  tintState: number;
  shadowDisc: THREE.Mesh;
  glbRig?: ArticulatedMobGlbRig | null;
  armorShieldMesh?: THREE.Mesh;
  witherPhase?: 1 | 2;
}

export interface MobArrowShot {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  isFireball?: boolean;
  isWitherSkull?: boolean;
}

export interface ActiveBossHud {
  name: string;
  hp: number;
  maxHp: number;
  phase?: 1 | 2;
  armored?: boolean;
}

export interface MobUpdateResult {
  playerDamage: number;
  explosionAt?: { x: number; y: number; z: number };
  creeperHiss?: boolean;
  endermanScreamed?: boolean;
  endermanTeleports: Array<{ fromX: number; fromY: number; fromZ: number; toX: number; toY: number; toZ: number }>;
  firedArrows: MobArrowShot[];
  slainByEnvironment: Array<{ kind: MobKind; x: number; y: number; z: number }>;
  activeBoss: ActiveBossHud | null;
  wardenSonicBoom?: { x: number; y: number; z: number; damage: number };
  nearWarden: boolean;
  nearDolphin: boolean;
  guardianLaser?: boolean;
}

let nextMobId = 1;
import {
  BOX_GEO_CACHE,
  EMISSIVE_MAT_CACHE,
  OVERWORLD_HOSTILE_POOL,
  PART_MAT_CACHE,
  SKIN_TEX_CACHE,
  TINT_BURN,
  TINT_HIT,
  TINT_NONE,
  TINT_TELEGRAPH,
  buildMobMesh,
  createPart,
  getContactShadowResources,
  getSharedBoxGeo,
  getSharedEmissiveMat,
  getTintOverlayMat,
  sharedBurnFlashMat,
  sharedHitFlashMat,
  sharedShadowGeo,
  sharedShadowMat,
  sharedTelegraphMat
} from './mobsParts/mobMeshBuilder';
export { OVERWORLD_HOSTILE_POOL };
import { updateMobsImpl } from './mobsParts/mobUpdate';

export class MobManager {
  readonly mobs: MobEntity[] = [];
  private readonly scene: THREE.Scene;
  private voxelProvider: MobVoxelProvider | null = null;
  private animFrameTick = 0;
  private readonly updateResult: MobUpdateResult = {
    playerDamage: 0,
    endermanTeleports: [],
    firedArrows: [],
    slainByEnvironment: [],
    activeBoss: null,
    nearWarden: false,
    nearDolphin: false,
  };

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  setVoxelProvider(provider: MobVoxelProvider): void {
    this.voxelProvider = provider;
    this.syncVoxelModels();
  }

  syncVoxelModels(): void {
    for (const mob of this.mobs) {
      this.applyVoxelOverrideToMob(mob);
    }
  }

  private applyVoxelOverrideToMob(mob: MobEntity): void {
    const provider = this.voxelProvider;
    const mappedId = MOB_GLB_MODEL_MAP[mob.kind];
    const shouldUseGlb = Boolean(provider && provider.isEnabled() && mappedId);

    if (!shouldUseGlb) {
      if (mob.glbRig) {
        mob.mesh.remove(mob.glbRig.root);
        mob.glbRig = null;
      }
      mob.bodyRoot.visible = true;
      if (mob.collarMesh) mob.collarMesh.visible = mob.tamed;
      if (mob.saddleMesh) mob.saddleMesh.visible = mob.tamed;
      return;
    }

    if (mob.glbRig || !mappedId || !provider) return;
    const rig = provider.buildArticulatedMobGlb(mappedId);
    if (!rig) return;

    if (rig.collar) rig.collar.visible = mob.tamed;
    if (rig.saddle) rig.saddle.visible = mob.tamed;

    mob.bodyRoot.visible = false;
    mob.mesh.add(rig.root);
    mob.glbRig = rig;
  }

  spawnMob(kind: MobKind, x: number, y: number, z: number, opts?: { isBaby?: boolean; tamed?: boolean }): MobEntity {
    const { group, bodyRoot, headPivot, torsoMesh, collarMesh, saddleMesh, legs, arms, bodyMeshes, shadowDisc } = buildMobMesh(
      kind,
      nextMobId,
    );
    const baseMaterials = bodyMeshes.map((mesh) => mesh.material as THREE.Material);
    group.position.set(x, y, z);
    const isBaby = Boolean(opts?.isBaby);
    const tamed = Boolean(opts?.tamed);
    if (isBaby) {
      group.scale.set(0.56, 0.56, 0.56);
    }
    if (collarMesh && tamed) {
      collarMesh.visible = true;
    }
    if (saddleMesh && tamed) {
      saddleMesh.visible = true;
    }
    this.scene.add(group);

    const hostile =
      kind === 'zombie' ||
      kind === 'skeleton' ||
      kind === 'creeper' ||
      kind === 'spider' ||
      kind === 'blaze' ||
      kind === 'wither_boss' ||
      kind === 'warden' ||
      kind === 'guardian' ||
      kind === 'pillager' ||
      kind === 'evoker' ||
      kind === 'ravager';
    const maxHp =
      kind === 'warden'
        ? 240
        : kind === 'wither_boss'
          ? WITHER_MAX_HP
          : kind === 'ravager'
            ? 80
            : kind === 'guardian'
              ? 65
              : kind === 'enderman'
                ? 40
                : kind === 'evoker'
                  ? 28
                  : kind === 'blaze' || kind === 'pillager' || kind === 'villager'
                    ? 24
                    : kind === 'piglin' || kind === 'horse'
                      ? 22
                      : kind === 'zombie' || kind === 'creeper'
                        ? 18
                        : kind === 'spider' || kind === 'wolf'
                          ? 16
                          : kind === 'skeleton' || kind === 'dolphin'
                            ? 14
                            : kind === 'chicken'
                              ? 6
                              : 10;
    let armorShieldMesh: THREE.Mesh | undefined;
    if (kind === 'wither_boss') {
      group.scale.set(1.26, 1.26, 1.26);
      armorShieldMesh = createWitherArmorShieldMesh();
      group.add(armorShieldMesh);
    } else if (kind === 'warden') {
      group.scale.set(1.16, 1.16, 1.16);
    }
    const initialYaw = Math.random() * Math.PI * 2;
    const anim = createMobAnimState(initialYaw);

    const mob: MobEntity = {
      id: nextMobId++,
      kind,
      hostile,
      tamed,
      isBaby,
      breedCooldown: 0,
      burning: false,
      burnDamageAccum: 0,
      x,
      y,
      z,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: initialYaw,
      hp: maxHp,
      maxHp,
      walkPhase: anim.walkPhase,
      anim,
      wanderTimer: 1 + Math.random() * 4,
      wanderYaw: initialYaw,
      moving: Math.random() > 0.35,
      panicTimer: 0,
      panicTurnTimer: 0,
      panicYaw: initialYaw,
      strafeSign: Math.random() < 0.5 ? 1 : -1,
      strafeFlipTimer: 1.8 + Math.random() * 2.4,
      hitFlashTimer: 0,
      attackCooldown: 0,
      telegraphTimer: 0,
      dyingTimer: 0,
      dead: false,
      mesh: group,
      bodyRoot,
      headPivot,
      torsoMesh,
      collarMesh,
      saddleMesh,
      riderControlled: false,
      angry: false,
      teleportCooldown: 2.0 + Math.random() * 2.5,
      legs,
      arms,
      bodyMeshes,
      baseMaterials,
      tintState: TINT_NONE,
      shadowDisc,
      armorShieldMesh,
      witherPhase: kind === 'wither_boss' ? 1 : undefined,
    };
    this.applyVoxelOverrideToMob(mob);
    this.mobs.push(mob);
    return mob;
  }

  spawnInitialPassiveMobs(world: VoxelWorld, centerX: number, centerZ: number): void {
    // Showcase authentic 100x Minecraft GLB passive mobs right across the sunny spawn meadow ahead (-Z)
    const scenicMeadow: Array<{ kind: MobKind; dx: number; dz: number }> = [
      { kind: 'sheep', dx: -1.8, dz: -8.5 },
      { kind: 'pig', dx: 1.6, dz: -7.8 },
      { kind: 'cow', dx: 4.5, dz: -9.6 },
      { kind: 'horse', dx: -4.8, dz: -10.4 },
      { kind: 'chicken', dx: 0.4, dz: -6.4 },
      { kind: 'wolf', dx: -3.2, dz: -7.6 },
    ];
    for (const spot of scenicMeadow) {
      const mx = Math.floor(centerX + spot.dx);
      const mz = Math.floor(centerZ + spot.dz);
      const topY = world.findHighestSolidY(mx, mz);
      const topBlock = world.getBlock(mx, topY, mz);
      if (topBlock !== BlockId.Water && topBlock !== BlockId.Lava && topY > 12) {
        this.spawnMob(spot.kind, mx + 0.5, topY + 1, mz + 0.5);
      }
    }

    const kinds: MobKind[] = ['horse', 'pig', 'sheep', 'cow', 'chicken', 'wolf', 'sheep', 'cow'];
    for (let i = 0; i < kinds.length; i++) {
      const angle = (i / kinds.length) * Math.PI * 2 + 0.55;
      const dist = kinds[i] === 'horse' ? 12 + (i % 2) * 4 : 13 + (i % 3) * 5;
      const mx = Math.floor(centerX + Math.cos(angle) * dist);
      const mz = Math.floor(centerZ + Math.sin(angle) * dist);
      const topY = world.findHighestSolidY(mx, mz);
      const topBlock = world.getBlock(mx, topY, mz);
      if (topBlock === BlockId.Grass || topBlock === BlockId.Sand || topBlock === BlockId.Snow) {
        this.spawnMob(kinds[i], mx + 0.5, topY + 1, mz + 0.5);
      }
    }
    // Spawn guaranteed Village Trader inside the Village Trading Post (chunk 1, -1 -> wx=23, wz=-9)
    const vx = 23;
    const vz = -9;
    const vTopY = world.findHighestSolidY(vx, vz);
    this.spawnMob('villager', vx + 0.5, Math.max(24, vTopY + 1), vz + 0.5);

    // Spawn Pillager guards at the Pillager Outpost (chunk 2, -3 -> wx=38, wz=-34)
    const ox = 38;
    const oz = -34;
    const oTopY = world.findHighestSolidY(ox, oz);
    this.spawnMob('pillager', ox + 2.5, Math.max(24, oTopY + 1), oz + 2.5);
    this.spawnMob('pillager', ox - 2.5, Math.max(24, oTopY + 1), oz - 2.5);

    // Spawn friendly Dolphins near Sunken Shipwreck (24, 18, 28) & Elder Guardian at Ocean Monument (-38, 15, -36)
    this.spawnMob('dolphin', 20.5, 18.5, 24.5);
    this.spawnMob('dolphin', 28.5, 18.5, 30.5);
    this.spawnMob('guardian', -38.5, 16.0, -36.5);
  }

  spawnInitialNetherMobs(world: VoxelWorld): void {
    // Spawn Blazes + Nether Guardian Boss in the Nether Fortress Citadel (chunk 1, 0 -> wx=24, wz=8)
    world.getChunk(1, 0);
    world.getChunk(1, 1);
    this.spawnMob('wither_boss', 24.5, 25.2, 8.5);
    this.spawnMob('blaze', 20.5, 25.0, 5.5);
    this.spawnMob('blaze', 27.5, 25.0, 11.5);
    this.spawnMob('blaze', 14.5, 24.0, -4.5);
    // Spawn Piglin traders/guards in the Nether Bastion (chunk 1, 1 -> wx=24, wz=24)
    this.spawnMob('piglin', 22.5, 21.2, 22.5);
    this.spawnMob('piglin', 26.5, 21.2, 25.5);
    this.spawnMob('piglin', 10.5, 21.2, 4.5);
  }

  spawnInitialEndMobs(world: VoxelWorld): void {
    // Spawn 6 tall Endermen roaming the floating End Stone island around the Obsidian spires
    const spots: Array<[number, number]> = [
      [-8, 12],
      [9, 11],
      [-13, -4],
      [14, -7],
      [-6, -15],
      [7, 17],
    ];
    for (const [ex, ez] of spots) {
      const topY = world.findHighestSolidY(ex, ez);
      if (topY >= 16) {
        this.spawnMob('enderman', ex + 0.5, topY + 1, ez + 0.5);
      }
    }
  }

  /** Right-click interaction on a passive mob: tame wild Wolf with Bone or breed/feed farm mobs */
  tryInteractWithMob(
    mob: MobEntity,
    heldItemId: BlockId | null,
  ): { outcome: 'tamed' | 'bred' | 'healed'; consumed: boolean; baby?: MobEntity } | null {
    if (!heldItemId || mob.hostile || mob.dead || mob.dyingTimer > 0) return null;

    if (mob.kind === 'wolf') {
      if (!mob.tamed && heldItemId === BlockId.Bone) {
        mob.tamed = true;
        mob.hp = mob.maxHp;
        if (mob.collarMesh) mob.collarMesh.visible = true;
        if (mob.glbRig?.collar) mob.glbRig.collar.visible = true;
        return { outcome: 'tamed', consumed: true };
      }
      if (mob.tamed && (heldItemId === BlockId.RawBeef || heldItemId === BlockId.RawPorkchop || heldItemId === BlockId.RawChicken)) {
        mob.hp = Math.min(mob.maxHp, mob.hp + 6);
        return { outcome: 'healed', consumed: true };
      }
      return null;
    }

    if (!mob.isBaby && mob.breedCooldown <= 0 && canBreedMobWithItem(mob.kind, heldItemId)) {
      mob.breedCooldown = 25;
      const baby = this.spawnMob(mob.kind, mob.x + 0.7, mob.y + 0.1, mob.z + 0.7, { isBaby: true });
      return { outcome: 'bred', consumed: true, baby };
    }

    return null;
  }

  damageMob(
    mob: MobEntity,
    damage: number,
    fromX: number,
    fromZ: number,
    source: WitherDamageSource = 'melee',
  ): boolean {
    if (mob.dyingTimer > 0 || mob.dead) return false;
    if (mob.kind === 'wither_boss') {
      const res = computeWitherIncomingDamage(damage, source, mob.hp, mob.maxHp);
      mob.hp = res.nextHp;
      mob.witherPhase = res.phaseAfter;
      if (mob.armorShieldMesh) {
        mob.armorShieldMesh.visible = res.phaseAfter === 2 && !res.defeated;
      }
    } else {
      mob.hp -= damage;
    }
    mob.hitFlashTimer = 0.22;
    if (mob.kind === 'enderman' || mob.kind === 'piglin') {
      mob.angry = true;
      mob.hostile = true;
    } else if (!mob.hostile && !mob.tamed) {
      // Authentic Minecraft passive mob hurt panic-sprint!
      mob.panicTimer = 3.6;
      mob.panicTurnTimer = 0.7;
      mob.panicYaw = computePanicFleeYaw(mob.x, mob.z, fromX, fromZ, (Math.random() - 0.5) * 0.45);
      mob.moving = true;
    }

    const dx = mob.x - fromX;
    const dz = mob.z - fromZ;
    const len = Math.hypot(dx, dz) || 1;
    const knock = mob.kind === 'wither_boss' ? 2.4 : 6.5;
    mob.vx = (dx / len) * knock;
    mob.vz = (dz / len) * knock;
    mob.vy = mob.kind === 'wither_boss' ? 1.5 : 4.6;

    if (mob.hp <= 0) {
      mob.dyingTimer = 0.35;
      return true;
    }
    return false;
  }

  hitTestRay(
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    maxDist: number,
  ): MobEntity | null {
    let best: MobEntity | null = null;
    let bestDist = maxDist;
    for (const m of this.mobs) {
      if (m.dyingTimer > 0 || m.dead) continue;
      const cy =
        m.y +
        (m.kind === 'wither_boss'
          ? 1.75
          : m.kind === 'enderman'
            ? 1.45
            : m.kind === 'horse'
              ? 1.05
              : m.kind === 'chicken'
                ? 0.42
                : m.kind === 'spider'
                  ? 0.45
                  : m.hostile || m.kind === 'villager'
                    ? 1.05
                    : 0.65);
      const rx = m.x - ox;
      const ry = cy - oy;
      const rz = m.z - oz;
      const proj = rx * dx + ry * dy + rz * dz;
      if (proj < 0 || proj > bestDist) continue;
      const px = ox + dx * proj - m.x;
      const py = oy + dy * proj - cy;
      const pz = oz + dz * proj - m.z;
      const radius =
        m.kind === 'wither_boss'
          ? 1.35
          : m.kind === 'enderman'
            ? 0.78
            : m.kind === 'horse'
              ? 1.05
              : m.kind === 'chicken'
                ? 0.5
                : m.hostile || m.kind === 'villager'
                  ? 0.72
                  : 0.74;
      if (px * px + py * py + pz * pz <= radius * radius) {
        best = m;
        bestDist = proj;
      }
    }
    return best;
  }

  update(
    ...args: Parameters<typeof updateMobsImpl>
  ): ReturnType<typeof updateMobsImpl> {
    return updateMobsImpl.apply(this, args);
  }

  private syncMobVisuals(
    m: MobEntity,
    dt: number,
    playerX: number,
    playerY: number,
    playerZ: number,
    distSq: number,
    distToPlayer: number,
    isHovering: boolean,
  ): void {
    m.mesh.position.set(m.x, m.y, m.z);

    // Distance-based Animation LOD: full 60Hz nearby, 30Hz beyond 30m, 15Hz beyond 46m
    const animStride = distSq > 46 * 46 ? 4 : distSq > 30 * 30 ? 2 : 1;
    if (animStride === 1 || ((this.animFrameTick + m.id) % animStride) === 0) {
      const animDt = dt * animStride;
      const horizSpeed = Math.sqrt(m.vx * m.vx + m.vz * m.vz);
      const angleToPlayer = Math.atan2(playerX - m.x, playerZ - m.z);
      const pose = stepMobAnimation(
        m.anim,
        m.kind,
        {
          horizSpeed,
          targetYaw: m.yaw,
          distToPlayer,
          angleToPlayer,
          telegraphTimer: m.telegraphTimer,
        },
        animDt,
      );
      m.walkPhase = m.anim.walkPhase;

      const mobEyeY = m.y + (m.kind === 'enderman' ? 2.5 : m.kind === 'chicken' ? 0.55 : m.hostile || m.kind === 'villager' ? 1.55 : 0.95);
      const eyeContactPitch = computeEyeContactPitch(mobEyeY, playerY + 1.62, distToPlayer, 8.5);
      const finalHeadPitch = pose.headPitch * 0.45 + eyeContactPitch;

      m.mesh.rotation.y = pose.visualYaw;
      m.bodyRoot.position.y = pose.bodyBobY;
      m.bodyRoot.rotation.z = pose.bodyRollZ;
      m.torsoMesh.scale.y = pose.bodyBreathScaleY;
      m.headPivot.rotation.y = pose.headYaw;
      m.headPivot.rotation.x = finalHeadPitch;

      for (let li = 0; li < m.legs.length; li++) {
        if (m.kind === 'spider') {
          m.legs[li].rotation.y = (pose.legAngles[li % 4] ?? 0) * 0.65;
        } else {
          m.legs[li].rotation.x = pose.legAngles[li] ?? 0;
        }
      }
      for (let ai = 0; ai < m.arms.length; ai++) {
        if (m.kind === 'chicken') {
          const sideSign = ai === 0 ? -1 : 1;
          m.arms[ai].rotation.z = sideSign * Math.abs(pose.armAngles[ai] ?? 0);
        } else if (isHovering) {
          m.arms[ai].rotation.y = pose.armAngles[ai] ?? 0;
        } else {
          m.arms[ai].rotation.x = pose.armAngles[ai] ?? 0;
        }
      }

      if (m.glbRig) {
        const rig = m.glbRig;
        rig.bodyRoot.position.y = pose.bodyBobY;
        rig.bodyRoot.rotation.z = pose.bodyRollZ;
        if (rig.torso) rig.torso.scale.y = pose.bodyBreathScaleY;
        if (rig.headPivot) {
          rig.headPivot.rotation.y = pose.headYaw;
          rig.headPivot.rotation.x = finalHeadPitch;
        }
        if (rig.collar) rig.collar.visible = m.tamed;
        if (rig.saddle) rig.saddle.visible = m.tamed;

        for (let li = 0; li < rig.legs.length; li++) {
          if (m.kind === 'spider') {
            rig.legs[li].rotation.y = (pose.legAngles[li % 4] ?? 0) * 0.65;
          } else {
            rig.legs[li].rotation.x = pose.legAngles[li] ?? 0;
          }
        }
        const bakedArmRestX =
          m.kind === 'villager'
            ? -0.68
            : m.kind === 'zombie'
              ? -Math.PI * 0.44
              : m.kind === 'skeleton'
                ? -Math.PI * 0.35
                : 0;
        for (let ai = 0; ai < rig.arms.length; ai++) {
          if (m.kind === 'chicken') {
            const sideSign = ai === 0 ? -1 : 1;
            rig.arms[ai].rotation.z = sideSign * Math.abs(pose.armAngles[ai] ?? 0);
          } else if (isHovering) {
            rig.arms[ai].rotation.y = pose.armAngles[ai] ?? 0;
          } else {
            rig.arms[ai].rotation.x = (pose.armAngles[ai] ?? 0) - bakedArmRestX;
          }
        }
      }
    }

    if (m.hitFlashTimer > 0) {
      m.hitFlashTimer -= dt;
      this.setTintState(m, TINT_HIT);
    } else if (m.burning) {
      this.setTintState(m, TINT_BURN);
    } else if (m.telegraphTimer > 0) {
      const flashOn = Math.sin(m.telegraphTimer * 30) > 0;
      this.setTintState(m, flashOn ? TINT_TELEGRAPH : TINT_NONE);
    } else {
      this.setTintState(m, TINT_NONE);
    }
  }

  private setTintState(m: MobEntity, nextState: number): void {
    if (m.tintState === nextState) return;
    m.tintState = nextState;
    const overlayMat = nextState === TINT_NONE ? null : getTintOverlayMat(nextState);
    const meshes = m.bodyMeshes;
    const base = m.baseMaterials;
    for (let i = 0; i < meshes.length; i++) {
      const orig = base[i] as THREE.MeshStandardMaterial;
      // Preserve bright permanent emissive eyes (Enderman magenta eyes / Spider crimson eyes)
      if (m.kind === 'enderman' && orig.color && orig.color.getHex() === 0xf5d0fe) continue;
      meshes[i].material = overlayMat ?? orig;
    }
    if (m.glbRig) {
      const gMeshes = m.glbRig.meshes;
      const gBase = m.glbRig.baseMaterials;
      for (let i = 0; i < gMeshes.length; i++) {
        gMeshes[i].material = overlayMat ?? gBase[i];
      }
    }
  }

  private removeMobAt(idx: number): void {
    const [m] = this.mobs.splice(idx, 1);
    m.dead = true;
    this.scene.remove(m.mesh);
    // Geometries, textures, and materials are shared across MobResourceCache — never dispose per mob!
  }

  despawnHostiles(): number {
    let removed = 0;
    for (let i = this.mobs.length - 1; i >= 0; i--) {
      const m = this.mobs[i];
      if (m.hostile || m.kind === 'warden' || m.kind === 'wither_boss') {
        this.removeMobAt(i);
        removed++;
      }
    }
    return removed;
  }

  clearAll(): void {
    while (this.mobs.length > 0) {
      this.removeMobAt(this.mobs.length - 1);
    }
  }
}
