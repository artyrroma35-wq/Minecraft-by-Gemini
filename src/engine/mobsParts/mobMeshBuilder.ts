import type { MobKind } from '../mobs';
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
export { BOX_GEO_CACHE, EMISSIVE_MAT_CACHE, OVERWORLD_HOSTILE_POOL, PART_MAT_CACHE, SKIN_TEX_CACHE, TINT_BURN, TINT_HIT, TINT_NONE, TINT_TELEGRAPH, createPart, getContactShadowResources, getSharedBoxGeo, getSharedEmissiveMat, getTintOverlayMat, sharedBurnFlashMat, sharedHitFlashMat, sharedShadowGeo, sharedShadowMat, sharedTelegraphMat } from './mobMeshHelpers';
import { BOX_GEO_CACHE, EMISSIVE_MAT_CACHE, OVERWORLD_HOSTILE_POOL, PART_MAT_CACHE, SKIN_TEX_CACHE, TINT_BURN, TINT_HIT, TINT_NONE, TINT_TELEGRAPH, createPart, getContactShadowResources, getSharedBoxGeo, getSharedEmissiveMat, getTintOverlayMat, sharedBurnFlashMat, sharedHitFlashMat, sharedShadowGeo, sharedShadowMat, sharedTelegraphMat } from './mobMeshHelpers';

