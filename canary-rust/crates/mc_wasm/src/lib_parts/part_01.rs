use std::collections::HashMap;
use std::sync::{Mutex, OnceLock};

use live_logic::LiveVoxelStore;
use live_mesher::LiveMeshEngine;

use mc_audio_core::acoustics::{IrPreset, generate_true_stereo_ir};
use mc_audio_core::audio_engine::{AudioQualityProfile, RustAudioEngine, SfxKind};
use mc_engine::chat_command_system::GameMode;
use mc_engine::chunk_mesher_core::{PaddedSectionVolume, binary_greedy_mesh_section};
use mc_engine::minecraft_engine::MinecraftEngine;
use mc_engine::mobs_engine::{MobKind, MobWorldSoA};
use mc_engine::sky_system::{DynamicSkySystem, SkyWeather};
use mc_gameplay::block_id::{BlockId, InventorySlot};
use mc_gameplay::blocks_registry::{BFLAG_LIQUID, BFLAG_SOLID, BLOCK_FLAGS_LUT};
use mc_gameplay::crafting::{create_starter_inventory, make_item_slot};
use mc_math::chunk_streaming::for_each_concentric_circular_chunk;
use mc_math::noise::SeededNoise;
use mc_simulation::world_gen::{
    CHUNK_SIZE, ChunkColumn, VoxelWorldGenerator, WORLD_MAX_Y, WORLD_MIN_Y, WorldDimension,
};
use mc_ui::game_hud::{HudRenderInput, UiDrawCommand, build_hud_draw_list};

/// Stride of every GPU terrain/mob vertex emitted by Rust:
/// `[x, y, z, nx, ny, nz, r, g, b, ao, block_id]` (11 f32 = 44 bytes).
pub const GPU_VERTEX_FLOATS: usize = 11;

/// Stride of every 2D HUD command emitted by Rust:
/// `[x, y, w, h, r, g, b, a, item_id, count]` (10 f32 = 40 bytes).
pub const HUD_QUAD_FLOATS: usize = 10;

/// 9 placeable hotbar blocks matching slots 1..=9.
const HOTBAR_BLOCKS: [BlockId; 9] = [
    BlockId::OAK_PLANKS,
    BlockId::COBBLESTONE,
    BlockId::GRASS,
    BlockId::DIRT,
    BlockId::OAK_LOG,
    BlockId::BRICKS,
    BlockId::GLASS,
    BlockId::GLOWSTONE,
    BlockId::SAND,
];

/// App screen states owned by Rust.
/// `0 = Title`, `1 = Playing`, `2 = Paused`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[repr(u32)]
pub enum AppScreen {
    Title = 0,
    Playing = 1,
    Paused = 2,
}

#[derive(Debug, Clone, Copy, Default)]
struct RayHit {
    hit: bool,
    bx: i32,
    by: i32,
    bz: i32,
    px: i32,
    py: i32,
    pz: i32,
}

#[derive(Debug)]
struct WasmKernelState {
    // Legacy/benchmarked full MinecraftEngine mirror
    engine: MinecraftEngine,
    ticks: u32,
    last_mesh_raw_quads: u32,
    last_mesh_merged_quads: u32,
    last_mesh_vertices: u32,
    audio_ultra: RustAudioEngine,

    // Live Pure-Rust Interactive World & GPU Runtime
    seed: u32,
    creative: bool,
    screen: AppScreen,
    time_sec: f32,
    title_orbit_angle: f32,
    world_gen: VoxelWorldGenerator,
    chunks: HashMap<(i32, i32), ChunkColumn>,
    stream_radius: i32,
    center_cx: i32,
    center_cz: i32,

    // Authoritative Rust Player Physics
    px: f32,
    py: f32,
    pz: f32,
    vx: f32,
    vy: f32,
    vz: f32,
    yaw: f32,
    pitch: f32,
    on_ground: bool,
    flying: bool,
    in_water: bool,
    in_forward: f32,
    in_strafe: f32,
    in_sprint: bool,
    in_jump: bool,
    in_crouch: bool,
    step_accum: f32,
    selected_slot: usize,
    blocks_mined: u32,
    blocks_placed: u32,
    hotbar: Vec<Option<InventorySlot>>,
    target: RayHit,

    // Live Rust SoA Mobs & Sky
    mobs: MobWorldSoA,
    sky: DynamicSkySystem,

