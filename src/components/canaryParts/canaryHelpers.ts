import type { RustCanaryScannerMode } from '../../services/rustCanaryBenchmark';
import type { RustWebGlFrameStats } from '../../services/rustUltraCanaryRenderer';

export type StudioTab = 'stress' | 'scanner' | 'decision';

export const RUST_HOTBAR_SLOTS: Array<{ slot: number; label: string; color: string }> = [
  { slot: 0, label: 'Доски', color: '#b58954' },
  { slot: 1, label: 'Булыжн.', color: '#7b7b7b' },
  { slot: 2, label: 'Трава', color: '#56943c' },
  { slot: 3, label: 'Земля', color: '#83593a' },
  { slot: 4, label: 'Бревно', color: '#614228' },
  { slot: 5, label: 'Кирпич', color: '#9c4b3b' },
  { slot: 6, label: 'Стекло', color: '#9ad3e8' },
  { slot: 7, label: 'Светкам.', color: '#e6be5a' },
  { slot: 8, label: 'Песок', color: '#d8cb94' },
];

export const RENDER_DISTANCE_OPTIONS = [16, 32, 64, 128, 256, 512] as const;

export const TIME_PRESETS: Array<{ id: string; label: string; value: number }> = [
  { id: 'dawn', label: 'Рассвет', value: 0.12 },
  { id: 'day', label: 'День', value: 0.28 },
  { id: 'sunset', label: 'Закат', value: 0.72 },
  { id: 'night', label: 'Ночь', value: 0.94 },
];

export const WEATHER_PRESETS: Array<{ code: 0 | 1 | 2; label: string }> = [
  { code: 0, label: 'Ясно' },
  { code: 1, label: 'Дождь' },
  { code: 2, label: 'Снег' },
];

export const DEFAULT_FRAME_STATS: RustWebGlFrameStats = {
  fps: 0,
  terrainTriangles: 0,
  waterTriangles: 0,
  mobTriangles: 0,
  totalTriangles: 0,
  chunksLoaded: 0,
  mobsActive: 0,
  wasmMemoryMb: 0,
  ticks: 0,
  blocksMined: 0,
  blocksPlaced: 0,
  pos: { x: 0, y: 0, z: 0 },
  timeOfDay: 0.28,
  selectedSlot: 0,
  creative: true,
  flying: false,
  screen: 0,
};

export function colorForScannerValue(
  mode: RustCanaryScannerMode,
  value: number,
  min: number,
  max: number,
): [number, number, number] {
  const span = Math.max(0.0001, max - min);
  const t = Math.max(0, Math.min(1, (value - min) / span));

  if (mode === 'caves_3d') {
    if (value > 0.35) {
      // Open cavern pocket in crisp ember/gold contrast
      const open = Math.min(1, (value - 0.35) / 0.5);
      return [
        Math.round(180 + open * 72),
        Math.round(62 + open * 135),
        Math.round(32 + open * 30),
      ];
    }
    // Solid deepslate rock
    const rock = Math.round(18 + t * 44);
    return [rock, rock + 2, rock + 6];
  }

  if (mode === 'mesh_heat') {
    // Low quads (deep iron/emerald) -> high geometric density (amber/crimson)
    if (t < 0.35) {
      const k = t / 0.35;
      return [Math.round(24 + k * 34), Math.round(74 + k * 76), Math.round(46 + k * 24)];
    }
    if (t < 0.72) {
      const k = (t - 0.35) / 0.37;
      return [Math.round(58 + k * 172), Math.round(150 + k * 30), Math.round(70 - k * 38)];
    }
    const k = (t - 0.72) / 0.28;
    return [Math.round(230 - k * 18), Math.round(180 - k * 138), Math.round(32 - k * 8)];
  }

  // Terrain biome palette
  if (t < 0.24) return [24, 62, 122]; // deep ocean
  if (t < 0.34) return [42, 102, 168]; // coast
  if (t < 0.41) return [208, 190, 126]; // sand beach
  if (t < 0.64) return [76, 146, 56]; // plains grass
  if (t < 0.79) return [50, 108, 42]; // dense forest
  if (t < 0.9) return [120, 120, 126]; // mountain stone
  return [234, 240, 246]; // snow peak
}

export function formatDayPhase(timeOfDay: number): string {
  if (timeOfDay < 0.18) return 'Рассвет';
  if (timeOfDay < 0.65) return 'День';
  if (timeOfDay < 0.82) return 'Закат';
  return 'Ночь';
}
