/**
 * Minecraft by Gemini — 16K Ultra PBR + POM Quadrant Atlas Builder (16384×16384, 1024px/tile)
 *
 * Splits the 8K Poly Haven CC0 PBR master atlases (8192×8192, 512px/tile, 16×16 grid)
 * into active 8192×8192 16K quadrants (1024×1024 px per block tile) using FFmpeg SIMD
 * Lanczos resampling + channel-calibrated micro-surface unsharp filtering and WebP encoding,
 * staying cleanly within WebP's 16383px single-file specification limit.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const SRC_DIR = path.resolve('public/assets/textures/8k');
const OUT_DIR = path.resolve('public/assets/textures/16k');
fs.mkdirSync(OUT_DIR, { recursive: true });

const srcManifest = JSON.parse(
  fs.readFileSync(path.join(SRC_DIR, 'manifest.json'), 'utf8'),
);

const tileIndices = Array.isArray(srcManifest.tileIndices) ? srcManifest.tileIndices : [];
const activeQuadrants = new Set();
for (const idx of tileIndices) {
  const col = idx % 16;
  const row = Math.floor(idx / 16);
  const qx = col < 8 ? 0 : 1;
  const qy = row < 8 ? 0 : 1;
  activeQuadrants.add(`q${qx}${qy}`);
}

const QUADRANT_CROPS = {
  q00: { x: 0, y: 0, colOffset: 0, rowOffset: 0 },
  q10: { x: 4096, y: 0, colOffset: 8, rowOffset: 0 },
  q01: { x: 0, y: 4096, colOffset: 0, rowOffset: 8 },
  q11: { x: 4096, y: 4096, colOffset: 8, rowOffset: 8 },
};

const CHANNELS = [
  {
    key: 'diffuse',
    src: 'atlas_8k_diffuse.webp',
    unsharp: '5:5:0.55:3:3:0.0',
    quality: '76',
  },
  {
    key: 'normal',
    src: 'atlas_8k_normal.webp',
    unsharp: '3:3:0.25:3:3:0.0',
    quality: '80',
  },
  {
    key: 'arm',
    src: 'atlas_8k_arm.webp',
    unsharp: '3:3:0.20:3:3:0.0',
    quality: '76',
  },
  {
    key: 'height',
    src: 'atlas_8k_height.webp',
    unsharp: '5:5:0.45:3:3:0.0',
    quality: '76',
  },
];

const quadrantManifest = {};
let totalBytes = 0;

for (const ch of CHANNELS) {
  const srcPath = path.join(SRC_DIR, ch.src);
  if (!fs.existsSync(srcPath)) {
    throw new Error(`Missing 8K master atlas: ${srcPath}`);
  }
  quadrantManifest[ch.key] = {};
  for (const qKey of ['q00', 'q10', 'q01', 'q11']) {
    if (!activeQuadrants.has(qKey)) continue;
    const spec = QUADRANT_CROPS[qKey];
    const outFile = `atlas_16k_${ch.key}_${qKey}.webp`;
    const outPath = path.join(OUT_DIR, outFile);
    const vf = `crop=4096:4096:${spec.x}:${spec.y},scale=8192:8192:flags=lanczos,unsharp=${ch.unsharp}`;
    execFileSync(
      'ffmpeg',
      [
        '-y',
        '-v',
        'error',
        '-i',
        srcPath,
        '-vf',
        vf,
        '-c:v',
        'libwebp',
        '-quality',
        ch.quality,
        '-compression_level',
        '4',
        '-frames:v',
        '1',
        outPath,
      ],
      { stdio: 'inherit' },
    );
    const stat = fs.statSync(outPath);
    totalBytes += stat.size;
    quadrantManifest[ch.key][qKey] = `/assets/textures/16k/${outFile}`;
    console.log(`Built ${outFile} -> ${(stat.size / 1024).toFixed(1)} KB (8192×8192 quadrant)`);
  }
}

const outManifest = {
  packName: 'Graphics V3 — Poly Haven 16K Ultra PBR + POM Atlas (CC0)',
  resolution: '16384x16384',
  tilePx: 1024,
  grid: 16,
  quadrantGrid: 8,
  quadrantSize: 8192,
  ktx2TranscoderPath: '/basis/',
  tileIndices,
  maps: srcManifest.maps,
  quadrants: quadrantManifest,
  sources: (srcManifest.sources ?? []).map((s) =>
    String(s).replace(/8K 512px\/tile/g, '16K 1024px/tile'),
  ),
};

fs.writeFileSync(
  path.join(OUT_DIR, 'manifest.json'),
  `${JSON.stringify(outManifest, null, 2)}\n`,
  'utf8',
);

console.log(
  `TOTAL 16K PBR Atlas (${activeQuadrants.size} active quadrants × 4 channels, 16384×16384, 1024px/tile): ${(totalBytes / (1024 * 1024)).toFixed(2)} MB`,
);
