import { type MobUpdateResult, OVERWORLD_HOSTILE_POOL, _mobSepVel, _mobStrafeVel } from '../mobs';
import { TINT_HIT, TINT_BURN, TINT_NONE } from './mobMeshHelpers';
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

import type { MobEntity, MobKind, MobVoxelProvider } from '../mobs';

export function updateMobsImpl(this: any, 
    dt: number,
    world: VoxelWorld,
    playerX: number,
    playerY: number,
    playerZ: number,
    isNight: boolean,
    creative: boolean,
    playerLook?: { x: number; y: number; z: number },
    peaceful = false,
    allowNaturalSpawn = true,
  ): MobUpdateResult {
    this.animFrameTick = (this.animFrameTick + 1) & 0x3fffffff;
    const result = this.updateResult;
    result.playerDamage = 0;
    result.explosionAt = undefined;
    result.creeperHiss = undefined;
    result.endermanScreamed = undefined;
    result.endermanTeleports.length = 0;
    result.firedArrows.length = 0;
    result.slainByEnvironment.length = 0;
    result.activeBoss = null;
    result.wardenSonicBoom = undefined;
    result.nearWarden = false;
    result.nearDolphin = false;
    result.guardianLaser = undefined;

    if (peaceful) {
      this.despawnHostiles();
    }

    // Nighttime hostile spawning in Overworld (zero-alloc count loop) + End Island Enderman repopulation
    if (allowNaturalSpawn && world.dimension === 'overworld' && isNight && !creative && !peaceful) {
      let hostiles = 0;
      for (let i = 0; i < this.mobs.length; i++) {
        const mob = this.mobs[i];
        if ((mob.hostile || mob.kind === 'enderman') && !mob.dead) hostiles++;
      }
      if (hostiles < 6 && Math.random() < dt * 0.25) {
        const angle = Math.random() * Math.PI * 2;
        const dist = 18 + Math.random() * 14;
        const sx = Math.floor(playerX + Math.cos(angle) * dist);
        const sz = Math.floor(playerZ + Math.sin(angle) * dist);
        const topY = world.findHighestSolidY(sx, sz);
        const topBlock = world.getBlock(sx, topY, sz);
        if (topY > 18 && topBlock !== BlockId.Water && topBlock !== BlockId.Lava) {
          const light = sampleWorldBlockLight(world, sx, topY + 1, sz);
          if (canHostileSpawnAtLight(light)) {
            const kind = OVERWORLD_HOSTILE_POOL[Math.floor(Math.random() * OVERWORLD_HOSTILE_POOL.length)];
            this.spawnMob(kind, sx + 0.5, topY + 1, sz + 0.5);
          }
        }
      }
    } else if (allowNaturalSpawn && world.dimension === 'end') {
      let endermenCount = 0;
      for (let i = 0; i < this.mobs.length; i++) {
        const mob = this.mobs[i];
        if (mob.kind === 'enderman' && !mob.dead) endermenCount++;
      }
      if (endermenCount < 6 && Math.random() < dt * 0.35) {
        const angle = Math.random() * Math.PI * 2;
        const dist = 8 + Math.random() * 18;
        const sx = Math.floor(Math.cos(angle) * dist);
        const sz = Math.floor(Math.sin(angle) * dist);
        const topY = world.findHighestSolidY(sx, sz);
        if (topY >= 18 && world.getBlock(sx, topY, sz) === BlockId.EndStone) {
          this.spawnMob('enderman', sx + 0.5, topY + 1, sz + 0.5);
        }
      }
    }

    const useRustMobBatch = isRustLiveWorldReady();
    const rustMobEntries: Array<{
      mob: MobEntity;
      distSq: number;
      distToPlayer: number;
      isHovering: boolean;
    }> = [];
    const rustMobInputs: RustLiveMobInput[] = [];

    for (let i = this.mobs.length - 1; i >= 0; i--) {
      const m = this.mobs[i];

      if (m.breedCooldown > 0) m.breedCooldown = Math.max(0, m.breedCooldown - dt);

      // KO topple transition
      if (m.dyingTimer > 0) {
        m.dyingTimer -= dt;
        const progress = 1 - Math.max(0, m.dyingTimer) / 0.35;
        m.mesh.rotation.z = progress * (Math.PI / 2);
        this.setTintState(m, TINT_HIT);
        if (m.dyingTimer <= 0) {
          this.removeMobAt(i);
        }
        continue;
      }

      if (m.riderControlled) {
        // Engine drives horse position & velocity directly; just animate gallop limbs & sync mesh!
        const horizSpeed = Math.hypot(m.vx, m.vz);
        const pose = stepMobAnimation(
          m.anim,
          m.kind,
          {
            horizSpeed,
            targetYaw: m.yaw,
            distToPlayer: 0,
            angleToPlayer: m.yaw,
            telegraphTimer: 0,
          },
          dt,
        );
        m.walkPhase = m.anim.walkPhase;
        m.mesh.position.set(m.x, m.y, m.z);
        m.mesh.rotation.y = m.yaw;
        m.bodyRoot.position.y = pose.bodyBobY;
        m.bodyRoot.rotation.z = pose.bodyRollZ;
        m.headPivot.rotation.x = Math.max(-0.25, Math.min(0.25, -m.vy * 0.025));
        for (let li = 0; li < m.legs.length; li++) {
          m.legs[li].rotation.x = pose.legAngles[li] ?? 0;
        }
        if (m.glbRig) {
          m.glbRig.bodyRoot.position.y = pose.bodyBobY;
          m.glbRig.bodyRoot.rotation.z = pose.bodyRollZ;
          if (m.glbRig.headPivot) m.glbRig.headPivot.rotation.x = m.headPivot.rotation.x;
          if (m.glbRig.saddle) m.glbRig.saddle.visible = m.tamed;
          for (let li = 0; li < m.glbRig.legs.length; li++) {
            m.glbRig.legs[li].rotation.x = pose.legAngles[li] ?? 0;
          }
        }
        continue;
      }

      const pdx = m.x - playerX;
      const pdz = m.z - playerZ;
      const distSq = pdx * pdx + pdz * pdz;
      if (
        distSq > 76 * 76 &&
        !m.tamed &&
        m.kind !== 'villager' &&
        m.kind !== 'wither_boss' &&
        m.kind !== 'warden' &&
        m.kind !== 'guardian' &&
        m.kind !== 'dolphin' &&
        m.kind !== 'pillager' &&
        m.kind !== 'evoker' &&
        m.kind !== 'ravager' &&
        m.kind !== 'piglin' &&
        m.kind !== 'horse'
      ) {
        this.removeMobAt(i);
        continue;
      }
      const distToPlayer = Math.sqrt(distSq);

      // Distance shadow & contact-shadow LOD (far mobs skip shadow map casters)
      const nearShadow = distSq < 34 * 34;
      if (m.shadowDisc.visible !== nearShadow) {
        m.shadowDisc.visible = nearShadow;
        for (let bi = 0; bi < m.bodyMeshes.length; bi++) {
          m.bodyMeshes[bi].castShadow = nearShadow;
        }
        if (m.glbRig) {
          for (let bi = 0; bi < m.glbRig.meshes.length; bi++) {
            m.glbRig.meshes[bi].castShadow = nearShadow;
          }
        }
      }

      if (m.kind === 'wither_boss' && distSq < 48 * 48) {
        const phase = evaluateWitherPhase(m.hp, m.maxHp);
        m.witherPhase = phase;
        if (m.hp > 0 && m.hp < m.maxHp) {
          m.hp = Math.min(m.maxHp, m.hp + WITHER_REGEN_PER_SEC * dt);
        }
        if (m.armorShieldMesh) {
          m.armorShieldMesh.visible = phase === 2;
          if (phase === 2) {
            m.armorShieldMesh.rotation.y += dt * 1.4;
            m.armorShieldMesh.rotation.x += dt * 0.7;
          }
        }
        result.activeBoss = {
          name: 'Иссушитель (Wither)',
          hp: Math.max(0, Math.ceil(m.hp)),
          maxHp: m.maxHp,
          phase,
          armored: phase === 2,
        };
      } else if (m.kind === 'warden' && distSq < 36 * 36) {
        result.nearWarden = true;
        result.activeBoss = {
          name: 'Хранитель (Warden)',
          hp: Math.max(0, Math.ceil(m.hp)),
          maxHp: m.maxHp,
        };
      } else if (m.kind === 'guardian' && distSq < 32 * 32 && !result.activeBoss) {
        result.activeBoss = {
          name: 'Древний Страж',
          hp: Math.max(0, Math.ceil(m.hp)),
          maxHp: m.maxHp,
        };
      } else if (m.kind === 'dolphin' && distSq < 11 * 11) {
        result.nearDolphin = true;
      }

      // Undead Sunlight Burn (Zombie & Skeleton burn under open daytime sky instead of silently despawning)
      if (!isNight && (m.kind === 'zombie' || m.kind === 'skeleton')) {
        const mx = Math.floor(m.x);
        const mz = Math.floor(m.z);
        const skyCeiling = world.findHighestSolidY(mx, mz);
        const exposedToSky = skyCeiling <= Math.floor(m.y + 1.5);
        const inWater = world.getBlock(mx, Math.floor(m.y + 0.2), mz) === BlockId.Water;
        m.burning = exposedToSky && !inWater;
        if (m.burning) {
          m.burnDamageAccum += dt;
          if (m.burnDamageAccum >= 0.85) {
            m.burnDamageAccum = 0;
            const killed = this.damageMob(m, 3, m.x, m.z);
            if (killed) {
              result.slainByEnvironment.push({ kind: m.kind, x: m.x, y: m.y, z: m.z });
              continue;
            }
          }
        }
      } else {
        m.burning = false;
      }

      if (m.attackCooldown > 0) m.attackCooldown -= dt;

      // Enderman eye-contact gaze aggro + water repulsion & teleportation!
      if (m.kind === 'enderman') {
        m.teleportCooldown = Math.max(0, (m.teleportCooldown ?? 0) - dt);
        const feetWater = world.getBlock(Math.floor(m.x), Math.floor(m.y + 0.2), Math.floor(m.z)) === BlockId.Water;
        if (feetWater && m.teleportCooldown <= 0) {
          const killedByWater = this.damageMob(m, 3, m.x, m.z);
          if (killedByWater) {
            result.slainByEnvironment.push({ kind: m.kind, x: m.x, y: m.y, z: m.z });
            continue;
          }
          const tp = findEndermanTeleportTarget(world, m.x, m.y, m.z, 4, 12, Math.random);
          if (tp) {
            result.endermanTeleports.push({ fromX: m.x, fromY: m.y, fromZ: m.z, toX: tp.x, toY: tp.y, toZ: tp.z });
            m.x = tp.x;
            m.y = tp.y;
            m.z = tp.z;
            m.teleportCooldown = 2.6;
          }
        }
        if (
          !creative &&
          !m.angry &&
          playerLook &&
          isPlayerLookingAtEnderman(
            playerX,
            playerY + 1.62,
            playerZ,
            playerLook.x,
            playerLook.y,
            playerLook.z,
            m.x,
            m.y,
            m.z,
          )
        ) {
          m.angry = true;
          m.hostile = true;
          result.endermanScreamed = true;
        }
      }

      let targetVx = 0;
      let targetVz = 0;
      const canAggro =
        (m.hostile || Boolean(m.angry)) &&
        !creative &&
        distToPlayer < (m.kind === 'enderman' ? 28 : 18) &&
        (m.kind !== 'spider' || isNight || m.hp < m.maxHp);

      if (m.tamed && m.kind === 'wolf') {
        // Tamed wolf companion AI: protect player from hostiles (squared distance), otherwise follow loyally
        let nearestHostile: MobEntity | null = null;
        let nearestDistSq = 11 * 11;
        for (let oi = 0; oi < this.mobs.length; oi++) {
          const other = this.mobs[oi];
          if (!other.hostile || other.dead || other.dyingTimer > 0) continue;
          const hdx = other.x - m.x;
          const hdz = other.z - m.z;
          const hdSq = hdx * hdx + hdz * hdz;
          if (hdSq < nearestDistSq) {
            nearestDistSq = hdSq;
            nearestHostile = other;
          }
        }

        if (nearestHostile) {
          const dx = nearestHostile.x - m.x;
          const dz = nearestHostile.z - m.z;
          const dist = Math.hypot(dx, dz) || 1;
          m.yaw = Math.atan2(dx, dz);
          targetVx = (dx / dist) * 4.2;
          targetVz = (dz / dist) * 4.2;
          if (dist < 1.6 && m.attackCooldown <= 0) {
            m.attackCooldown = 0.9;
            const killed = this.damageMob(nearestHostile, 4, m.x, m.z);
            if (killed) {
              result.slainByEnvironment.push({
                kind: nearestHostile.kind,
                x: nearestHostile.x,
                y: nearestHostile.y,
                z: nearestHostile.z,
              });
            }
          }
        } else if (distToPlayer > 22) {
          // Teleport near owner if left far behind
          m.x = playerX + 2;
          m.z = playerZ + 2;
          m.y = world.findHighestSolidY(Math.floor(m.x), Math.floor(m.z)) + 1;
        } else if (distToPlayer > 4.2) {
          const dx = playerX - m.x;
          const dz = playerZ - m.z;
          const dist = Math.hypot(dx, dz) || 1;
          m.yaw = Math.atan2(dx, dz);
          targetVx = (dx / dist) * 3.8;
          targetVz = (dz / dist) * 3.8;
        }
      } else if (canAggro) {
        const dx = playerX - m.x;
        const dz = playerZ - m.z;
        const dist = Math.hypot(dx, dz) || 1;
        m.yaw = Math.atan2(dx, dz);

        if (m.kind === 'creeper') {
          if (dist < 3.0) {
            if (m.telegraphTimer === 0) {
              result.creeperHiss = true;
            }
            m.telegraphTimer += dt;
            const pulse = 1 + Math.sin(m.telegraphTimer * 28) * 0.12;
            m.mesh.scale.set(pulse, 1 + m.telegraphTimer * 0.12, pulse);
            if (m.telegraphTimer >= 1.15) {
              result.explosionAt = { x: m.x, y: m.y + 0.5, z: m.z };
              if (dist < 4.5) result.playerDamage += 7;
              this.removeMobAt(i);
              continue;
            }
          } else {
            m.telegraphTimer = Math.max(0, m.telegraphTimer - dt * 2);
            m.mesh.scale.set(1, 1, 1);
            targetVx = (dx / dist) * 2.5;
            targetVz = (dz / dist) * 2.5;
          }
        } else if (m.kind === 'skeleton') {
          m.strafeFlipTimer -= dt;
          if (m.strafeFlipTimer <= 0) {
            m.strafeFlipTimer = 1.6 + Math.random() * 2.2;
            m.strafeSign = -m.strafeSign;
          }
          computeRangedStrafeVelocityInto(_mobStrafeVel, dx, dz, dist, 5.2, 9.5, 2.65, 2.15, 1.95, m.strafeSign);
          targetVx = _mobStrafeVel.x;
          targetVz = _mobStrafeVel.z;
          if (dist < 14 && m.attackCooldown <= 0) {
            m.telegraphTimer += dt;
            if (m.telegraphTimer >= 0.65) {
              m.telegraphTimer = 0;
              m.attackCooldown = 2.6;
              const originY = m.y + 1.45;
              const targetY = playerY + 1.15;
              const arrowSpeed = 20;
              const flightTime = dist / arrowSpeed;
              const aimDx = playerX - m.x;
              const aimDz = playerZ - m.z;
              const aimDy = targetY - originY + 0.5 * 18 * flightTime * flightTime;
              const aimLen = Math.hypot(aimDx, aimDy, aimDz) || 1;
              result.firedArrows.push({
                x: m.x + (aimDx / aimLen) * 0.65,
                y: originY,
                z: m.z + (aimDz / aimLen) * 0.65,
                vx: (aimDx / aimLen) * arrowSpeed,
                vy: (aimDy / aimLen) * arrowSpeed,
                vz: (aimDz / aimLen) * arrowSpeed,
              });
            }
          }
        } else if (m.kind === 'spider') {
          // Fast spider lunge pursuit
          targetVx = (dx / dist) * 3.55;
          targetVz = (dz / dist) * 3.55;
          if (dist < 1.9 && Math.abs(playerY - m.y) < 1.8 && m.attackCooldown <= 0) {
            m.telegraphTimer += dt;
            if (m.telegraphTimer >= 0.25) {
              m.telegraphTimer = 0;
              m.attackCooldown = 1.15;
              result.playerDamage += 3;
            }
          } else {
            m.telegraphTimer = 0;
          }
        } else if (m.kind === 'blaze' || m.kind === 'wither_boss') {
          const isBoss = m.kind === 'wither_boss';
          const witherPhase = isBoss ? evaluateWitherPhase(m.hp, m.maxHp) : 1;
          const volley = isBoss ? getWitherVolleySpec(witherPhase) : null;
          const idealDist = volley ? volley.idealDistance : 8;
          m.strafeFlipTimer -= dt;
          if (m.strafeFlipTimer <= 0) {
            m.strafeFlipTimer = 2.0 + Math.random() * 2.4;
            m.strafeSign = -m.strafeSign;
          }
          computeRangedStrafeVelocityInto(
            _mobStrafeVel,
            dx,
            dz,
            dist,
            idealDist - 3,
            idealDist + 3,
            isBoss ? (witherPhase === 2 ? 3.8 : 3.2) : 2.6,
            2.0,
            2.2,
            m.strafeSign,
          );
          targetVx = _mobStrafeVel.x;
          targetVz = _mobStrafeVel.z;
          if (dist < (isBoss ? 30 : 18) && m.attackCooldown <= 0) {
            m.telegraphTimer += dt;
            const telegraphReq = volley ? volley.telegraphSec : 0.7;
            if (m.telegraphTimer >= telegraphReq) {
              m.telegraphTimer = 0;
              m.attackCooldown = volley ? volley.cooldownSec : 2.5;
              const originY = m.y + (isBoss ? 2.2 : 1.5);
              const targetY = playerY + 1.1;
              const speed = volley ? volley.projectileSpeed : 17;
              const aimDx = playerX - m.x;
              const aimDy = targetY - originY;
              const aimDz = playerZ - m.z;
              const aimLen = Math.hypot(aimDx, aimDy, aimDz) || 1;
              const count = volley ? volley.skullCount : 1;
              const spread = volley ? volley.spreadRad : 0;
              const baseYaw = Math.atan2(aimDx, aimDz);
              const horizLen = Math.hypot(aimDx, aimDz) || 1;
              const vyRatio = aimDy / aimLen;
              const horizRatio = horizLen / aimLen;

              for (let s = 0; s < count; s++) {
                const offset = count > 1 ? (s - (count - 1) / 2) * spread : 0;
                const dirX = Math.sin(baseYaw + offset) * horizRatio;
                const dirZ = Math.cos(baseYaw + offset) * horizRatio;
                result.firedArrows.push({
                  x: m.x + dirX * 0.95,
                  y: originY,
                  z: m.z + dirZ * 0.95,
                  vx: dirX * speed,
                  vy: vyRatio * speed + 1.0,
                  vz: dirZ * speed,
                  isFireball: true,
                  isWitherSkull: isBoss,
                });
              }
            }
          }
        } else if (m.kind === 'enderman') {
          // Angry Enderman: sprints aggressively, teleports behind/near player, hits hard!
          targetVx = (dx / dist) * 4.7;
          targetVz = (dz / dist) * 4.7;
          if ((m.teleportCooldown ?? 0) <= 0 && dist > 5.5 && dist < 24) {
            const tp = findEndermanTeleportTarget(world, playerX, playerY, playerZ, 3, 7, Math.random);
            if (tp) {
              result.endermanTeleports.push({ fromX: m.x, fromY: m.y, fromZ: m.z, toX: tp.x, toY: tp.y, toZ: tp.z });
              m.x = tp.x;
              m.y = tp.y;
              m.z = tp.z;
              m.teleportCooldown = 3.2 + Math.random() * 1.8;
            }
          }
          if (dist < 2.2 && Math.abs(playerY - m.y) < 2.3 && m.attackCooldown <= 0) {
            m.telegraphTimer += dt;
            if (m.telegraphTimer >= 0.28) {
              m.telegraphTimer = 0;
              m.attackCooldown = 1.15;
              result.playerDamage += 5;
            }
          } else {
            m.telegraphTimer = 0;
          }
        } else if (m.kind === 'warden') {
          // Warden: relentless deep-dark titan with ranged Sonic Boom + devastating melee
          targetVx = (dx / dist) * 3.4;
          targetVz = (dz / dist) * 3.4;
          if (dist < 2.6 && Math.abs(playerY - m.y) < 2.8 && m.attackCooldown <= 0) {
            m.attackCooldown = 1.45;
            result.playerDamage += 9;
          } else if (dist >= 4.0 && dist <= 18 && m.attackCooldown <= 0) {
            m.telegraphTimer += dt;
            if (m.telegraphTimer >= 1.1) {
              m.telegraphTimer = 0;
              m.attackCooldown = 3.6;
              result.wardenSonicBoom = { x: m.x, y: m.y + 1.7, z: m.z, damage: 7 };
              result.playerDamage += 7;
            }
          } else {
            m.telegraphTimer = Math.max(0, m.telegraphTimer - dt);
          }
        } else if (m.kind === 'guardian') {
          // Elder Guardian: orbits underwater and pulses prismarine laser
          targetVx = (-dz / dist) * 2.1 + (dist > 10 ? (dx / dist) * 1.4 : 0);
          targetVz = (dx / dist) * 2.1 + (dist > 10 ? (dz / dist) * 1.4 : 0);
          if (dist < 15 && m.attackCooldown <= 0) {
            m.telegraphTimer += dt;
            if (m.telegraphTimer >= 1.2) {
              m.telegraphTimer = 0;
              m.attackCooldown = 2.8;
              result.guardianLaser = true;
              result.playerDamage += 4;
            }
          }
        } else if (m.kind === 'pillager' || m.kind === 'evoker') {
          const isEvoker = m.kind === 'evoker';
          m.strafeFlipTimer -= dt;
          if (m.strafeFlipTimer <= 0) {
            m.strafeFlipTimer = 1.8 + Math.random() * 2.2;
            m.strafeSign = -m.strafeSign;
          }
          computeRangedStrafeVelocityInto(_mobStrafeVel, dx, dz, dist, 5.2, 11.0, 2.75, 2.05, 1.9, m.strafeSign);
          targetVx = _mobStrafeVel.x;
          targetVz = _mobStrafeVel.z;
          if (dist < 18 && m.attackCooldown <= 0) {
            m.telegraphTimer += dt;
            if (m.telegraphTimer >= 0.7) {
              m.telegraphTimer = 0;
              m.attackCooldown = isEvoker ? 2.2 : 2.5;
              const originY = m.y + 1.45;
              const targetY = playerY + 1.15;
              const speed = isEvoker ? 22 : 26;
              const aimDx = playerX - m.x;
              const aimDz = playerZ - m.z;
              const aimDy = targetY - originY + (isEvoker ? 0.4 : 0.9);
              const aimLen = Math.hypot(aimDx, aimDy, aimDz) || 1;
              result.firedArrows.push({
                x: m.x + (aimDx / aimLen) * 0.7,
                y: originY,
                z: m.z + (aimDz / aimLen) * 0.7,
                vx: (aimDx / aimLen) * speed,
                vy: (aimDy / aimLen) * speed,
                vz: (aimDz / aimLen) * speed,
                isFireball: isEvoker,
              });
            }
          }
        } else if (m.kind === 'ravager') {
          targetVx = (dx / dist) * 3.6;
          targetVz = (dz / dist) * 3.6;
          if (dist < 2.5 && Math.abs(playerY - m.y) < 2.2 && m.attackCooldown <= 0) {
            m.attackCooldown = 1.4;
            result.playerDamage += 7;
          }
        } else {
          // Zombie & angry Piglin direct pursuit + melee attack telegraph
          targetVx = (dx / dist) * 2.75;
          targetVz = (dz / dist) * 2.75;
          if (dist < 1.85 && Math.abs(playerY - m.y) < 1.8 && m.attackCooldown <= 0) {
            m.telegraphTimer += dt;
            if (m.telegraphTimer >= 0.35) {
              m.telegraphTimer = 0;
              m.attackCooldown = 1.35;
              result.playerDamage += m.kind === 'piglin' ? 4 : 3;
            }
          } else {
            m.telegraphTimer = 0;
          }
        }
      } else {
        m.telegraphTimer = 0;
        if (!m.isBaby && m.kind !== 'wither_boss' && m.kind !== 'warden') m.mesh.scale.set(1, 1, 1);

        if (m.panicTimer > 0) {
          // Authentic Minecraft passive mob hurt panic-flee with erratic zig-zag evasion!
          m.panicTimer = Math.max(0, m.panicTimer - dt);
          m.panicTurnTimer -= dt;
          if (m.panicTurnTimer <= 0) {
            m.panicTurnTimer = 0.55 + Math.random() * 0.45;
            m.panicYaw += (Math.random() - 0.5) * 1.25;
          }
          m.yaw = m.panicYaw;
          const panicSpeed =
            m.kind === 'horse'
              ? 4.6
              : m.kind === 'chicken'
                ? 3.1
                : m.kind === 'wolf'
                  ? 3.8
                  : 3.35;
          targetVx = Math.sin(m.yaw) * panicSpeed;
          targetVz = Math.cos(m.yaw) * panicSpeed;
        } else {
          m.wanderTimer -= dt;
          if (m.wanderTimer <= 0) {
            m.wanderTimer = 2 + Math.random() * 4.5;
            m.moving = Math.random() > 0.32;
            m.wanderYaw = Math.random() * Math.PI * 2;
          }
          if (m.moving) {
            m.yaw = m.wanderYaw;
            const speed =
              m.kind === 'dolphin'
                ? 3.2
                : m.kind === 'chicken'
                  ? 1.55
                  : m.kind === 'wolf'
                    ? 1.8
                    : m.kind === 'pig'
                      ? 1.45
                      : 1.2;
            targetVx = Math.sin(m.yaw) * speed;
            targetVz = Math.cos(m.yaw) * speed;
          }
        }
      }

      const isHovering = m.kind === 'blaze' || m.kind === 'wither_boss' || m.kind === 'dolphin' || m.kind === 'guardian';
      const maxSafeDrop = m.kind === 'chicken' ? 8 : canAggro ? 4 : 3;

      if (useRustMobBatch) {
        let flags = 0;
        if (isHovering) flags |= RUST_MOB_FLAG_HOVERING;
        if (m.kind === 'dolphin') flags |= RUST_MOB_FLAG_DOLPHIN;
        if (m.kind === 'guardian') flags |= RUST_MOB_FLAG_GUARDIAN;
        if (m.kind === 'wither_boss') flags |= RUST_MOB_FLAG_WITHER;
        if (m.kind === 'chicken') flags |= RUST_MOB_FLAG_CHICKEN;
        if (m.kind === 'spider') flags |= RUST_MOB_FLAG_SPIDER;
        if (canAggro) flags |= RUST_MOB_FLAG_CAN_AGGRO;

        rustMobEntries.push({ mob: m, distSq, distToPlayer, isHovering });
        rustMobInputs.push({
          x: m.x,
          y: m.y,
          z: m.z,
          vx: m.vx,
          vy: m.vy,
          vz: m.vz,
          targetVx,
          targetVz,
          flags,
          maxSafeDrop,
          idleTime: m.anim.idleTime,
          wanderYaw: m.wanderYaw,
          panicYaw: m.panicYaw,
          strafeSign: m.strafeSign,
        });
        continue;
      }

      // Fallback TS path only for the brief millisecond window before mc_canary.wasm finishes loading
      if (!isHovering && this.mobs.length > 1) {
        _mobSepVel.x = 0;
        _mobSepVel.z = 0;
        for (let oi = 0; oi < this.mobs.length; oi++) {
          if (oi === i) continue;
          const other = this.mobs[oi];
          if (other.dead || other.dyingTimer > 0 || Math.abs(other.y - m.y) > 1.5) continue;
          accumulateMobSeparation(_mobSepVel, m.x, m.z, other.x, other.z, 1.05, 1.85);
        }
        targetVx += _mobSepVel.x;
        targetVz += _mobSepVel.z;
      }

      const blend = 1 - Math.exp(-8 * dt);
      m.vx += (targetVx - m.vx) * blend;
      m.vz += (targetVz - m.vz) * blend;
      if (m.kind === 'dolphin' || m.kind === 'guardian') {
        const swimTargetY = m.kind === 'dolphin' ? 18.6 + Math.sin(m.anim.idleTime * 2.4) * 0.8 : 15.8 + Math.sin(m.anim.idleTime * 1.5) * 1.1;
        m.vy = (swimTargetY - m.y) * 2.4;
      } else if (isHovering) {
        const hoverY = Math.max(24.5, playerY + (m.kind === 'wither_boss' ? 2.2 : 1.1));
        m.vy = (hoverY - m.y) * 2.5;
      } else {
        m.vy -= (m.kind === 'chicken' && m.vy < 0 ? 11 : 26) * dt;
      }

      const nx = m.x + m.vx * dt;
      const nz = m.z + m.vz * dt;
      const stepSafe =
        isHovering ||
        isStepSafeForMob(
          nx,
          m.y,
          nz,
          (bx, by, bz) => world.getBlock(bx, by, bz),
          maxSafeDrop,
        );
      const blockedByWall =
        !isHovering && isBlockSolid(world.getBlock(Math.floor(nx), Math.floor(m.y + 0.2), Math.floor(nz)));

      if (stepSafe) {
        m.x = nx;
        m.z = nz;
      } else if (blockedByWall && m.kind === 'spider' && canAggro) {
        m.vy = 4.2;
      } else if (blockedByWall) {
        const canStepUp =
          !isBlockSolid(world.getBlock(Math.floor(nx), Math.floor(m.y + 1.2), Math.floor(nz))) &&
          !isBlockSolid(world.getBlock(Math.floor(nx), Math.floor(m.y + 2.1), Math.floor(nz)));
        if (canStepUp && Math.abs(m.vy) < 0.5) {
          m.vy = 8.4;
        } else {
          m.wanderYaw += Math.PI * 0.72;
          m.panicYaw += Math.PI * 0.65;
          m.vx = 0;
          m.vz = 0;
        }
      } else {
        m.wanderYaw += Math.PI * 0.85;
        m.panicYaw += Math.PI * 0.85;
        m.strafeSign = -m.strafeSign;
        m.vx *= -0.25;
        m.vz *= -0.25;
      }

      const ny = m.y + m.vy * dt;
      if (!isHovering && m.vy <= 0 && isBlockSolid(world.getBlock(Math.floor(m.x), Math.floor(ny), Math.floor(m.z)))) {
        m.y = Math.floor(ny) + 1;
        m.vy = 0;
      } else {
        m.y = Math.max(2, Math.min(44, ny));
      }

      this.syncMobVisuals(m, dt, playerX, playerY, playerZ, distSq, distToPlayer, isHovering);
    }

    // Execute ALL active mob physics, herd separation & hazard collisions in ONE compiled Rust WASM batch call!
    if (rustMobInputs.length > 0) {
      stepMobsBatchInRust(rustMobInputs, dt, playerY);
      for (let ri = 0; ri < rustMobEntries.length; ri++) {
        const entry = rustMobEntries[ri];
        const m = entry.mob;
        const out = rustMobInputs[ri];
        m.x = out.x;
        m.y = out.y;
        m.z = out.z;
        m.vx = out.vx;
        m.vy = out.vy;
        m.vz = out.vz;
        m.wanderYaw = out.wanderYaw;
        m.panicYaw = out.panicYaw;
        m.strafeSign = out.strafeSign;
        this.syncMobVisuals(m, dt, playerX, playerY, playerZ, entry.distSq, entry.distToPlayer, entry.isHovering);
      }
    }

    return result;
  }