export function buildMobMesh(kind: MobKind, variantIdx = 0): {
  group: THREE.Group;
  bodyRoot: THREE.Group;
  headPivot: THREE.Group;
  torsoMesh: THREE.Mesh;
  collarMesh?: THREE.Mesh;
  saddleMesh?: THREE.Group;
  legs: THREE.Object3D[];
  arms: THREE.Object3D[];
  bodyMeshes: THREE.Mesh[];
  shadowDisc: THREE.Mesh;
} {
  const group = new THREE.Group();
  const bodyRoot = new THREE.Group();
  group.add(bodyRoot);
  const headPivot = new THREE.Group();
  bodyRoot.add(headPivot);

  const legs: THREE.Object3D[] = [];
  const arms: THREE.Object3D[] = [];
  const bodyMeshes: THREE.Mesh[] = [];
  let torsoMesh!: THREE.Mesh;
  let collarMesh: THREE.Mesh | undefined;
  let saddleMesh: THREE.Group | undefined;

  const register = (m: THREE.Mesh, parent: THREE.Object3D = bodyRoot) => {
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    bodyMeshes.push(m);
    return m;
  };

  if (kind === 'pig' || kind === 'sheep' || kind === 'cow') {
    const bodyColor = kind === 'pig' ? 0xf09da8 : kind === 'sheep' ? 0xf2f0eb : 0x563d2d;
    const headColor = kind === 'pig' ? 0xf4a8b2 : kind === 'sheep' ? 0xd9c2ad : 0x483123;
    const legColor = kind === 'pig' ? 0xe48e99 : kind === 'sheep' ? 0xcab39d : 0x3b281c;
    const bodyY = kind === 'pig' ? 0.56 : 0.72;
    const legH = kind === 'pig' ? 0.36 : 0.5;
    const bodyH = kind === 'pig' ? 0.44 : 0.52;
    const bodyW = kind === 'sheep' ? 0.68 : 0.56;
    const bodyL = 0.96;

    const bodyStyle: PixelSkinStyle = kind === 'sheep' ? 'wool' : kind === 'cow' ? 'hide' : 'mottled';
    const headStyle: PixelSkinStyle = kind === 'cow' ? 'hide' : 'mottled';

    const body = register(createPart(bodyW, bodyH, bodyL, bodyColor, kind === 'sheep' ? 0.95 : 0.82, bodyStyle, 11));
    body.position.set(0, bodyY, 0);
    torsoMesh = body;

    if (kind === 'cow') {
      const patch1 = register(createPart(bodyW + 0.02, 0.24, 0.32, 0xeae6df, 0.86, 'hide', 12), body);
      patch1.position.set(0, 0.05, 0.14);
      const patch2 = register(createPart(bodyW + 0.02, 0.18, 0.26, 0xeae6df, 0.86, 'hide', 13), body);
      patch2.position.set(0, -0.04, -0.24);
    }

    headPivot.position.set(0, bodyY + 0.16, 0.44);
    const head = register(createPart(0.46, 0.44, 0.46, headColor, 0.8, headStyle, 14), headPivot);
    head.position.set(0, 0, 0.14);

    if (kind === 'pig') {
      const snout = register(createPart(0.24, 0.16, 0.12, 0xf7b9c2, 0.68, 'mottled', 15), headPivot);
      snout.position.set(0, -0.08, 0.4);
    } else if (kind === 'cow') {
      const hornL = register(createPart(0.08, 0.18, 0.08, 0xd8cfc0, 0.52, 'bone', 16), headPivot);
      hornL.position.set(-0.24, 0.26, 0.12);
      const hornR = register(createPart(0.08, 0.18, 0.08, 0xd8cfc0, 0.52, 'bone', 16), headPivot);
      hornR.position.set(0.24, 0.26, 0.12);
    } else {
      const woolCap = register(createPart(0.5, 0.14, 0.5, 0xf5f4f0, 0.95, 'wool', 17), headPivot);
      woolCap.position.set(0, 0.24, 0.12);
    }

    const eyeL = register(createPart(0.08, 0.08, 0.05, 0x1a1a1a, 0.2), headPivot);
    eyeL.position.set(-0.14, 0.06, 0.37);
    const eyeR = register(createPart(0.08, 0.08, 0.05, 0x1a1a1a, 0.2), headPivot);
    eyeR.position.set(0.14, 0.06, 0.37);

    const legOffsets = [
      [-0.18, legH, 0.32],
      [0.18, legH, 0.32],
      [-0.18, legH, -0.32],
      [0.18, legH, -0.32],
    ];
    for (const [lx, ly, lz] of legOffsets) {
      const pivot = new THREE.Group();
      pivot.position.set(lx, ly, lz);
      const legMesh = register(createPart(0.18, legH, 0.18, legColor, 0.86, headStyle, 18), pivot);
      legMesh.position.y = -legH / 2;
      bodyRoot.add(pivot);
      legs.push(pivot);
    }
  } else if (kind === 'chicken') {
    const body = register(createPart(0.42, 0.38, 0.52, 0xf5f4ef, 0.86, 'wool', 41));
    body.position.set(0, 0.42, 0);
    torsoMesh = body;

    headPivot.position.set(0, 0.62, 0.24);
    const head = register(createPart(0.26, 0.32, 0.26, 0xfafaf7, 0.82, 'wool', 42), headPivot);
    head.position.set(0, 0.12, 0.04);

    const beak = register(createPart(0.18, 0.09, 0.14, 0xe8a825, 0.6), headPivot);
    beak.position.set(0, 0.1, 0.2);
    const wattle = register(createPart(0.1, 0.1, 0.08, 0xd62828, 0.55), headPivot);
    wattle.position.set(0, 0.01, 0.18);

    const eyeL = register(createPart(0.05, 0.05, 0.04, 0x181818, 0.2), headPivot);
    eyeL.position.set(-0.12, 0.16, 0.14);
    const eyeR = register(createPart(0.05, 0.05, 0.04, 0x181818, 0.2), headPivot);
    eyeR.position.set(0.12, 0.16, 0.14);

    // Flapping wings stored in arms[]
    for (const sx of [-0.25, 0.25]) {
      const wingPivot = new THREE.Group();
      wingPivot.position.set(sx, 0.52, 0);
      const wing = register(createPart(0.08, 0.24, 0.38, 0xe6e4dc, 0.88, 'wool', 43), wingPivot);
      wing.position.y = -0.1;
      bodyRoot.add(wingPivot);
      arms.push(wingPivot);
    }

    // 2 slender yellow legs
    for (const sx of [-0.11, 0.11]) {
      const pivot = new THREE.Group();
      pivot.position.set(sx, 0.24, 0);
      const legMesh = register(createPart(0.07, 0.24, 0.07, 0xe0a626, 0.72), pivot);
      legMesh.position.y = -0.12;
      bodyRoot.add(pivot);
      legs.push(pivot);
    }
  } else if (kind === 'wolf') {
    const body = register(createPart(0.42, 0.38, 0.84, 0xc9c7c0, 0.88, 'wool', 51));
    body.position.set(0, 0.52, 0);
    torsoMesh = body;

    // Red tame collar (hidden until tamed with Bone!)
    const collar = register(createPart(0.46, 0.12, 0.16, 0xd92b2b, 0.55));
    collar.position.set(0, 0.56, 0.34);
    collar.visible = false;
    collarMesh = collar;

    const tail = register(createPart(0.14, 0.14, 0.42, 0xb8b5ad, 0.88, 'wool', 52), body);
    tail.position.set(0, 0.06, -0.52);
    tail.rotation.x = 0.45;

    headPivot.position.set(0, 0.62, 0.4);
    const head = register(createPart(0.38, 0.36, 0.38, 0xd4d2cb, 0.84, 'wool', 53), headPivot);
    head.position.set(0, 0.02, 0.12);
    const snout = register(createPart(0.2, 0.16, 0.22, 0xbdbab2, 0.78), headPivot);
    snout.position.set(0, -0.06, 0.36);
    const nose = register(createPart(0.08, 0.06, 0.05, 0x1a1a1a, 0.25), headPivot);
    nose.position.set(0, -0.02, 0.47);
    const earL = register(createPart(0.1, 0.16, 0.08, 0xb5b2aa, 0.85), headPivot);
    earL.position.set(-0.13, 0.24, 0.08);
    const earR = register(createPart(0.1, 0.16, 0.08, 0xb5b2aa, 0.85), headPivot);
    earR.position.set(0.13, 0.24, 0.08);
    const eyeL = register(createPart(0.07, 0.07, 0.04, 0x1f1f1f, 0.2), headPivot);
    eyeL.position.set(-0.11, 0.07, 0.32);
    const eyeR = register(createPart(0.07, 0.07, 0.04, 0x1f1f1f, 0.2), headPivot);
    eyeR.position.set(0.11, 0.07, 0.32);

    const legOffsets = [
      [-0.14, 0.36, 0.26],
      [0.14, 0.36, 0.26],
      [-0.14, 0.36, -0.28],
      [0.14, 0.36, -0.28],
    ];
    for (const [lx, ly, lz] of legOffsets) {
      const pivot = new THREE.Group();
      pivot.position.set(lx, ly, lz);
      const legMesh = register(createPart(0.12, 0.36, 0.12, 0xb8b5ad, 0.88, 'wool', 54), pivot);
      legMesh.position.y = -0.18;
      bodyRoot.add(pivot);
      legs.push(pivot);
    }
  } else if (kind === 'spider') {
    // Low wide dark arachnid with glowing red eyes + 8 articulated legs
    const abdomen = register(createPart(0.68, 0.42, 0.72, 0x262126, 0.88, 'hide', 61));
    abdomen.position.set(0, 0.42, -0.28);
    torsoMesh = abdomen;

    const thorax = register(createPart(0.46, 0.32, 0.36, 0x2f2930, 0.86, 'hide', 62));
    thorax.position.set(0, 0.38, 0.2);

    headPivot.position.set(0, 0.38, 0.42);
    const head = register(createPart(0.48, 0.38, 0.42, 0x2b252c, 0.84, 'hide', 63), headPivot);
    head.position.set(0, 0, 0.14);

    // Glowing crimson eyes (shared geometry & material)
    const spiderEyeMat = getSharedEmissiveMat(0xff2222, 0xcc1111, 0.9, 0.2);
    const spiderEyeGeo = getSharedBoxGeo(0.06, 0.06, 0.04);
    for (const [ex, ey] of [[-0.14, 0.06], [0.14, 0.06], [-0.06, 0.02], [0.06, 0.02]]) {
      const eye = new THREE.Mesh(spiderEyeGeo, spiderEyeMat);
      eye.position.set(ex, ey, 0.36);
      headPivot.add(eye);
      bodyMeshes.push(eye);
    }

    // 8 splayed spider legs (4 left, 4 right)
    const zPos = [0.22, 0.06, -0.1, -0.26];
    for (let i = 0; i < 4; i++) {
      for (const side of [-1, 1]) {
        const pivot = new THREE.Group();
        pivot.position.set(side * 0.26, 0.36, zPos[i]);
        pivot.rotation.z = side * -0.58;
        const legMesh = register(createPart(0.68, 0.09, 0.09, 0x211d22, 0.9), pivot);
        legMesh.position.x = side * 0.34;
        bodyRoot.add(pivot);
        legs.push(pivot);
      }
    }
  } else if (kind === 'creeper') {
    const body = register(createPart(0.52, 0.84, 0.34, 0x45a33b, 0.88, 'mottled', 21));
    body.position.set(0, 0.82, 0);
    torsoMesh = body;

    headPivot.position.set(0, 1.24, 0);
    const head = register(createPart(0.54, 0.54, 0.54, 0x52b846, 0.84, 'mottled', 22), headPivot);
    head.position.set(0, 0.27, 0);

    const eyeL = register(createPart(0.12, 0.12, 0.04, 0x111111, 0.25), headPivot);
    eyeL.position.set(-0.13, 0.34, 0.27);
    const eyeR = register(createPart(0.12, 0.12, 0.04, 0x111111, 0.25), headPivot);
    eyeR.position.set(0.13, 0.34, 0.27);
    const mouth = register(createPart(0.22, 0.16, 0.04, 0x111111, 0.25), headPivot);
    mouth.position.set(0, 0.16, 0.27);

    const legCoords = [
      [-0.16, 0.42, 0.2],
      [0.16, 0.42, 0.2],
      [-0.16, 0.42, -0.2],
      [0.16, 0.42, -0.2],
    ];
    for (const [lx, ly, lz] of legCoords) {
      const pivot = new THREE.Group();
      pivot.position.set(lx, ly, lz);
      const legMesh = register(createPart(0.22, 0.42, 0.22, 0x3b8f32, 0.9, 'mottled', 23), pivot);
      legMesh.position.y = -0.21;
      bodyRoot.add(pivot);
      legs.push(pivot);
    }
  } else {
    // Bipedal hostile mobs: Zombie & Skeleton
    const isSkel = kind === 'skeleton';
    const skin = isSkel ? 0xd8d6cc : 0x4c7c3e;
    const shirt = isSkel ? 0xcac8be : 0x2f8394;
    const pants = isSkel ? 0xc2c0b6 : 0x3b4880;
    const limbW = isSkel ? 0.14 : 0.22;

    const torso = register(createPart(0.5, 0.72, 0.28, shirt, 0.85, isSkel ? 'bone' : 'cloth', 31));
    torso.position.set(0, 1.08, 0);
    torsoMesh = torso;

    headPivot.position.set(0, 1.44, 0);
    const head = register(createPart(0.48, 0.48, 0.48, skin, 0.8, isSkel ? 'bone' : 'mottled', 32), headPivot);
    head.position.set(0, 0.24, 0);

    const eyeL = register(createPart(0.1, 0.07, 0.04, isSkel ? 0x1a1a1a : 0x182b12, 0.2), headPivot);
    eyeL.position.set(-0.11, 0.28, 0.24);
    const eyeR = register(createPart(0.1, 0.07, 0.04, isSkel ? 0x1a1a1a : 0x182b12, 0.2), headPivot);
    eyeR.position.set(0.11, 0.28, 0.24);

    for (const sx of [-0.14, 0.14]) {
      const pivot = new THREE.Group();
      pivot.position.set(sx, 0.72, 0);
      const legMesh = register(createPart(limbW, 0.72, limbW, pants, 0.88, isSkel ? 'bone' : 'cloth', 33), pivot);
      legMesh.position.y = -0.36;
      bodyRoot.add(pivot);
      legs.push(pivot);
    }

    for (const sx of [-0.36, 0.36]) {
      const pivot = new THREE.Group();
      pivot.position.set(sx, 1.36, 0);
      pivot.rotation.x = isSkel ? -Math.PI * 0.32 : -Math.PI * 0.44;
      const armMesh = register(createPart(limbW, 0.68, limbW, skin, 0.82, isSkel ? 'bone' : 'mottled', 34), pivot);
      armMesh.position.y = -0.32;
      bodyRoot.add(pivot);
      arms.push(pivot);
    }
  }

  if (kind === 'villager') {
    // Clear placeholder parts added by default branch and build Village Trader NPC
    bodyRoot.clear();
    bodyRoot.add(headPivot);
    headPivot.clear();
    legs.length = 0;
    arms.length = 0;
    bodyMeshes.length = 0;

    // Emerald-trimmed merchant robe
    const robe = register(createPart(0.56, 0.92, 0.36, 0x2f6b47, 0.84, 'cloth', 71));
    robe.position.set(0, 0.92, 0);
    torsoMesh = robe;
    const sash = register(createPart(0.58, 0.14, 0.38, 0xd4a438, 0.52), robe);
    sash.position.set(0, -0.05, 0);

    // Tall iconic villager head + nose + emerald eyes
    headPivot.position.set(0, 1.4, 0);
    const head = register(createPart(0.46, 0.56, 0.46, 0xd29c76, 0.78, 'mottled', 72), headPivot);
    head.position.set(0, 0.28, 0);
    const brow = register(createPart(0.48, 0.08, 0.08, 0x4d3423, 0.8), headPivot);
    brow.position.set(0, 0.38, 0.23);
    const nose = register(createPart(0.12, 0.22, 0.16, 0xc48b66, 0.78), headPivot);
    nose.position.set(0, 0.18, 0.28);
    const eyeL = register(createPart(0.08, 0.07, 0.04, 0x16a34a, 0.2), headPivot);
    eyeL.position.set(-0.11, 0.31, 0.23);
    const eyeR = register(createPart(0.08, 0.07, 0.04, 0x16a34a, 0.2), headPivot);
    eyeR.position.set(0.11, 0.31, 0.23);
    const hat = register(createPart(0.54, 0.12, 0.54, 0x7c5128, 0.86, 'leather', 73), headPivot);
    hat.position.set(0, 0.58, 0);

    // Legs & folded trader sleeves
    for (const sx of [-0.14, 0.14]) {
      const pivot = new THREE.Group();
      pivot.position.set(sx, 0.48, 0);
      const legMesh = register(createPart(0.2, 0.48, 0.22, 0x4a3322, 0.9, 'cloth', 74), pivot);
      legMesh.position.y = -0.24;
      bodyRoot.add(pivot);
      legs.push(pivot);
    }
    for (const sx of [-0.34, 0.34]) {
      const pivot = new THREE.Group();
      pivot.position.set(sx, 1.24, 0.06);
      pivot.rotation.x = -0.68;
      const armMesh = register(createPart(0.18, 0.52, 0.18, 0x3b7d55, 0.84, 'cloth', 75), pivot);
      armMesh.position.y = -0.24;
      bodyRoot.add(pivot);
      arms.push(pivot);
    }
  } else if (kind === 'blaze') {
    bodyRoot.clear();
    bodyRoot.add(headPivot);
    headPivot.clear();
    legs.length = 0;
    arms.length = 0;
    bodyMeshes.length = 0;

    // Glowing fiery core column (shared geometry & material)
    const coreMat = getSharedEmissiveMat(0xffb326, 0xff6a00, 0.75, 0.3);
    const core = new THREE.Mesh(getSharedBoxGeo(0.26, 0.85, 0.26), coreMat);
    core.position.set(0, 1.05, 0);
    bodyRoot.add(core);
    bodyMeshes.push(core);
    torsoMesh = core;

    headPivot.position.set(0, 1.56, 0);
    const head = register(createPart(0.46, 0.46, 0.46, 0xf5a623, 0.4, 'mottled', 81), headPivot);
    head.position.set(0, 0.22, 0);
    const eyeL = register(createPart(0.1, 0.08, 0.04, 0xfff8b5, 0.1), headPivot);
    eyeL.position.set(-0.11, 0.24, 0.24);
    const eyeR = register(createPart(0.1, 0.08, 0.04, 0xfff8b5, 0.1), headPivot);
    eyeR.position.set(0.11, 0.24, 0.24);

    // 2 counter-rotating rings of fiery Blaze Rods stored in arms[]
    const rodMat = getSharedEmissiveMat(0xffcf33, 0xe66400, 0.8, 0.28);
    const rodGeo = getSharedBoxGeo(0.11, 0.52, 0.11);
    for (let ringIdx = 0; ringIdx < 2; ringIdx++) {
      const ring = new THREE.Group();
      ring.position.set(0, ringIdx === 0 ? 1.28 : 0.78, 0);
      const radius = ringIdx === 0 ? 0.56 : 0.38;
      for (let r = 0; r < 4; r++) {
        const ang = (r / 4) * Math.PI * 2;
        const rod = new THREE.Mesh(rodGeo, rodMat);
        rod.position.set(Math.cos(ang) * radius, 0, Math.sin(ang) * radius);
        ring.add(rod);
        bodyMeshes.push(rod);
      }
      bodyRoot.add(ring);
      arms.push(ring);
    }
  } else if (kind === 'wither_boss') {
    bodyRoot.clear();
    bodyRoot.add(headPivot);
    headPivot.clear();
    legs.length = 0;
    arms.length = 0;
    bodyMeshes.length = 0;

    // Towering obsidian-armored 3-headed Nether Guardian Titan
    const spine = register(createPart(0.34, 1.35, 0.3, 0x1c1824, 0.45, 'bone', 91));
    spine.position.set(0, 1.35, 0);
    torsoMesh = spine;

    const shoulders = register(createPart(1.68, 0.28, 0.34, 0x261f33, 0.4, 'bone', 92));
    shoulders.position.set(0, 1.92, 0);

    // Glowing crimson rib-cage plates
    for (let r = 0; r < 3; r++) {
      const rib = register(createPart(0.95 - r * 0.16, 0.14, 0.4, 0x3b2c4d, 0.38), spine);
      rib.position.set(0, 0.32 - r * 0.28, 0);
    }

    // Center boss skull + golden Nether crown
    headPivot.position.set(0, 2.15, 0);
    const mainSkull = register(createPart(0.62, 0.62, 0.62, 0x1e1928, 0.42, 'bone', 93), headPivot);
    mainSkull.position.set(0, 0.3, 0);
    const crown = register(createPart(0.68, 0.16, 0.68, 0xf5b82e, 0.24), headPivot);
    crown.position.set(0, 0.66, 0);
    // Side skulls
    const sEyeMat = getSharedEmissiveMat(0xff3b3b, 0xff1e1e, 1.2, 0.2);
    const sEyeGeo = getSharedBoxGeo(0.26, 0.08, 0.05);
    for (const sx of [-0.74, 0.74]) {
      const sideSkull = register(createPart(0.46, 0.46, 0.46, 0x241d30, 0.45, 'bone', 94), headPivot);
      sideSkull.position.set(sx, 0.12, 0.04);
      const se = new THREE.Mesh(sEyeGeo, sEyeMat);
      se.position.set(sx, 0.14, 0.28);
      headPivot.add(se);
      bodyMeshes.push(se);
    }
    // Glowing crimson eyes on center skull
    const mainEyeMat = getSharedEmissiveMat(0xff5252, 0xff1e1e, 1.4, 0.2);
    const mainEyeGeo = getSharedBoxGeo(0.14, 0.1, 0.05);
    for (const ex of [-0.15, 0.15]) {
      const eye = new THREE.Mesh(mainEyeGeo, mainEyeMat);
      eye.position.set(ex, 0.36, 0.32);
      headPivot.add(eye);
      bodyMeshes.push(eye);
    }

    // Orbiting obsidian shield shards in arms[]
    const shieldRing = new THREE.Group();
    shieldRing.position.set(0, 1.35, 0);
    for (let s = 0; s < 4; s++) {
      const ang = (s / 4) * Math.PI * 2;
      const shard = register(createPart(0.18, 0.62, 0.18, 0x7e22ce, 0.28), shieldRing);
      shard.position.set(Math.cos(ang) * 1.05, 0, Math.sin(ang) * 1.05);
    }
    bodyRoot.add(shieldRing);
    arms.push(shieldRing);
  } else if (kind === 'horse') {
    bodyRoot.clear();
    bodyRoot.add(headPivot);
    headPivot.clear();
    legs.length = 0;
    arms.length = 0;
    bodyMeshes.length = 0;

    // 4 distinct natural horse coat palettes (Chestnut, Palomino Cream, Dark Bay, Dappled White)
    const coats: Array<{ body: number; mane: number; hoof: number; blaze: number }> = [
      { body: 0x8f4c28, mane: 0x2e190d, hoof: 0x291c14, blaze: 0xf4eee4 },
      { body: 0xd6b47a, mane: 0xf2e7ce, hoof: 0x543c26, blaze: 0xffffff },
      { body: 0x4b2c1a, mane: 0x1a100a, hoof: 0x1e1612, blaze: 0xe6dccb },
      { body: 0xe5e3dc, mane: 0xc2beb5, hoof: 0x4f4b45, blaze: 0xffffff },
    ];
    const coat = coats[Math.abs(variantIdx) % coats.length];

    // Muscular barrel torso
    const body = register(createPart(0.68, 0.64, 1.48, coat.body, 0.82, 'hide', 96));
    body.position.set(0, 1.08, 0);
    torsoMesh = body;

    // Flowing dark tail angled behind rump
    const tail = register(createPart(0.16, 0.54, 0.16, coat.mane, 0.88, 'hair', 97), body);
    tail.position.set(0, 0.04, -0.78);
    tail.rotation.x = 0.36;

    // Articulated neck + long equine head + muzzle + ears + mane
    headPivot.position.set(0, 1.24, 0.64);
    const neck = register(createPart(0.32, 0.72, 0.36, coat.body, 0.82, 'hide', 98), headPivot);
    neck.position.set(0, 0.28, 0.12);
    neck.rotation.x = 0.44;

    const mane = register(createPart(0.12, 0.68, 0.12, coat.mane, 0.9, 'hair', 99), headPivot);
    mane.position.set(0, 0.34, -0.05);
    mane.rotation.x = 0.44;

    const skull = register(createPart(0.36, 0.34, 0.46, coat.body, 0.8, 'hide', 100), headPivot);
    skull.position.set(0, 0.6, 0.3);
    const muzzle = register(createPart(0.28, 0.24, 0.34, coat.body, 0.82, 'hide', 101), headPivot);
    muzzle.position.set(0, 0.52, 0.64);
    const blaze = register(createPart(0.1, 0.22, 0.04, coat.blaze, 0.75), headPivot);
    blaze.position.set(0, 0.62, 0.54);

    // Pointed ears
    const earL = register(createPart(0.08, 0.18, 0.08, coat.body, 0.85), headPivot);
    earL.position.set(-0.13, 0.84, 0.18);
    const earR = register(createPart(0.08, 0.18, 0.08, coat.body, 0.85), headPivot);
    earR.position.set(0.13, 0.84, 0.18);

    // Expressive dark eyes
    const eyeL = register(createPart(0.05, 0.09, 0.09, 0x161616, 0.2), headPivot);
    eyeL.position.set(-0.18, 0.64, 0.38);
    const eyeR = register(createPart(0.05, 0.09, 0.09, 0x161616, 0.2), headPivot);
    eyeR.position.set(0.18, 0.64, 0.38);

    // Toggleable Leather Saddle + Stirrups (shown when tamed/saddled)
    const saddleGroup = new THREE.Group();
    const saddleSeat = register(createPart(0.74, 0.14, 0.62, 0x7c3e1d, 0.72, 'leather', 102), saddleGroup);
    saddleSeat.position.set(0, 1.42, -0.02);
    const saddleBack = register(createPart(0.72, 0.14, 0.14, 0x5c2c12, 0.75), saddleGroup);
    saddleBack.position.set(0, 1.5, -0.26);
    for (const sx of [-0.38, 0.38]) {
      const strap = register(createPart(0.05, 0.42, 0.08, 0x4d2510, 0.78), saddleGroup);
      strap.position.set(sx, 1.18, 0.04);
      const stirrup = register(createPart(0.07, 0.1, 0.12, 0xcbd5e1, 0.3), saddleGroup);
      stirrup.position.set(sx, 0.94, 0.04);
    }
    saddleGroup.visible = false;
    bodyRoot.add(saddleGroup);
    saddleMesh = saddleGroup;

    // 4 tall galloping legs with dark hooves
    const legOffsets = [
      [-0.22, 0.84, 0.54],
      [0.22, 0.84, 0.54],
      [-0.22, 0.84, -0.54],
      [0.22, 0.84, -0.54],
    ];
    for (const [lx, ly, lz] of legOffsets) {
      const pivot = new THREE.Group();
      pivot.position.set(lx, ly, lz);
      const upperLeg = register(createPart(0.18, 0.68, 0.18, coat.body, 0.84, 'hide', 103), pivot);
      upperLeg.position.y = -0.34;
      const hoof = register(createPart(0.19, 0.16, 0.2, coat.hoof, 0.65), pivot);
      hoof.position.y = -0.76;
      bodyRoot.add(pivot);
      legs.push(pivot);
    }
  } else if (kind === 'enderman') {
    bodyRoot.clear();
    bodyRoot.add(headPivot);
    headPivot.clear();
    legs.length = 0;
    arms.length = 0;
    bodyMeshes.length = 0;

    // Towering 2.85-block Enderman: jet-black void-scaled torso, long slender limbs, glowing magenta eyes
    const torso = register(createPart(0.46, 0.72, 0.24, 0x14121c, 0.72, 'scales', 111));
    torso.position.set(0, 1.82, 0);
    torsoMesh = torso;

    headPivot.position.set(0, 2.22, 0);
    const head = register(createPart(0.48, 0.48, 0.48, 0x181522, 0.68, 'scales', 112), headPivot);
    head.position.set(0, 0.24, 0);

    // Glowing purple/magenta Enderman eyes (shared emissive material & geo!)
    const eyeMat = getSharedEmissiveMat(0xf5d0fe, 0xd946ef, 2.1, 0.15);
    const eyeGeo = getSharedBoxGeo(0.14, 0.06, 0.05);
    const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
    eyeL.position.set(-0.12, 0.24, 0.24);
    headPivot.add(eyeL);
    bodyMeshes.push(eyeL);

    const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
    eyeR.position.set(0.12, 0.24, 0.24);
    headPivot.add(eyeR);
    bodyMeshes.push(eyeR);

    // Long slender legs (1.46 blocks tall!)
    for (const sx of [-0.13, 0.13]) {
      const pivot = new THREE.Group();
      pivot.position.set(sx, 1.46, 0);
      const legMesh = register(createPart(0.12, 1.46, 0.12, 0x100e17, 0.78), pivot);
      legMesh.position.y = -0.73;
      bodyRoot.add(pivot);
      legs.push(pivot);
    }

    // Long slender arms (1.44 blocks long!)
    for (const sx of [-0.31, 0.31]) {
      const pivot = new THREE.Group();
      pivot.position.set(sx, 2.12, 0);
      const armMesh = register(createPart(0.11, 1.44, 0.11, 0x12101a, 0.78), pivot);
      armMesh.position.y = -0.7;
      bodyRoot.add(pivot);
      arms.push(pivot);
    }
  } else if (kind === 'warden') {
    bodyRoot.clear();
    bodyRoot.add(headPivot);
    headPivot.clear();
    legs.length = 0;
    arms.length = 0;
    bodyMeshes.length = 0;

    // Towering 2.9m Deep Dark Warden with glowing cyan soul-rib chest & acoustic sculk tendrils
    const torso = register(createPart(0.92, 1.18, 0.54, 0x0b2029, 0.72, 'scales', 121));
    torso.position.set(0, 1.48, 0);
    torsoMesh = torso;

    const heartMat = getSharedEmissiveMat(0x2dd4bf, 0x06b6d4, 1.6, 0.25);
    const heartCore = new THREE.Mesh(getSharedBoxGeo(0.54, 0.44, 0.56), heartMat);
    heartCore.position.set(0, 1.52, 0.01);
    bodyRoot.add(heartCore);
    bodyMeshes.push(heartCore);

    headPivot.position.set(0, 2.1, 0);
    const head = register(createPart(0.76, 0.68, 0.62, 0x112b36, 0.75, 'scales', 122), headPivot);
    head.position.set(0, 0.34, 0);
    const mouth = register(createPart(0.42, 0.18, 0.06, 0x041118, 0.4), headPivot);
    mouth.position.set(0, 0.2, 0.31);

    // Acoustic glowing sculk horns on both sides of head
    const hornMat = getSharedEmissiveMat(0x22d3ee, 0x0891b2, 1.35, 0.3);
    const hornGeo = getSharedBoxGeo(0.14, 0.52, 0.16);
    for (const sx of [-0.46, 0.46]) {
      const horn = new THREE.Mesh(hornGeo, hornMat);
      horn.position.set(sx, 0.62, 0);
      horn.rotation.z = sx < 0 ? 0.38 : -0.38;
      headPivot.add(horn);
      bodyMeshes.push(horn);
    }

    for (const sx of [-0.26, 0.26]) {
      const pivot = new THREE.Group();
      pivot.position.set(sx, 0.9, 0);
      const legMesh = register(createPart(0.32, 0.9, 0.34, 0x091820, 0.8), pivot);
      legMesh.position.y = -0.45;
      bodyRoot.add(pivot);
      legs.push(pivot);
    }
    for (const sx of [-0.64, 0.64]) {
      const pivot = new THREE.Group();
      pivot.position.set(sx, 2.02, 0);
      const armMesh = register(createPart(0.34, 1.24, 0.36, 0x0e2732, 0.76, 'scales', 123), pivot);
      armMesh.position.y = -0.58;
      bodyRoot.add(pivot);
      arms.push(pivot);
    }
  } else if (kind === 'dolphin') {
    bodyRoot.clear();
    bodyRoot.add(headPivot);
    headPivot.clear();
    legs.length = 0;
    arms.length = 0;
    bodyMeshes.length = 0;

    const body = register(createPart(0.48, 0.42, 1.05, 0x6b9ac4, 0.45, 'mottled', 131));
    body.position.set(0, 0.65, 0);
    torsoMesh = body;
    const belly = register(createPart(0.42, 0.16, 0.94, 0xdbeafe, 0.45), body);
    belly.position.set(0, -0.15, 0);
    const dorsal = register(createPart(0.08, 0.26, 0.28, 0x527fa8, 0.5), body);
    dorsal.position.set(0, 0.28, -0.04);
    dorsal.rotation.x = -0.35;

    headPivot.position.set(0, 0.66, 0.54);
    const head = register(createPart(0.42, 0.36, 0.38, 0x71a1cb, 0.45), headPivot);
    head.position.set(0, 0, 0.15);
    const nose = register(createPart(0.18, 0.14, 0.28, 0x5c8ab3, 0.45), headPivot);
    nose.position.set(0, -0.06, 0.44);

    // Side flippers + tail fluke
    const tailPivot = new THREE.Group();
    tailPivot.position.set(0, 0.64, -0.56);
    const tailStem = register(createPart(0.24, 0.2, 0.46, 0x5d8cb5, 0.45), tailPivot);
    tailStem.position.set(0, 0, -0.22);
    const fluke = register(createPart(0.68, 0.08, 0.26, 0x4b779e, 0.45), tailPivot);
    fluke.position.set(0, 0, -0.48);
    bodyRoot.add(tailPivot);
    legs.push(tailPivot);
    for (const sx of [-0.32, 0.32]) {
      const fin = register(createPart(0.28, 0.08, 0.22, 0x5c8ab3, 0.45), body);
      fin.position.set(sx, -0.08, 0.12);
      fin.rotation.z = sx < 0 ? 0.32 : -0.32;
    }
  } else if (kind === 'guardian') {
    bodyRoot.clear();
    bodyRoot.add(headPivot);
    headPivot.clear();
    legs.length = 0;
    arms.length = 0;
    bodyMeshes.length = 0;

    // Elder Guardian: large pale prismarine cube with glowing amber eye & spikes
    const cube = register(createPart(1.18, 1.18, 1.18, 0x9eb8b2, 0.55, 'scales', 141));
    cube.position.set(0, 1.1, 0);
    torsoMesh = cube;
    headPivot.position.set(0, 1.1, 0.6);

    const eyeMat = getSharedEmissiveMat(0xfef08a, 0xf59e0b, 1.5, 0.15);
    const eye = new THREE.Mesh(getSharedBoxGeo(0.36, 0.36, 0.08), eyeMat);
    eye.position.set(0, 0, 0.02);
    headPivot.add(eye);
    bodyMeshes.push(eye);

    // Prismarine spikes ring in arms[]
    const spikeRing = new THREE.Group();
    spikeRing.position.set(0, 1.1, 0);
    for (let s = 0; s < 6; s++) {
      const ang = (s / 6) * Math.PI * 2;
      const spike = register(createPart(0.14, 0.42, 0.14, 0x3b6e66, 0.5), spikeRing);
      spike.position.set(Math.cos(ang) * 0.72, Math.sin(ang) * 0.45, Math.sin(ang) * 0.55);
      spike.rotation.z = ang;
    }
    bodyRoot.add(spikeRing);
    arms.push(spikeRing);

    const tail = register(createPart(0.28, 0.28, 0.75, 0x7d9e98, 0.55), cube);
    tail.position.set(0, 0, -0.88);
  } else if (kind === 'piglin') {
    bodyRoot.clear();
    bodyRoot.add(headPivot);
    headPivot.clear();
    legs.length = 0;
    arms.length = 0;
    bodyMeshes.length = 0;

    const torso = register(createPart(0.52, 0.72, 0.3, 0x5c3728, 0.84, 'leather', 151));
    torso.position.set(0, 1.08, 0);
    torsoMesh = torso;
    const goldBelt = register(createPart(0.54, 0.12, 0.32, 0xeab308, 0.35), torso);
    goldBelt.position.set(0, -0.26, 0);

    headPivot.position.set(0, 1.46, 0);
    const head = register(createPart(0.52, 0.48, 0.48, 0xe49d88, 0.78, 'mottled', 152), headPivot);
    head.position.set(0, 0.24, 0);
    const snout = register(createPart(0.24, 0.18, 0.14, 0xd88875, 0.75), headPivot);
    snout.position.set(0, 0.16, 0.28);
    // White ivory tusks + floppy ears
    for (const sx of [-0.12, 0.12]) {
      const tusk = register(createPart(0.06, 0.12, 0.06, 0xf8fafc, 0.4), headPivot);
      tusk.position.set(sx, 0.14, 0.33);
    }
    for (const sx of [-0.31, 0.31]) {
      const ear = register(createPart(0.1, 0.24, 0.22, 0xd48673, 0.8), headPivot);
      ear.position.set(sx, 0.26, 0);
      ear.rotation.z = sx < 0 ? 0.35 : -0.35;
    }

    for (const sx of [-0.14, 0.14]) {
      const pivot = new THREE.Group();
      pivot.position.set(sx, 0.72, 0);
      const legMesh = register(createPart(0.22, 0.72, 0.22, 0x45281c, 0.88), pivot);
      legMesh.position.y = -0.36;
      bodyRoot.add(pivot);
      legs.push(pivot);
    }
    for (const sx of [-0.37, 0.37]) {
      const pivot = new THREE.Group();
      pivot.position.set(sx, 1.36, 0);
      const armMesh = register(createPart(0.2, 0.66, 0.2, 0xe09580, 0.82), pivot);
      armMesh.position.y = -0.32;
      bodyRoot.add(pivot);
      arms.push(pivot);
    }
  } else if (kind === 'pillager' || kind === 'evoker') {
    bodyRoot.clear();
    bodyRoot.add(headPivot);
    headPivot.clear();
    legs.length = 0;
    arms.length = 0;
    bodyMeshes.length = 0;

    const isEvoker = kind === 'evoker';
    const coatColor = isEvoker ? 0x1e2028 : 0x4b3b34;
    const trimColor = isEvoker ? 0xeab308 : 0x334155;

    const torso = register(createPart(0.56, 0.86, 0.34, coatColor, 0.84, 'cloth', isEvoker ? 161 : 165));
    torso.position.set(0, 1.0, 0);
    torsoMesh = torso;
    const trim = register(createPart(0.58, 0.14, 0.36, trimColor, 0.45), torso);
    trim.position.set(0, -0.34, 0);

    headPivot.position.set(0, 1.44, 0);
    const head = register(createPart(0.46, 0.54, 0.46, 0x949a9e, 0.82, 'mottled', 162), headPivot);
    head.position.set(0, 0.27, 0);
    const brow = register(createPart(0.48, 0.09, 0.08, 0x26292e, 0.85), headPivot);
    brow.position.set(0, 0.38, 0.23);
    const nose = register(createPart(0.12, 0.22, 0.16, 0x858b8f, 0.82), headPivot);
    nose.position.set(0, 0.18, 0.27);
    const eyeCol = isEvoker ? 0x22c55e : 0x0f172a;
    for (const sx of [-0.11, 0.11]) {
      const eye = register(createPart(0.08, 0.07, 0.04, eyeCol, 0.2), headPivot);
      eye.position.set(sx, 0.31, 0.24);
    }

    for (const sx of [-0.14, 0.14]) {
      const pivot = new THREE.Group();
      pivot.position.set(sx, 0.58, 0);
      const legMesh = register(createPart(0.2, 0.58, 0.22, 0x2d3238, 0.88), pivot);
      legMesh.position.y = -0.29;
      bodyRoot.add(pivot);
      legs.push(pivot);
    }
    for (const sx of [-0.36, 0.36]) {
      const pivot = new THREE.Group();
      pivot.position.set(sx, 1.32, 0);
      const armMesh = register(createPart(0.18, 0.62, 0.18, coatColor, 0.84), pivot);
      armMesh.position.y = -0.3;
      bodyRoot.add(pivot);
      arms.push(pivot);
    }
  } else if (kind === 'ravager') {
    bodyRoot.clear();
    bodyRoot.add(headPivot);
    headPivot.clear();
    legs.length = 0;
    arms.length = 0;
    bodyMeshes.length = 0;

    // Massive armored illager war-beast
    const body = register(createPart(1.18, 0.96, 1.68, 0x4b5157, 0.82, 'hide', 171));
    body.position.set(0, 1.24, 0);
    torsoMesh = body;
    const saddlePlate = register(createPart(1.24, 0.22, 0.92, 0x272a30, 0.62), body);
    saddlePlate.position.set(0, 0.42, 0.05);

    headPivot.position.set(0, 1.28, 0.92);
    const head = register(createPart(0.84, 0.82, 0.84, 0x626970, 0.8, 'hide', 172), headPivot);
    head.position.set(0, 0, 0.24);
    for (const sx of [-0.52, 0.52]) {
      const horn = register(createPart(0.18, 0.18, 0.62, 0xe5e0d4, 0.5, 'bone', 173), headPivot);
      horn.position.set(sx, 0.32, 0.32);
      horn.rotation.x = -0.45;
    }

    const legOffsets = [
      [-0.42, 0.84, 0.58],
      [0.42, 0.84, 0.58],
      [-0.42, 0.84, -0.58],
      [0.42, 0.84, -0.58],
    ];
    for (const [lx, ly, lz] of legOffsets) {
      const pivot = new THREE.Group();
      pivot.position.set(lx, ly, lz);
      const legMesh = register(createPart(0.32, 0.84, 0.32, 0x3b4046, 0.86), pivot);
      legMesh.position.y = -0.42;
      bodyRoot.add(pivot);
      legs.push(pivot);
    }
  }

  const { geo: shadowGeo, mat: shadowMat } = getContactShadowResources();
  const shadowDisc = new THREE.Mesh(shadowGeo, shadowMat);
  const shadowScale =
    kind === 'wither_boss' || kind === 'ravager'
      ? 1.9
      : kind === 'warden' || kind === 'guardian'
        ? 1.55
        : kind === 'horse'
          ? 1.38
          : kind === 'enderman'
            ? 0.72
            : kind === 'chicken'
              ? 0.65
              : kind === 'spider'
                ? 1.35
                : kind === 'pig' || kind === 'sheep' || kind === 'cow' || kind === 'dolphin'
                  ? 1.15
                  : 0.88;
  shadowDisc.scale.set(
    shadowScale,
    1,
    shadowScale * (kind === 'horse' || kind === 'ravager' ? 1.48 : kind === 'pig' || kind === 'sheep' || kind === 'cow' ? 1.25 : 1),
  );
  shadowDisc.position.y = 0.018;
  shadowDisc.renderOrder = 1;
  group.add(shadowDisc);

  return { group, bodyRoot, headPivot, torsoMesh, collarMesh, saddleMesh, legs, arms, bodyMeshes, shadowDisc };
}

