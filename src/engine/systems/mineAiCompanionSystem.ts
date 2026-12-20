/**
 * MineAI v1.0 3D Companion Entity System
 *
 * Composite articulated voxel-style companion (`THREE.Group`) with:
 * - Distinct silhouette parts (boots/legs, armored torso, glowing amber core, articulated arms,
 *   head with visor & antenna, hovering shoulder tool crystal)
 * - Varied roughness/metalness PBR materials, bottom-center grounded pivot
 * - Smooth movement using Rust V2.0 A* waypoints (`computeSafePathV20`) with cliff/lava avoidance
 * - Zero-GC per-frame scratch vectors and clean `dispose()` lifecycle
 */

import * as THREE from 'three/webgpu';
import { BlockId, isBlockSolid } from '../../game/blocks';
import { computeSafePathV20, V20_NAV, type V20PathPoint } from '../../game/fluidSimV2';
import type { CompanionMode } from '../../game/mineAiCompanion';

export interface CompanionHostAdapter {
  scene: THREE.Scene;
  getPlayerPosition(): THREE.Vector3;
  getBlock(x: number, y: number, z: number): BlockId;
  getGroundY(x: number, z: number, hintY: number): number;
}

export class MineAiCompanionSystem {
  private readonly host: CompanionHostAdapter;
  private root: THREE.Group | null = null;
  private leftLeg: THREE.Mesh | null = null;
  private rightLeg: THREE.Mesh | null = null;
  private leftArm: THREE.Mesh | null = null;
  private rightArm: THREE.Mesh | null = null;
  private headGroup: THREE.Group | null = null;
  private toolCrystal: THREE.Mesh | null = null;
  private coreMat: THREE.MeshStandardMaterial | null = null;

  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly materials: THREE.Material[] = [];

  private spawned = false;
  private mode: CompanionMode = 'idle';
  private waypoints: V20PathPoint[] = [];
  private repathCooldown = 0;
  private animTime = 0;
  private readonly pos = new THREE.Vector3(0, 20, 0);
  private readonly targetLook = new THREE.Vector3();

  constructor(host: CompanionHostAdapter) {
    this.host = host;
  }

  public isSpawned(): boolean {
    return this.spawned;
  }

  public getMode(): CompanionMode {
    return this.mode;
  }

  public getPosition(): { x: number; y: number; z: number } {
    return { x: this.pos.x, y: this.pos.y, z: this.pos.z };
  }

  public spawnNearPlayer(): void {
    const p = this.host.getPlayerPosition();
    const sx = p.x + 2.5;
    const sz = p.z + 2.5;
    const sy = this.host.getGroundY(sx, sz, p.y);
    this.pos.set(sx, sy, sz);

    if (!this.root) {
      this.buildRig();
    }
    if (this.root) {
      this.root.position.copy(this.pos);
      this.root.visible = true;
      if (!this.root.parent) {
        this.host.scene.add(this.root);
      }
    }
    this.spawned = true;
    this.mode = 'follow';
    this.waypoints = [];
    this.repathCooldown = 0;
    this.updateCoreColor();
  }

  public dismiss(): void {
    this.spawned = false;
    this.mode = 'idle';
    this.waypoints = [];
    if (this.root) {
      this.root.visible = false;
    }
  }

  public setMode(mode: CompanionMode): void {
    if (!this.spawned && mode !== 'idle') {
      this.spawnNearPlayer();
    }
    this.mode = mode;
    this.waypoints = [];
    this.repathCooldown = 0;
    this.updateCoreColor();
  }

  private updateCoreColor(): void {
    if (!this.coreMat) return;
    switch (this.mode) {
      case 'combat':
        this.coreMat.color.setHex(0xff6b57);
        this.coreMat.emissive.setHex(0xd93829);
        break;
      case 'build':
      case 'gather':
        this.coreMat.color.setHex(0xf5b942);
        this.coreMat.emissive.setHex(0xc98810);
        break;
      case 'explore':
        this.coreMat.color.setHex(0x4ade80);
        this.coreMat.emissive.setHex(0x16a34a);
        break;
      default:
        this.coreMat.color.setHex(0x60c5ff);
        this.coreMat.emissive.setHex(0x1d82c4);
        break;
    }
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.materials.push(m);
    return m;
  }