    // Direct GPU Linear-Memory Buffers (zero-copy read by WebGL2 host)
    gpu_dirty: bool,
    gpu_vertices: Vec<f32>,
    gpu_indices: Vec<u32>,
    water_vertices: Vec<f32>,
    water_indices: Vec<u32>,
    mob_vertices: Vec<f32>,
    wireframe_vertices: Vec<f32>,
    camera_mvp: [f32; 16],
    uniforms: [f32; 16], // [camX,camY,camZ,time, sunX,sunY,sunZ,daylight, skyTopR,G,B,fogDist, skyHorR,G,B,underwater]

    // Direct 2D HUD Quad Buffer (from mc_ui::game_hud)
    hud_quads: Vec<f32>,

    // Direct 32-bit float Stereo Audio PCM Buffer (48 kHz from RustAudioEngine)
    audio_live: RustAudioEngine,
    audio_pcm: Vec<f32>,
}

impl WasmKernelState {
    fn new_with_seed(seed: u32, creative: bool) -> Self {
        let seed_str = format!("canary-{seed}");
        let mut engine = MinecraftEngine::new(&seed_str, creative);
        engine.start_game(
            Some(if creative { GameMode::Creative } else { GameMode::Survival }),
            None,
        );
        engine.set_render_distance(16);

        let world_gen = VoxelWorldGenerator::new(seed, WorldDimension::Overworld);
        let mut state = Self {
            engine,
            ticks: 0,
            last_mesh_raw_quads: 0,
            last_mesh_merged_quads: 0,
            last_mesh_vertices: 0,
            audio_ultra: RustAudioEngine::new(AudioQualityProfile::Ultra655k32Bit71),

            seed,
            creative,
            screen: AppScreen::Title,
            time_sec: 0.0,
            title_orbit_angle: 0.45,
            world_gen,
            chunks: HashMap::with_capacity(49),
            stream_radius: 2, // 5x5 = 25 chunks (~40k triangles) — crisp 60 FPS on GPU & software WebGL2
            center_cx: 0,
            center_cz: 0,

            px: 8.5,
            py: 80.0,
            pz: 8.5,
            vx: 0.0,
            vy: 0.0,
            vz: 0.0,
            yaw: -0.65,
            pitch: -0.18,
            on_ground: false,
            flying: creative,
            in_water: false,
            in_forward: 0.0,
            in_strafe: 0.0,
            in_sprint: false,
            in_jump: false,
            in_crouch: false,
            step_accum: 0.0,
            selected_slot: 0,
            blocks_mined: 0,
            blocks_placed: 0,
            hotbar: create_starter_inventory(creative),
            target: RayHit::default(),

            mobs: MobWorldSoA::new(),
            sky: DynamicSkySystem {
                weather: SkyWeather::Clear,
                time_of_day: 0.24, // Bright golden-morning sunlit voxel valley
                ..DynamicSkySystem::default()
            },

            gpu_dirty: true,
            gpu_vertices: Vec::with_capacity(120_000 * GPU_VERTEX_FLOATS),
            gpu_indices: Vec::with_capacity(180_000),
            water_vertices: Vec::with_capacity(16_000 * GPU_VERTEX_FLOATS),
            water_indices: Vec::with_capacity(24_000),
            mob_vertices: Vec::with_capacity(16_000 * GPU_VERTEX_FLOATS),
            wireframe_vertices: Vec::with_capacity(72),
            camera_mvp: [0.0; 16],
            uniforms: [0.0; 16],

            hud_quads: Vec::with_capacity(128 * HUD_QUAD_FLOATS),

            audio_live: RustAudioEngine::new(AudioQualityProfile::Standard48kStereo),
            audio_pcm: Vec::with_capacity(4096),
        };

        // Ensure hotbar slots 0..9 reflect the 9 placeable blocks cleanly
        for (i, &blk) in HOTBAR_BLOCKS.iter().enumerate() {
            if i < state.hotbar.len() {
                state.hotbar[i] = Some(make_item_slot(blk, 64));
            }
        }

        state.ensure_chunks_around(0, 0);
        // Find dry sunlit spawn spot near (8, z, 8)
        let (sx, sy, sz) = state.find_good_spawn();
        state.px = sx;
        state.py = sy;
        state.pz = sz;
        state.spawn_valley_mobs();
        state.rebuild_gpu_world_mesh();
        state.rebuild_mob_mesh();
        state.update_camera_and_uniforms(16.0 / 9.0);
        state
    }

