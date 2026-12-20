import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_ULTRA_ASSET_PREFS,
  formatPbrTexturesToast,
  KTX2_BASIS_TRANSCODER_PATH,
  MOB_GLB_MODEL_MAP,
  parseUltraAssetPrefs,
  planSpawnUltraProps,
  resolveAssetUrl,
  resolvePbrAtlasMapUrl,
  resolvePbrQuadrantUrls,
  resolveTargetPbrAtlasSize,
  serializeUltraAssetPrefs,
  ULTRA_16K_ATLAS_URLS,
  ULTRA_3D_MODELS,
  ULTRA_4K_ATLAS_URLS,
  ULTRA_8K_ATLAS_URLS,
  ULTRA_FLAC_SOUNDS,
} from './ultraAssets';

function countGlbTriangles(filePath: string): number {
  const buf = fs.readFileSync(filePath);
  assert.equal(buf.readUInt32LE(0), 0x46546c67, `Invalid GLB magic in ${filePath}`);
  assert.equal(buf.readUInt32LE(4), 2, `Expected glTF 2.0 in ${filePath}`);
  const jsonLen = buf.readUInt32LE(12);
  assert.equal(buf.readUInt32LE(16), 0x4e4f534a, `Missing JSON chunk in ${filePath}`);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8')) as {
    accessors: Array<{ count: number }>;
    meshes: Array<{ primitives: Array<{ indices?: number; attributes?: { POSITION?: number } }> }>;
  };
  let tris = 0;
  for (const mesh of gltf.meshes ?? []) {
    for (const prim of mesh.primitives ?? []) {
      if (typeof prim.indices === 'number') {
        tris += Math.floor((gltf.accessors[prim.indices]?.count ?? 0) / 3);
      } else if (typeof prim.attributes?.POSITION === 'number') {
        tris += Math.floor((gltf.accessors[prim.attributes.POSITION]?.count ?? 0) / 3);
      }
    }
  }
  return tris;
}

