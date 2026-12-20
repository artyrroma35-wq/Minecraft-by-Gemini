import * as THREE from 'three/webgpu';
import { Timestamp } from 'firebase/firestore';
import {
  BlockDelta,
  ChatMessage,
  RemotePlayerState,
} from '../../game/multiplayerProtocol';

export interface CloudRoomSummary {
  roomId: string;
  seed: string;
  hostName: string;
  hostUid: string;
  isPublic: boolean;
  updatedAtMs: number;
}

export interface CloudRoomPageCursor {
  updatedAt: Timestamp;
  docId: string;
}

export interface CloudRoomPageResult {
  items: CloudRoomSummary[];
  nextCursor: CloudRoomPageCursor | null;
  hasMore: boolean;
}

export interface MultiplayerCallbacks {
  onWelcome: (
    playerId: string,
    roomId: string,
    roomSeed: string,
    players: RemotePlayerState[],
    blockDeltas: BlockDelta[],
    chat: ChatMessage[],
  ) => void;
  onBlockDelta: (delta: BlockDelta) => void;
  onChat: (msg: ChatMessage) => void;
  onPlayersChanged: (players: RemotePlayerState[]) => void;
  onStatusChanged: (connected: boolean, roomId: string, playerName: string, error?: string | null) => void;
}

export interface RemoteAvatarEntry {
  state: RemotePlayerState;
  targetX: number;
  targetY: number;
  targetZ: number;
  targetYaw: number;
  targetPitch: number;
  group: THREE.Group;
  headPivot: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  heldMesh: THREE.Mesh;
  heldMat: THREE.MeshStandardMaterial;
  walkPhase: number;
  swingPhase: number;
  lastUpdatedMs: number;
}

export interface TimestampCursor {
  ts: Timestamp;
  docId: string;
}

export const AVATAR_PALETTE = [
  '#38bdf8',
  '#4ade80',
  '#facc15',
  '#f472b6',
  '#fb923c',
  '#c084fc',
  '#2dd4bf',
  '#f87171',
];

export const STALE_PLAYER_MS = 35_000;
export const BLOCK_FLUSH_DEBOUNCE_MS = 350;
export const MAX_AUTO_HYDRATION_PAGES = 10;

export function pickAvatarColor(uid: string): string {
  let h = 2166136261;
  for (let i = 0; i < uid.length; i++) {
    h ^= uid.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return AVATAR_PALETTE[Math.abs(h) % AVATAR_PALETTE.length];
}

export function normalizeYaw(yaw: number): number {
  const n = Math.atan2(Math.sin(yaw), Math.cos(yaw));
  return Number.isFinite(n) ? Number(n.toFixed(3)) : 0;
}

export function clampFinite(val: number, min: number, max: number, digits = 2): number {
  if (!Number.isFinite(val)) return 0;
  return Number(Math.max(min, Math.min(max, val)).toFixed(digits));
}

export function tsToMs(value: unknown): number {
  if (value instanceof Timestamp) return value.toMillis();
  if (
    value &&
    typeof value === 'object' &&
    'toMillis' in value &&
    typeof (value as { toMillis: () => number }).toMillis === 'function'
  ) {
    return (value as { toMillis: () => number }).toMillis();
  }
  return Date.now();
}

export function asTimestamp(value: unknown): Timestamp | null {
  return value instanceof Timestamp ? value : null;
}

export function createNameTagSprite(name: string, colorHex: string): THREE.Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgba(12, 16, 24, 0.78)';
  ctx.fillRect(10, 12, 236, 40);
  ctx.strokeStyle = colorHex;
  ctx.lineWidth = 3;
  ctx.strokeRect(10, 12, 236, 40);
  ctx.font = 'bold 24px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(name.slice(0, 16), 128, 33);

  const tex = new THREE.CanvasTexture(canvas);
  tex.minFilter = THREE.LinearFilter;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.7, 0.44, 1);
  sprite.position.set(0, 2.32, 0);
  return sprite;
}

export function buildRemoteAvatarMesh(
  name: string,
  colorHex: string,
): Omit<
  RemoteAvatarEntry,
  'state' | 'targetX' | 'targetY' | 'targetZ' | 'targetYaw' | 'targetPitch' | 'walkPhase' | 'swingPhase' | 'lastUpdatedMs'
> {
  const group = new THREE.Group();
  const shirtColor = new THREE.Color(colorHex);
  const shirtMat = new THREE.MeshStandardMaterial({ color: shirtColor, roughness: 0.76 });
  const skinMat = new THREE.MeshStandardMaterial({ color: 0xe3b18a, roughness: 0.75 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.85 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x2b1d12, roughness: 0.88 });
  const eyeMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.25 });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.72, 0.26), shirtMat);
  torso.position.set(0, 1.08, 0);
  torso.castShadow = true;
  group.add(torso);

  const headPivot = new THREE.Group();
  headPivot.position.set(0, 1.44, 0);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.46), skinMat);
  head.position.set(0, 0.23, 0);
  head.castShadow = true;
  headPivot.add(head);

  const hair = new THREE.Mesh(new THREE.BoxGeometry(0.49, 0.14, 0.49), hairMat);
  hair.position.set(0, 0.44, 0);
  headPivot.add(hair);

  for (const sx of [-0.1, 0.1]) {
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.04), eyeMat);
    eye.position.set(sx, 0.25, 0.23);
    headPivot.add(eye);
  }
  group.add(headPivot);

  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.13, 0.72, 0);
  const llMesh = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.72, 0.22), pantsMat);
  llMesh.position.y = -0.36;
  leftLeg.add(llMesh);
  group.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.13, 0.72, 0);
  const rlMesh = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.72, 0.22), pantsMat);
  rlMesh.position.y = -0.36;
  rightLeg.add(rlMesh);
  group.add(rightLeg);

  const leftArm = new THREE.Group();
  leftArm.position.set(-0.36, 1.4, 0);
  const laMesh = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.68, 0.2), shirtMat);
  laMesh.position.y = -0.32;
  leftArm.add(laMesh);
  group.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.36, 1.4, 0);
  const raMesh = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.68, 0.2), shirtMat);
  raMesh.position.y = -0.32;
  rightArm.add(raMesh);

  const heldMat = new THREE.MeshStandardMaterial({ color: 0xb48a5a, roughness: 0.7 });
  const heldMesh = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.24), heldMat);
  heldMesh.position.set(0, -0.58, 0.2);
  heldMesh.visible = false;
  rightArm.add(heldMesh);
  group.add(rightArm);

  const tag = createNameTagSprite(name, colorHex);
  group.add(tag);

  return { group, headPivot, leftLeg, rightLeg, leftArm, rightArm, heldMesh, heldMat };
}

/**
 * Owner-scoped Cloud World Sync Client powered by Firebase Firestore.
 * Uses user-isolated paths (/users/{uid}/rooms/{roomId}/...), deterministic cursor
 * pagination, dimension-scoped lazy block hydration, and WriteBatch coalescing.
 */