    fn ensure_chunks_around(&mut self, ccx: i32, ccz: i32) -> bool {
        let r = self.stream_radius;
        let mut changed = false;
        for dx in -r..=r {
            for dz in -r..=r {
                let key = (ccx + dx, ccz + dz);
                if !self.chunks.contains_key(&key) {
                    let chunk = self.world_gen.generate_chunk(key.0, key.1);
                    self.chunks.insert(key, chunk);
                    changed = true;
                }
            }
        }
        // Prune chunks beyond r + 2 to keep WASM memory compact
        let keep_r = r + 2;
        let before = self.chunks.len();
        self.chunks
            .retain(|&(cx, cz), _| (cx - ccx).abs() <= keep_r && (cz - ccz).abs() <= keep_r);
        if self.chunks.len() != before {
            changed = true;
        }
        self.center_cx = ccx;
        self.center_cz = ccz;
        changed
    }

    #[inline]
    fn get_block(&self, wx: i32, wy: i32, wz: i32) -> BlockId {
        if !(WORLD_MIN_Y..=WORLD_MAX_Y).contains(&wy) {
            return BlockId::AIR;
        }
        let cx = wx.div_euclid(CHUNK_SIZE as i32);
        let cz = wz.div_euclid(CHUNK_SIZE as i32);
        let lx = wx.rem_euclid(CHUNK_SIZE as i32) as usize;
        let lz = wz.rem_euclid(CHUNK_SIZE as i32) as usize;
        let sec_idx = ((wy - WORLD_MIN_Y) >> 4) as usize;
        let ly = ((wy - WORLD_MIN_Y) & 15) as usize;
        match self.chunks.get(&(cx, cz)) {
            Some(chunk) => chunk
                .sections
                .get(sec_idx)
                .map_or(BlockId::AIR, |s| s.get(lx, ly, lz)),
            None => BlockId::AIR,
        }
    }

    fn set_block(&mut self, wx: i32, wy: i32, wz: i32, block: BlockId) -> bool {
        if !(WORLD_MIN_Y..=WORLD_MAX_Y).contains(&wy) {
            return false;
        }
        let cx = wx.div_euclid(CHUNK_SIZE as i32);
        let cz = wz.div_euclid(CHUNK_SIZE as i32);
        let lx = wx.rem_euclid(CHUNK_SIZE as i32) as usize;
        let lz = wz.rem_euclid(CHUNK_SIZE as i32) as usize;
        let sec_idx = ((wy - WORLD_MIN_Y) >> 4) as usize;
        let ly = ((wy - WORLD_MIN_Y) & 15) as usize;
        if let Some(chunk) = self.chunks.get_mut(&(cx, cz)) {
            if let Some(sec) = chunk.sections.get_mut(sec_idx) {
                sec.set(lx, ly, lz, block);
                self.gpu_dirty = true;
                return true;
            }
        }
        false
    }

    fn surface_y_at(&self, wx: i32, wz: i32) -> f32 {
        for y in (WORLD_MIN_Y..=160).rev() {
            let b = self.get_block(wx, y, wz);
            if b != BlockId::AIR && b != BlockId::WATER {
                return (y + 1) as f32;
            }
        }
        68.0
    }

    fn find_good_spawn(&self) -> (f32, f32, f32) {
        // Search outward from (8, 8) for dry land above water level
        for radius in 0..24i32 {
            for dx in -radius..=radius {
                for dz in -radius..=radius {
                    let wx = 8 + dx * 2;
                    let wz = 8 + dz * 2;
                    for y in (58..=130).rev() {
                        let b = self.get_block(wx, y, wz);
                        if b == BlockId::WATER {
                            break;
                        }
                        if is_solid(b) && self.get_block(wx, y + 1, wz) == BlockId::AIR {
                            return (wx as f32 + 0.5, (y + 1) as f32 + 0.05, wz as f32 + 0.5);
                        }
                    }
                }
            }
        }
        let sy = self.surface_y_at(8, 8);
        (8.5, sy + 1.0, 8.5)
    }

    fn spawn_valley_mobs(&mut self) {
        self.mobs = MobWorldSoA::new();
        let roster = [
            (MobKind::Horse, 6.0, -7.0),
            (MobKind::Sheep, -5.0, -8.0),
            (MobKind::Cow, 9.0, -11.0),
            (MobKind::Pig, -8.0, -5.0),
            (MobKind::Wolf, 3.0, -6.0),
            (MobKind::Sheep, 12.0, 5.0),
            (MobKind::Cow, -11.0, 7.0),
            (MobKind::Pig, 4.0, 11.0),
            (MobKind::Horse, -6.0, 12.0),
            (MobKind::Villager, 10.0, 2.0),
            (MobKind::Zombie, -16.0, -14.0),
            (MobKind::Skeleton, 18.0, -15.0),
        ];
        for (kind, ox, oz) in roster {
            let mx = self.px + ox;
            let mz = self.pz + oz;
            let my = self.surface_y_at(mx.floor() as i32, mz.floor() as i32);
            self.mobs.spawn(kind, mx, my, mz);
        }
    }