test('Ultra V2 catalogs define 16K quadrant & 8K fallback PBR+Height textures, 26 authentic Minecraft .glb models, and 44 lossless FLAC tracks', () => {
  assert.deepEqual(ULTRA_4K_ATLAS_URLS, ULTRA_8K_ATLAS_URLS);
  assert.ok(ULTRA_16K_ATLAS_URLS.manifest.endsWith('/16k/manifest.json'));
  assert.ok(ULTRA_16K_ATLAS_URLS.quadrants.diffuse.q00.includes('/assets/textures/16k/'));
  assert.ok(ULTRA_16K_ATLAS_URLS.quadrants.diffuse.q10.includes('/assets/textures/16k/'));

  // Verify bundled 16K manifest & quadrant WebP assets exist on disk
  const publicDir = path.resolve(process.cwd(), 'public');
  const manifest16kPath = path.join(publicDir, ULTRA_16K_ATLAS_URLS.manifest.replace(/^\//, ''));
  assert.ok(fs.existsSync(manifest16kPath), 'Missing public/assets/textures/16k/manifest.json');
  const manifest16k = JSON.parse(fs.readFileSync(manifest16kPath, 'utf8')) as {
    resolution: string;
    tilePx: number;
    quadrantSize: number;
    quadrants: Record<string, Record<string, string>>;
  };
  assert.equal(manifest16k.resolution, '16384x16384');
  assert.equal(manifest16k.tilePx, 1024);
  assert.equal(manifest16k.quadrantSize, 8192);
  for (const channel of ['diffuse', 'normal', 'arm', 'height'] as const) {
    const qUrls = resolvePbrQuadrantUrls(channel, manifest16k);
    assert.deepEqual(
      qUrls.map((q) => q.key),
      ['q00', 'q10'],
      `Expected q00 and q10 16K quadrants for ${channel}`,
    );
    for (const entry of qUrls) {
      const fp = path.join(publicDir, entry.url.replace(/^\//, ''));
      assert.ok(fs.existsSync(fp) && fs.statSync(fp).size > 20_000, `Missing or empty 16K quadrant: ${entry.url}`);
    }
  }

  assert.ok(ULTRA_8K_ATLAS_URLS.diffuse.includes('/assets/textures/8k/') && ULTRA_8K_ATLAS_URLS.diffuse.endsWith('.webp'));
  assert.ok(ULTRA_8K_ATLAS_URLS.normal.includes('/assets/textures/8k/') && ULTRA_8K_ATLAS_URLS.normal.endsWith('.webp'));
  assert.ok(ULTRA_8K_ATLAS_URLS.arm.includes('/assets/textures/8k/') && ULTRA_8K_ATLAS_URLS.arm.endsWith('.webp'));
  assert.ok(ULTRA_8K_ATLAS_URLS.height.includes('/assets/textures/8k/') && ULTRA_8K_ATLAS_URLS.height.endsWith('.webp'));
  assert.ok(ULTRA_8K_ATLAS_URLS.manifest.endsWith('/8k/manifest.json'));

  // GPU & canvas capability negotiation: true 16K on 16384+ hardware GPUs, safe fallbacks down to 512
  const hw16k = resolveTargetPbrAtlasSize({
    sourceWidth: 16384,
    gpuMaxTextureSize: 16384,
    isSoftwareGl: false,
    maxCanvasSize: 16384,
  });
  assert.equal(hw16k.targetSize, 16384);
  assert.equal(hw16k.tierLabel, '16K');
  assert.equal(hw16k.cappedByGpu, false);
  assert.equal(hw16k.resolutionLabel, '16384×16384 (16K)');

  const canvasCap8k = resolveTargetPbrAtlasSize({
    sourceWidth: 16384,
    gpuMaxTextureSize: 16384,
    isSoftwareGl: false,
    maxCanvasSize: 8192,
  });
  assert.equal(canvasCap8k.targetSize, 8192);
  assert.equal(canvasCap8k.tierLabel, '8K');
  assert.equal(canvasCap8k.cappedByGpu, true);
  assert.equal(canvasCap8k.resolutionLabel, '8192×8192 (8K)');

  const hw8k = resolveTargetPbrAtlasSize({ sourceWidth: 8192, gpuMaxTextureSize: 16384, isSoftwareGl: false });
  assert.equal(hw8k.targetSize, 8192);
  assert.equal(hw8k.tierLabel, '8K');
  assert.equal(hw8k.cappedByGpu, false);
  assert.equal(hw8k.resolutionLabel, '8192×8192 (8K)');

  const hw4kCap = resolveTargetPbrAtlasSize({ sourceWidth: 16384, gpuMaxTextureSize: 4096, isSoftwareGl: false });
  assert.equal(hw4kCap.targetSize, 4096);
  assert.equal(hw4kCap.tierLabel, '4K');
  assert.equal(hw4kCap.cappedByGpu, true);
  assert.equal(hw4kCap.resolutionLabel, '4096×4096 (GPU)');

  const swGl = resolveTargetPbrAtlasSize({ sourceWidth: 16384, gpuMaxTextureSize: 16384, isSoftwareGl: true });
  assert.equal(swGl.targetSize, 4096);
  assert.equal(swGl.tierLabel, '4K');
  assert.equal(swGl.cappedByGpu, true);
  assert.equal(swGl.resolutionLabel, '4096×4096 (SW)');

  const legacy2k = resolveTargetPbrAtlasSize({ sourceWidth: 16384, gpuMaxTextureSize: 2048, isSoftwareGl: false });
  assert.equal(legacy2k.targetSize, 2048);
  assert.equal(legacy2k.tierLabel, '2K');
  assert.equal(legacy2k.cappedByGpu, true);

  // Low-limit GPUs (< 2048) must NEVER be forced up to 2048 (prevents GL_MAX_TEXTURE_SIZE overflow)
  const low1k = resolveTargetPbrAtlasSize({ sourceWidth: 16384, gpuMaxTextureSize: 1024, isSoftwareGl: false });
  assert.equal(low1k.targetSize, 1024);
  assert.equal(low1k.tierLabel, '1K');
  assert.equal(low1k.cappedByGpu, true);
  assert.equal(low1k.resolutionLabel, '1024×1024 (GPU)');

  const low512 = resolveTargetPbrAtlasSize({ sourceWidth: 16384, gpuMaxTextureSize: 512, isSoftwareGl: false });
  assert.equal(low512.targetSize, 512);
  assert.equal(low512.tierLabel, '512');
  assert.equal(low512.cappedByGpu, true);
  assert.equal(low512.resolutionLabel, '512×512 (GPU)');

  // Truthful fallback toast never claims "16K" or "8K" when running on 4K/2K/1K fallback
  const fallbackToast = formatPbrTexturesToast({
    enabled: true,
    active: true,
    resolution: swGl.resolutionLabel,
    tierLabel: swGl.tierLabel,
    cappedByGpu: swGl.cappedByGpu,
    ktx2BasisReady: true,
  });
  assert.ok(!fallbackToast.includes('16K') && !fallbackToast.includes('8K'), `Fallback toast must not overclaim: ${fallbackToast}`);
  assert.ok(fallbackToast.includes('4K PBR') && fallbackToast.includes('4096×4096 (SW)') && fallbackToast.includes('KTX2/Basis'));

  const true16kToast = formatPbrTexturesToast({
    enabled: true,
    active: true,
    resolution: hw16k.resolutionLabel,
    tierLabel: hw16k.tierLabel,
    cappedByGpu: hw16k.cappedByGpu,
    ktx2BasisReady: true,
  });
  assert.ok(true16kToast.includes('16K PBR') && true16kToast.includes('16384×16384 (16K)'));

  assert.equal(
    formatPbrTexturesToast({
      enabled: false,
      active: false,
      resolution: '512×512',
      tierLabel: '512',
      cappedByGpu: false,
    }),
    'Включены классические текстуры 32px',
  );

  // KTX2/Basis transcoder assets & manifest map resolver
  assert.equal(KTX2_BASIS_TRANSCODER_PATH, '/basis/');
  const basisJs = path.resolve(process.cwd(), 'public/basis/basis_transcoder.js');
  const basisWasm = path.resolve(process.cwd(), 'public/basis/basis_transcoder.wasm');
  assert.ok(fs.existsSync(basisJs) && fs.statSync(basisJs).size > 10_000, 'Missing public/basis/basis_transcoder.js');
  assert.ok(fs.existsSync(basisWasm) && fs.statSync(basisWasm).size > 100_000, 'Missing public/basis/basis_transcoder.wasm');

  const ktxSelected = resolvePbrAtlasMapUrl(
    'diffuse',
    {
      maps: { diffuse: '/assets/textures/8k/atlas_8k_diffuse.webp' },
      ktx2Maps: { diffuse: '/assets/textures/8k/atlas_8k_diffuse.ktx2' },
    },
    true,
  );
  assert.deepEqual(ktxSelected, { url: '/assets/textures/8k/atlas_8k_diffuse.ktx2', format: 'ktx2' });

  const webpFallback = resolvePbrAtlasMapUrl(
    'diffuse',
    { maps: { diffuse: '/assets/textures/8k/atlas_8k_diffuse.webp' } },
    true,
  );
  assert.deepEqual(webpFallback, { url: '/assets/textures/8k/atlas_8k_diffuse.webp', format: 'webp' });

  assert.equal(ULTRA_3D_MODELS.length, 26);
  const modelIds = new Set(ULTRA_3D_MODELS.map((m) => m.id));
  assert.equal(modelIds.size, 26);
  for (const m of ULTRA_3D_MODELS) {
    assert.ok(m.url.startsWith('/assets/models/minecraft/'), `Expected minecraft GLB path for ${m.id}`);
    assert.ok(m.url.endsWith('.glb'), `Expected Blender-compatible .glb model for ${m.id}, got ${m.url}`);
    assert.ok(m.targetHeightBlocks > 0.5 && m.targetHeightBlocks <= 4.0);
  }

  // Verify ALL 21 Minecraft mob kinds map 1:1 to their own dedicated .glb rig
  const mobEntries = Object.entries(MOB_GLB_MODEL_MAP);
  assert.equal(mobEntries.length, 21);
  for (const [mobKind, glbId] of mobEntries) {
    assert.equal(mobKind, glbId, `Mob ${mobKind} should map 1:1 to its own .glb (${glbId})`);
    assert.ok(modelIds.has(glbId), `Mob ${mobKind} maps to unknown GLB model ${glbId}`);
  }

  assert.equal(ULTRA_FLAC_SOUNDS.length, 44);
  const flacIds = new Set(ULTRA_FLAC_SOUNDS.map((s) => s.id));
  assert.equal(flacIds.size, 44);
  for (const s of ULTRA_FLAC_SOUNDS) {
    assert.ok(s.url.startsWith('/assets/audio/'));
    assert.ok(s.url.endsWith('.flac'));
    assert.ok(s.gainScale > 0 && s.gainScale <= 1);
  }
});

test('All 26 bundled Minecraft .glb models deliver >= 500,000 triangles total while staying under 40 MB', () => {
  const publicDir = path.resolve(process.cwd(), 'public');
  let totalTriangles = 0;
  let totalBytes = 0;
  for (const spec of ULTRA_3D_MODELS) {
    const filePath = path.join(publicDir, spec.url.replace(/^\//, ''));
    assert.ok(fs.existsSync(filePath), `Missing bundled GLB file: ${filePath}`);
    const stat = fs.statSync(filePath);
    totalBytes += stat.size;
    const tris = countGlbTriangles(filePath);
    assert.ok(tris > 5000, `Expected high-detail 500K-tier mesh (>5000 tris) for ${spec.id}, got ${tris}`);
    totalTriangles += tris;
  }
  assert.ok(
    totalTriangles >= 500000,
    `Expected >= 500,000 total triangles across 26 GLB models, got ${totalTriangles}`,
  );
  assert.ok(
    totalBytes < 40 * 1024 * 1024,
    `Expected GLB pack under 40 MB for fast web load, got ${(totalBytes / (1024 * 1024)).toFixed(2)} MB`,
  );
});

test('Ultra asset preferences parse and serialize safely with defaults enabled', () => {
  assert.deepEqual(parseUltraAssetPrefs(null), DEFAULT_ULTRA_ASSET_PREFS);
  assert.deepEqual(parseUltraAssetPrefs('not-json'), DEFAULT_ULTRA_ASSET_PREFS);

  const custom = {
    enable4kTextures: true,
    enableUltraModels: false,
    enableFlacAudio: true,
  };
  const roundtrip = parseUltraAssetPrefs(serializeUltraAssetPrefs(custom));
  assert.deepEqual(roundtrip, custom);
});

test('planSpawnUltraProps places only the 5 authentic Minecraft 3D props clear of player spawn origin', () => {
  const props = planSpawnUltraProps();
  assert.equal(props.length, 5);
  const validIds = new Set(ULTRA_3D_MODELS.filter((m) => m.kind === 'prop').map((m) => m.id));
  for (const p of props) {
    assert.ok(validIds.has(p.modelId), `Expected authentic Minecraft prop modelId, got ${p.modelId}`);
    const distFromOrigin = Math.hypot(p.offsetX, p.offsetZ);
    assert.ok(distFromOrigin >= 4.0, `${p.key} is too close to player spawn (${distFromOrigin})`);
  }
});

test('resolveAssetUrl supports external CDN bases and blocks unsafe URL schemes', () => {
  assert.equal(resolveAssetUrl('/assets/models/minecraft/pig.glb', ''), '/assets/models/minecraft/pig.glb');
  assert.equal(
    resolveAssetUrl('/assets/models/minecraft/pig.glb', 'https://cdn.example.com/'),
    'https://cdn.example.com/assets/models/minecraft/pig.glb',
  );
  assert.equal(
    resolveAssetUrl('assets/audio/calm_cube.flac', 'https://cdn.example.com/mc///'),
    'https://cdn.example.com/mc/assets/audio/calm_cube.flac',
  );
  assert.equal(
    resolveAssetUrl('/wasm/mc_canary.wasm', '/mirror'),
    '/mirror/wasm/mc_canary.wasm',
  );
  assert.equal(
    resolveAssetUrl('https://other.example.com/a.glb', 'https://cdn.example.com'),
    'https://other.example.com/a.glb',
  );
  // Reject unsafe base URLs and fall back to local path
  assert.equal(resolveAssetUrl('/assets/a.glb', 'javascript:alert(1)'), '/assets/a.glb');
  assert.equal(resolveAssetUrl('/assets/a.glb', 'data:text/html,<svg>'), '/assets/a.glb');
  assert.equal(resolveAssetUrl('/assets/a.glb', '//evil.example.com'), '/assets/a.glb');
  assert.equal(resolveAssetUrl('/assets/a.glb', 'https://user:pass@cdn.example.com'), '/assets/a.glb');
  // Reject unsafe asset paths
  assert.equal(resolveAssetUrl('javascript:alert(1)', 'https://cdn.example.com'), '');
  assert.equal(resolveAssetUrl('//evil.example.com/x.glb', 'https://cdn.example.com'), '');
});