  private buildRig(): void {
    const root = new THREE.Group();
    root.name = 'MineAiCompanion';

    const armorMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x2a3140, roughness: 0.42, metalness: 0.65 }),
    );
    const trimMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0xc8ccd6, roughness: 0.25, metalness: 0.85 }),
    );
    const skinMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x161b24, roughness: 0.8, metalness: 0.15 }),
    );
    const coreMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x60c5ff,
        emissive: 0x1d82c4,
        emissiveIntensity: 0.9,
        roughness: 0.2,
        metalness: 0.2,
      }),
    );
    this.coreMat = coreMat;

    // Legs (bottom-center grounded at y=0)
    const legGeo = this.trackGeo(new THREE.BoxGeometry(0.22, 0.64, 0.24));
    const leftLeg = new THREE.Mesh(legGeo, armorMat);
    leftLeg.position.set(-0.14, 0.32, 0);
    leftLeg.castShadow = true;
    const rightLeg = new THREE.Mesh(legGeo, armorMat);
    rightLeg.position.set(0.14, 0.32, 0);
    rightLeg.castShadow = true;
    root.add(leftLeg, rightLeg);
    this.leftLeg = leftLeg;
    this.rightLeg = rightLeg;

    // Torso + chest trim + emissive AGI core
    const torsoGeo = this.trackGeo(new THREE.BoxGeometry(0.54, 0.68, 0.3));
    const torso = new THREE.Mesh(torsoGeo, armorMat);
    torso.position.set(0, 0.98, 0);
    torso.castShadow = true;
    root.add(torso);

    const shoulderGeo = this.trackGeo(new THREE.BoxGeometry(0.68, 0.14, 0.34));
    const shoulders = new THREE.Mesh(shoulderGeo, trimMat);
    shoulders.position.set(0, 1.26, 0);
    root.add(shoulders);

    const coreGeo = this.trackGeo(new THREE.BoxGeometry(0.18, 0.18, 0.33));
    const core = new THREE.Mesh(coreGeo, coreMat);
    core.position.set(0, 1.02, 0);
    root.add(core);

    // Arms
    const armGeo = this.trackGeo(new THREE.BoxGeometry(0.19, 0.6, 0.2));
    const leftArm = new THREE.Mesh(armGeo, skinMat);
    leftArm.position.set(-0.4, 0.96, 0);
    leftArm.castShadow = true;
    const rightArm = new THREE.Mesh(armGeo, skinMat);
    rightArm.position.set(0.4, 0.96, 0);
    rightArm.castShadow = true;
    root.add(leftArm, rightArm);
    this.leftArm = leftArm;
    this.rightArm = rightArm;

    // Head group with visor & comms antenna
    const headGroup = new THREE.Group();
    headGroup.position.set(0, 1.56, 0);
    const headGeo = this.trackGeo(new THREE.BoxGeometry(0.46, 0.44, 0.46));
    const head = new THREE.Mesh(headGeo, armorMat);
    head.castShadow = true;
    const visorGeo = this.trackGeo(new THREE.BoxGeometry(0.38, 0.14, 0.08));
    const visor = new THREE.Mesh(visorGeo, coreMat);
    visor.position.set(0, 0.02, 0.22);
    const antennaGeo = this.trackGeo(new THREE.BoxGeometry(0.05, 0.24, 0.05));
    const antenna = new THREE.Mesh(antennaGeo, trimMat);
    antenna.position.set(0.18, 0.34, -0.05);
    headGroup.add(head, visor, antenna);
    root.add(headGroup);
    this.headGroup = headGroup;

    // Hovering shoulder crystal/tool drone
    const crystalGeo = this.trackGeo(new THREE.OctahedronGeometry(0.16, 0));
    const toolCrystal = new THREE.Mesh(crystalGeo, coreMat);
    toolCrystal.position.set(0.68, 1.68, 0.12);
    root.add(toolCrystal);
    this.toolCrystal = toolCrystal;

    this.root = root;
  }

  public update(dt: number): void {
    if (!this.spawned || !this.root) return;
    const clampedDt = Math.min(0.1, Math.max(0.001, dt));
    this.animTime += clampedDt;

    const player = this.host.getPlayerPosition();
    const dxToP = player.x - this.pos.x;
    const dzToP = player.z - this.pos.z;
    const distToP = Math.hypot(dxToP, dzToP);

    // Teleport catch-up if player flew/teleported very far away
    if (distToP > 44) {
      const rx = player.x + 2.5;
      const rz = player.z + 2.5;
      this.pos.set(rx, this.host.getGroundY(rx, rz, player.y), rz);
      this.waypoints = [];
    }

    const shouldMove =
      this.mode === 'follow' || this.mode === 'combat' || this.mode === 'explore' || this.mode === 'gather';
    const followDist = this.mode === 'combat' ? 2.4 : 3.2;

    let moving = false;
    if (shouldMove && distToP > followDist) {
      this.repathCooldown -= clampedDt;
      if (this.repathCooldown <= 0 || this.waypoints.length === 0) {
        this.repathCooldown = 1.1;
        const goalX = player.x - (dxToP / Math.max(0.01, distToP)) * 2.2;
        const goalZ = player.z - (dzToP / Math.max(0.01, distToP)) * 2.2;
        const goalY = this.host.getGroundY(goalX, goalZ, player.y);
        const pathResult = computeSafePathV20(
          { x: this.pos.x, y: this.pos.y, z: this.pos.z },
          { x: goalX, y: goalY, z: goalZ },
          (wx, wy, wz) => {
            const bid = this.host.getBlock(wx, wy, wz);
            if (bid === BlockId.Lava) return V20_NAV.HAZARD;
            return isBlockSolid(bid) ? V20_NAV.SOLID : V20_NAV.OPEN;
          },
          512,
        );
        this.waypoints = pathResult.waypoints;
      }

      const nextWp = this.waypoints[0];
      if (nextWp) {
        const wx = nextWp.x - this.pos.x;
        const wz = nextWp.z - this.pos.z;
        const wDist = Math.hypot(wx, wz);
        if (wDist < 0.45) {
          this.waypoints.shift();
        } else {
          const speed = this.mode === 'combat' ? 5.2 : 4.2;
          const step = Math.min(wDist, speed * clampedDt);
          this.pos.x += (wx / wDist) * step;
          this.pos.z += (wz / wDist) * step;
          const targetY = this.host.getGroundY(this.pos.x, this.pos.z, this.pos.y);
          this.pos.y = THREE.MathUtils.damp(this.pos.y, targetY, 10, clampedDt);
          this.root.rotation.y = Math.atan2(wx, wz);
          moving = true;
        }
      }
    } else {
      // Smoothly face player when idle / building
      const targetYaw = Math.atan2(dxToP, dzToP);
      const diff = Math.atan2(Math.sin(targetYaw - this.root.rotation.y), Math.cos(targetYaw - this.root.rotation.y));
      this.root.rotation.y += diff * Math.min(1, clampedDt * 6);
    }

    this.root.position.copy(this.pos);

    // Limb & tool animations
    const swing = moving ? Math.sin(this.animTime * 9) * 0.55 : 0;
    const actionSwing =
      this.mode === 'build' || this.mode === 'gather' || this.mode === 'combat'
        ? Math.sin(this.animTime * 10) * 0.65 - 0.55
        : 0;
    if (this.leftLeg) this.leftLeg.rotation.x = swing;
    if (this.rightLeg) this.rightLeg.rotation.x = -swing;
    if (this.leftArm) this.leftArm.rotation.x = -swing * 0.7;
    if (this.rightArm) this.rightArm.rotation.x = actionSwing || swing * 0.7;
    if (this.headGroup) {
      this.targetLook.copy(player);
      this.headGroup.rotation.y = Math.sin(this.animTime * 1.1) * 0.12;
    }
    if (this.toolCrystal) {
      this.toolCrystal.position.y = 1.68 + Math.sin(this.animTime * 3.2) * 0.12;
      this.toolCrystal.rotation.y = this.animTime * 2.2;
      this.toolCrystal.rotation.z = Math.sin(this.animTime * 1.7) * 0.25;
    }
  }

  public dispose(): void {
    if (this.root && this.root.parent) {
      this.root.parent.remove(this.root);
    }
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    this.geometries.length = 0;
    this.materials.length = 0;
    this.root = null;
    this.coreMat = null;
    this.spawned = false;
  }
}