    fn rebuild_gpu_world_mesh(&mut self) {
        self.gpu_vertices.clear();
        self.gpu_indices.clear();
        self.water_vertices.clear();
        self.water_indices.clear();

        let r = self.stream_radius;
        let ccx = self.center_cx;
        let ccz = self.center_cz;

        let mut total_raw = 0u32;
        let mut total_merged = 0u32;

        // Collect keys in deterministic concentric order
        let mut keys = Vec::with_capacity(((2 * r + 1) * (2 * r + 1)) as usize);
        for dx in -r..=r {
            for dz in -r..=r {
                keys.push((ccx + dx, ccz + dz));
            }
        }

        for (cx, cz) in keys {
            let Some(chunk) = self.chunks.get(&(cx, cz)) else {
                continue;
            };
            let base_x = cx * CHUNK_SIZE as i32;
            let base_z = cz * CHUNK_SIZE as i32;

            // Mesh surface & upper-cave bands (48..=128) for fast WebGL2 frame times
            for (sec_idx, sec) in chunk.sections.iter().enumerate() {
                if sec.is_all_air() {
                    continue;
                }
                let sec_base_y = WORLD_MIN_Y + (sec_idx as i32) * 16;
                if sec_base_y < 48 || sec_base_y > 128 {
                    continue;
                }

                // Also track greedy compression metrics using our real u64 Binary Greedy Mesher on center chunks
                if (cx - ccx).abs() <= 1 && (cz - ccz).abs() <= 1 {
                    let vol = PaddedSectionVolume::from_section(sec);
                    let gm = binary_greedy_mesh_section(&vol, sec_idx as u32);
                    total_raw += gm.quads_before_merge;
                    total_merged += gm.quads_after_merge;
                }

                for ly in 0..16usize {
                    let wy = sec_base_y + ly as i32;
                    for lz in 0..16usize {
                        let wz = base_z + lz as i32;
                        for lx in 0..16usize {
                            let b = sec.get(lx, ly, lz);
                            if b == BlockId::AIR {
                                continue;
                            }
                            let wx = base_x + lx as i32;
                            let is_water = b == BlockId::WATER;
                            let is_leaves = matches!(
                                b,
                                BlockId::OAK_LEAVES | BlockId::BIRCH_LEAVES | BlockId::SPRUCE_LEAVES
                            );

                            // Check 6 neighbor faces
                            for face in 0..6u8 {
                                if face == 1 && wy < 56 {
                                    continue;
                                }
                                let (nx, ny, nz) = FACE_NORMALS[face as usize];
                                let nb = self.get_block(wx + nx, wy + ny, wz + nz);
                                let visible = if is_water {
                                    nb == BlockId::AIR && face == 0 // Crisp water surface plane
                                } else if is_leaves {
                                    nb == BlockId::AIR || nb == BlockId::WATER || nb == BlockId::GLASS
                                } else {
                                    nb == BlockId::AIR
                                        || nb == BlockId::WATER
                                        || nb == BlockId::GLASS
                                        || nb == BlockId::OAK_LEAVES
                                        || nb == BlockId::BIRCH_LEAVES
                                        || nb == BlockId::SPRUCE_LEAVES
                                };
                                if !visible {
                                    continue;
                                }

                                let (cr, cg, cb) = block_face_color(b, face);
                                let ao_corners = compute_face_ao(self, wx, wy, wz, face);
                                let verts = FACE_CORNERS[face as usize];
                                let (vbuf, ibuf) = if is_water {
                                    (&mut self.water_vertices, &mut self.water_indices)
                                } else {
                                    (&mut self.gpu_vertices, &mut self.gpu_indices)
                                };

                                let base_v = (vbuf.len() / GPU_VERTEX_FLOATS) as u32;
                                let y_bias = if is_water { -0.12 } else { 0.0 };
                                for c in 0..4usize {
                                    let [vx, vy, vz] = verts[c];
                                    vbuf.push(wx as f32 + vx);
                                    vbuf.push(wy as f32 + vy + y_bias);
                                    vbuf.push(wz as f32 + vz);
                                    vbuf.push(nx as f32);
                                    vbuf.push(ny as f32);
                                    vbuf.push(nz as f32);
                                    vbuf.push(cr);
                                    vbuf.push(cg);
                                    vbuf.push(cb);
                                    vbuf.push(ao_corners[c]);
                                    vbuf.push(b.0 as f32);
                                }
                                // Flip quad diagonal when needed to avoid AO anisotropy artifacts
                                if ao_corners[0] + ao_corners[2] > ao_corners[1] + ao_corners[3] {
                                    ibuf.extend_from_slice(&[
                                        base_v,
                                        base_v + 1,
                                        base_v + 2,
                                        base_v,
                                        base_v + 2,
                                        base_v + 3,
                                    ]);
                                } else {
                                    ibuf.extend_from_slice(&[
                                        base_v + 1,
                                        base_v + 2,
                                        base_v + 3,
                                        base_v + 1,
                                        base_v + 3,
                                        base_v,
                                    ]);
                                }
                            }
                        }
                    }
                }
            }
        }

        if total_merged > 0 {
            self.last_mesh_raw_quads = total_raw;
            self.last_mesh_merged_quads = total_merged;
            self.last_mesh_vertices = total_merged * 4;
        }
        self.gpu_dirty = true;
    }

    fn rebuild_mob_mesh(&mut self) {
        self.mob_vertices.clear();
        for i in 0..self.mobs.len() {
            let kind = self.mobs.kinds[i];
            let mx = self.mobs.pos_x[i];
            let my = self.mobs.pos_y[i];
            let mz = self.mobs.pos_z[i];
            let yaw = self.mobs.yaw[i];
            let phase = self.mobs.anim_phase[i];
            let (body_rgb, head_rgb, leg_rgb, is_biped, scale) = mob_palette(kind);

            let cy = yaw.cos();
            let sy = yaw.sin();
            let leg_swing = phase.sin() * 0.14;

            if is_biped {
                // Legs
                push_oriented_box(
                    &mut self.mob_vertices,
                    mx,
                    my,
                    mz,
                    cy,
                    sy,
                    -0.16 * scale,
                    0.35 * scale,
                    leg_swing,
                    0.26 * scale,
                    0.7 * scale,
                    0.26 * scale,
                    leg_rgb,
                    200.0,
                );
                push_oriented_box(
                    &mut self.mob_vertices,
                    mx,
                    my,
                    mz,
                    cy,
                    sy,
                    0.16 * scale,
                    0.35 * scale,
                    -leg_swing,
                    0.26 * scale,
                    0.7 * scale,
                    0.26 * scale,
                    leg_rgb,
                    200.0,
                );
                // Torso
                push_oriented_box(
                    &mut self.mob_vertices,
                    mx,
                    my,
                    mz,
                    cy,
                    sy,
                    0.0,
                    1.05 * scale,
                    0.0,
                    0.56 * scale,
                    0.72 * scale,
                    0.30 * scale,
                    body_rgb,
                    201.0,
                );
                // Head
                push_oriented_box(
                    &mut self.mob_vertices,
                    mx,
                    my,
                    mz,
                    cy,
                    sy,
                    0.0,
                    1.66 * scale,
                    0.0,
                    0.48 * scale,
                    0.48 * scale,
                    0.48 * scale,
                    head_rgb,
                    202.0,
                );
            } else {
                // Quadruped 4 legs
                for (lx, lz, sign) in [
                    (-0.24, 0.34, 1.0),
                    (0.24, 0.34, -1.0),
                    (-0.24, -0.34, -1.0),
                    (0.24, -0.34, 1.0),
                ] {
                    push_oriented_box(
                        &mut self.mob_vertices,
                        mx,
                        my,
                        mz,
                        cy,
                        sy,
                        lx * scale,
                        0.28 * scale,
                        lz * scale + leg_swing * sign,
                        0.20 * scale,
                        0.56 * scale,
                        0.20 * scale,
                        leg_rgb,
                        200.0,
                    );
                }
                // Body
                push_oriented_box(
                    &mut self.mob_vertices,
                    mx,
                    my,
                    mz,
                    cy,
                    sy,
                    0.0,
                    0.76 * scale,
                    0.0,
                    0.66 * scale,
                    0.52 * scale,
                    1.02 * scale,
                    body_rgb,
                    201.0,
                );
                // Head
                push_oriented_box(
                    &mut self.mob_vertices,
                    mx,
                    my,
                    mz,
                    cy,
                    sy,
                    0.0,
                    1.02 * scale,
                    0.66 * scale,
                    0.44 * scale,
                    0.44 * scale,
                    0.44 * scale,
                    head_rgb,
                    202.0,
                );
            }
        }
    }
}
