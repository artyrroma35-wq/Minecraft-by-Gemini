#[unsafe(no_mangle)]
pub extern "C" fn canary_set_render_distance(chunks: u32) {
    with_kernel(|k| {
        k.engine.set_render_distance(chunks.clamp(4, 512) as i32);
        let target_r = if chunks > 24 { 3 } else { 2 };
        if target_r != k.stream_radius {
            k.stream_radius = target_r;
            let cx = k.center_cx;
            let cz = k.center_cz;
            k.ensure_chunks_around(cx, cz);
            k.rebuild_gpu_world_mesh();
        }
    });
}

/// Breaks the currently targeted voxel block in Rust and remeshes GPU buffers immediately.
#[unsafe(no_mangle)]
pub extern "C" fn canary_break_target_block() -> u32 {
    with_kernel(|k| {
        if !k.target.hit {
            return 0;
        }
        let (bx, by, bz) = (k.target.bx, k.target.by, k.target.bz);
        let old = k.get_block(bx, by, bz);
        if old == BlockId::BEDROCK || old == BlockId::AIR {
            return 0;
        }
        if k.set_block(bx, by, bz, BlockId::AIR) {
            k.blocks_mined = k.blocks_mined.saturating_add(1);
            k.audio_live.trigger_sfx(SfxKind::BlockBreakStone, 0.75, 0.0);
            k.rebuild_gpu_world_mesh();
            k.update_raycast();
            return 1;
        }
        0
    })
}

/// Places the currently selected hotbar block adjacent to the targeted face in Rust.
#[unsafe(no_mangle)]
pub extern "C" fn canary_place_target_block() -> u32 {
    with_kernel(|k| {
        if !k.target.hit {
            return 0;
        }
        let (px, py, pz) = (k.target.px, k.target.py, k.target.pz);
        // Do not place inside player's own feet/head voxels
        let plx = k.px.floor() as i32;
        let ply = k.py.floor() as i32;
        let plz = k.pz.floor() as i32;
        if px == plx && pz == plz && (py == ply || py == ply + 1) {
            return 0;
        }
        let blk = HOTBAR_BLOCKS[k.selected_slot.min(8)];
        if k.set_block(px, py, pz, blk) {
            k.blocks_placed = k.blocks_placed.saturating_add(1);
            k.audio_live.trigger_sfx(SfxKind::BlockPlace, 0.70, 0.0);
            k.rebuild_gpu_world_mesh();
            k.update_raycast();
            return 1;
        }
        0
    })
}

/// Advances the ENTIRE Pure-Rust engine for one frame: physics, SoA mobs, sky, raycast, MVP, HUD.
#[unsafe(no_mangle)]
pub extern "C" fn canary_frame(dt: f32, viewport_w: f32, viewport_h: f32) -> u32 {
    with_kernel(|k| {
        let dt_clamped = dt.clamp(0.001, 0.05);
        k.time_sec += dt_clamped;

        if k.screen == AppScreen::Title {
            k.title_orbit_angle += dt_clamped * 0.14;
            k.sky.step(dt_clamped * 0.25, true);
        } else if k.screen == AppScreen::Playing {
            k.step_player_physics(dt_clamped);
            k.sky.step(dt_clamped * 0.4, true);
            k.engine.step(f64::from(dt_clamped));
            k.ticks = k.ticks.wrapping_add(1);
        }

        // Step live SoA mobs on ground heights from our Rust paletted world
        if k.screen != AppScreen::Paused {
            let player_pos = [k.px, k.py, k.pz];
            let chunks_ref = &k.chunks;
            let ground_fn = |x: f32, z: f32| -> f32 {
                let wx = x.floor() as i32;
                let wz = z.floor() as i32;
                let cx = wx.div_euclid(CHUNK_SIZE as i32);
                let cz = wz.div_euclid(CHUNK_SIZE as i32);
                let lx = wx.rem_euclid(CHUNK_SIZE as i32) as usize;
                let lz = wz.rem_euclid(CHUNK_SIZE as i32) as usize;
                if let Some(chunk) = chunks_ref.get(&(cx, cz)) {
                    for y in (WORLD_MIN_Y..=140).rev() {
                        let sec_idx = ((y - WORLD_MIN_Y) >> 4) as usize;
                        let ly = ((y - WORLD_MIN_Y) & 15) as usize;
                        let b = chunk
                            .sections
                            .get(sec_idx)
                            .map_or(BlockId::AIR, |s| s.get(lx, ly, lz));
                        if b != BlockId::AIR && b != BlockId::WATER {
                            return (y + 1) as f32;
                        }
                    }
                }
                66.0
            };
            let _ = k.mobs.step(dt_clamped, player_pos, &ground_fn);
            k.rebuild_mob_mesh();
        }

        k.update_raycast();
        let aspect = if viewport_h > 1.0 {
            viewport_w / viewport_h
        } else {
            16.0 / 9.0
        };
        k.update_camera_and_uniforms(aspect);
        k.rebuild_hud_buffer(viewport_w, viewport_h);
        k.ticks
    })
}

/// Steps headless simulation (backwards-compatible export for benchmarks & tests).
#[unsafe(no_mangle)]
pub extern "C" fn canary_step(dt: f32) -> u32 {
    with_kernel(|k| {
        let clamped = f64::from(dt).clamp(0.001, 0.05);
        k.engine.step(clamped);
        k.ticks = k.ticks.wrapping_add(1);
        k.ticks
    })
}

// --- Direct GPU Linear Memory Pointers & Counts ---

#[unsafe(no_mangle)]
pub extern "C" fn canary_gpu_mesh_dirty() -> u32 {
    with_kernel(|k| u32::from(k.gpu_dirty))
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_gpu_clear_dirty() {
    with_kernel(|k| k.gpu_dirty = false);
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_gpu_vertex_ptr() -> *const f32 {
    with_kernel(|k| k.gpu_vertices.as_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_gpu_vertex_floats() -> u32 {
    with_kernel(|k| k.gpu_vertices.len() as u32)
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_gpu_index_ptr() -> *const u32 {
    with_kernel(|k| k.gpu_indices.as_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_gpu_index_count() -> u32 {
    with_kernel(|k| k.gpu_indices.len() as u32)
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_water_vertex_ptr() -> *const f32 {
    with_kernel(|k| k.water_vertices.as_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_water_vertex_floats() -> u32 {
    with_kernel(|k| k.water_vertices.len() as u32)
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_water_index_ptr() -> *const u32 {
    with_kernel(|k| k.water_indices.as_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_water_index_count() -> u32 {
    with_kernel(|k| k.water_indices.len() as u32)
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_mob_vertex_ptr() -> *const f32 {
    with_kernel(|k| k.mob_vertices.as_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_mob_vertex_floats() -> u32 {
    with_kernel(|k| k.mob_vertices.len() as u32)
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_wireframe_vertex_ptr() -> *const f32 {
    with_kernel(|k| k.wireframe_vertices.as_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_wireframe_vertex_floats() -> u32 {
    with_kernel(|k| k.wireframe_vertices.len() as u32)
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_camera_mvp_ptr() -> *const f32 {
    with_kernel(|k| k.camera_mvp.as_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_uniforms_ptr() -> *const f32 {
    with_kernel(|k| k.uniforms.as_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_hud_quad_ptr() -> *const f32 {
    with_kernel(|k| k.hud_quads.as_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_hud_quad_count() -> u32 {
    with_kernel(|k| (k.hud_quads.len() / HUD_QUAD_FLOATS) as u32)
}

/// Pulls `frames` interleaved stereo f32 samples directly from RustAudioEngine into WASM memory.
#[unsafe(no_mangle)]
pub extern "C" fn canary_audio_pull_stereo(frames: u32) -> u32 {
    with_kernel(|k| {
        let n = frames.clamp(128, 4096) as usize;
        k.audio_pcm = k.audio_live.render_block(n);
        k.audio_pcm.len() as u32
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_audio_pcm_ptr() -> *const f32 {
    with_kernel(|k| k.audio_pcm.as_ptr())
}

// --- Live State Getters ---

#[unsafe(no_mangle)]
pub extern "C" fn canary_player_x() -> f64 {
    with_kernel(|k| f64::from(k.px))
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_player_y() -> f64 {
    with_kernel(|k| f64::from(k.py))
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_player_z() -> f64 {
    with_kernel(|k| f64::from(k.pz))
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_player_health() -> f32 {
    with_kernel(|k| k.engine.hp as f32)
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_player_hunger() -> f32 {
    with_kernel(|k| k.engine.hunger as f32)
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_rendered_chunks() -> u32 {
    with_kernel(|k| k.chunks.len().max(k.engine.rendered_chunks.len()) as u32)
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_blocks_mined() -> u32 {
    with_kernel(|k| k.blocks_mined)
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_blocks_placed() -> u32 {
    with_kernel(|k| k.blocks_placed)
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_world_seed() -> u32 {
    with_kernel(|k| k.seed)
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_ticks() -> u32 {
    with_kernel(|k| k.ticks)
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_time_of_day() -> f32 {
    with_kernel(|k| k.sky.time_of_day)
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_set_time_of_day(time_of_day: f32) {
    with_kernel(|k| {
        k.sky.time_of_day = time_of_day.rem_euclid(1.0);
        k.audio_live.trigger_sfx(SfxKind::UiClick, 0.4, 0.0);
    });
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_set_weather(weather_code: u32) {
    with_kernel(|k| {
        k.sky.weather = match weather_code {
            1 => SkyWeather::Rain,
            2 => SkyWeather::Thunder,
            _ => SkyWeather::Clear,
        };
        k.audio_live.trigger_sfx(SfxKind::UiClick, 0.4, 0.0);
    });
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_mob_count() -> u32 {
    with_kernel(|k| k.mobs.len() as u32)
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_spawn_director_mob(kind_code: u32) -> u32 {
    with_kernel(|k| {
        let kind = match kind_code {
            0 => MobKind::Sheep,
            1 => MobKind::Horse,
            2 => MobKind::Villager,
            3 => MobKind::Wolf,
            4 => MobKind::Zombie,
            _ => MobKind::Skeleton,
        };
        let angle = k.yaw + 0.25;
        let mx = k.px - angle.sin() * 6.5;
        let mz = k.pz - angle.cos() * 6.5;
        let my = k.surface_y_at(mx.floor() as i32, mz.floor() as i32);
        k.mobs.spawn(kind, mx, my, mz);
        k.rebuild_mob_mesh();
        k.audio_live.trigger_sfx(SfxKind::BlockPlace, 0.55, 0.0);
        k.mobs.len() as u32
    })
}

// --- Noise, Streaming, Mesher, Audio & SoA Mob Benchmark Exports ---

#[unsafe(no_mangle)]
pub extern "C" fn canary_noise_fbm2d(seed: u32, x: f64, z: f64, octaves: u32) -> f64 {
    let noise = SeededNoise::from_seed(seed);
    noise.fbm_2d(x, z, octaves.clamp(1, 8), 2.0, 0.5)
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_noise_3d(seed: u32, x: f64, y: f64, z: f64) -> f64 {
    let noise = SeededNoise::from_seed(seed);
    noise.noise_3d(x, y, z)
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_concentric_disk_count(radius: f32) -> u32 {
    let mut count = 0u32;
    for_each_concentric_circular_chunk(f64::from(radius.clamp(1.0, 512.0)), |_, _, _| {
        count += 1;
        true
    });
    count
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_binary_greedy_mesh_chunk(seed: u32, cx: i32, cz: i32) -> u32 {
    let world_gen = VoxelWorldGenerator::new(seed, WorldDimension::Overworld);
    let chunk = world_gen.generate_chunk(cx, cz);
    let mut raw_quads = 0u32;
    let mut merged_quads = 0u32;
    let mut vertices = 0u32;
    for (i, sec) in chunk.sections.iter().enumerate() {
        if sec.is_all_air() {
            continue;
        }
        let vol = PaddedSectionVolume::from_section(sec);
        let mesh = binary_greedy_mesh_section(&vol, i as u32);
        raw_quads += mesh.quads_before_merge;
        merged_quads += mesh.quads_after_merge;
        vertices += mesh.vertices.len() as u32;
    }
    with_kernel(|k| {
        k.last_mesh_raw_quads = raw_quads;
        k.last_mesh_merged_quads = merged_quads;
        k.last_mesh_vertices = vertices;
    });
    merged_quads
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_last_mesh_quads_raw() -> u32 {
    with_kernel(|k| k.last_mesh_raw_quads)
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_last_mesh_quads_merged() -> u32 {
    with_kernel(|k| k.last_mesh_merged_quads)
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_last_mesh_vertices() -> u32 {
    with_kernel(|k| k.last_mesh_vertices)
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_audio_render_71(frames: u32) -> f32 {
    with_kernel(|k| {
        k.audio_ultra.trigger_sfx(SfxKind::Explosion, 0.9, -0.2);
        k.audio_ultra.trigger_sfx(SfxKind::BlockBreakStone, 0.8, 0.25);
        let n = frames.clamp(64, 16_384) as usize;
        let buf = k.audio_ultra.render_block(n);
        let sq: f32 = buf.iter().map(|&s| s * s).sum();
        (sq / (buf.len().max(1) as f32)).sqrt()
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_audio_ir_192k_len() -> u32 {
    generate_true_stereo_ir(192_000, IrPreset::Cave).length as u32
}

#[unsafe(no_mangle)]
pub extern "C" fn canary_mob_soa_step(mob_count: u32, ticks: u32) -> u32 {
    let mut mobs = MobWorldSoA::new();
    let count = mob_count.clamp(1, 512);
    for i in 0..count {
        let kind = match i % 5 {
            0 => MobKind::Zombie,
            1 => MobKind::Skeleton,
            2 => MobKind::Cow,
            3 => MobKind::Wolf,
            _ => MobKind::Enderman,
        };
        mobs.spawn(kind, (i % 16) as f32 * 2.0, 66.0, (i / 16) as f32 * 2.0);
    }
    let steps = ticks.clamp(1, 200);
    for _ in 0..steps {
        let _ = mobs.step(1.0 / 60.0, [8.0, 64.0, 8.0], &|_, _| 64.0);
    }
    mobs.len() as u32
}

// ============================================================================
// Hybrid Live Gameplay Logic C-ABI Exports (Rust Logic + TS Three.js Display)
// ============================================================================

static LIVE_STORE: OnceLock<Mutex<LiveVoxelStore>> = OnceLock::new();

fn with_live<R>(f: impl FnOnce(&mut LiveVoxelStore) -> R) -> R {
    let lock = LIVE_STORE.get_or_init(|| Mutex::new(LiveVoxelStore::default()));
    let mut guard = lock.lock().unwrap_or_else(|e| e.into_inner());
    f(&mut guard)
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_live_clear_world() {
    with_live(|s| s.clear_world());
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_live_set_block_prop(id: u32, height_code: u32, flags: u32) {
    with_live(|s| s.set_block_prop(id, height_code, flags));
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_live_chunk_upload_ptr() -> *mut u8 {
    with_live(|s| s.chunk_upload_buf.as_mut_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_live_commit_chunk(cx: i32, cz: i32) {
    with_live(|s| s.commit_chunk(cx, cz));
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_live_evict_chunk(cx: i32, cz: i32) {
    with_live(|s| s.evict_chunk(cx, cz));
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_live_set_block(wx: i32, wy: i32, wz: i32, id: u32) -> u32 {
    with_live(|s| u32::from(s.set_block(wx, wy, wz, (id & 255) as u8)))
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_live_chunk_count() -> u32 {
    with_live(|s| s.chunk_count())
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_live_physics_io_ptr() -> *mut f32 {
    with_live(|s| s.physics_io.as_mut_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_live_step_player_physics() {
    with_live(|s| s.step_player_physics());
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_live_raycast_out_ptr() -> *const f32 {
    with_live(|s| s.raycast_out.as_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_live_raycast_voxel(
    ox: f32,
    oy: f32,
    oz: f32,
    dx: f32,
    dy: f32,
    dz: f32,
    max_dist: f32,
    include_liquids: u32,
) -> u32 {
    with_live(|s| s.raycast_voxel(ox, oy, oz, dx, dy, dz, max_dist, include_liquids != 0))
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_live_mobs_io_ptr(count: u32) -> *mut f32 {
    with_live(|s| s.ensure_mobs_capacity(count as usize))
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_live_step_mobs_batch(count: u32, dt: f32, player_y: f32) -> u32 {
    with_live(|s| s.step_mobs_batch(count as usize, dt, player_y))
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_live_physics_steps() -> u32 {
    with_live(|s| s.physics_steps)
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_live_raycast_calls() -> u32 {
    with_live(|s| s.raycast_calls)
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_live_mob_batch_steps() -> u32 {
    with_live(|s| s.mob_batch_steps)
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_live_mob_entities_stepped() -> u32 {
    with_live(|s| s.mob_entities_stepped)
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_live_block_edits_synced() -> u32 {
    with_live(|s| s.block_edits_synced)
}

// ============================================================================
// Pure-Rust Live Chunk Lighting & 4K PBR Geometry Mesher C-ABI Exports
// ============================================================================

static LIVE_MESHER: OnceLock<Mutex<LiveMeshEngine>> = OnceLock::new();

fn with_mesher<R>(f: impl FnOnce(&mut LiveMeshEngine) -> R) -> R {
    let lock = LIVE_MESHER.get_or_init(|| Mutex::new(LiveMeshEngine::default()));
    let mut guard = lock.lock().unwrap_or_else(|e| e.into_inner());
    f(&mut guard)
}

#[unsafe(no_mangle)]
#[allow(clippy::too_many_arguments)]
pub extern "C" fn rust_mesh_set_block_meta(
    id: u32,
    flags: u32,
    emission: u32,
    em_r: u32,
    em_g: u32,
    em_b: u32,
    t_top: u32,
    t_bot: u32,
    t_side: u32,
    t_front: u32,
) {
    with_mesher(|m| {
        m.set_block_meta(id, flags, emission, em_r, em_g, em_b, t_top, t_bot, t_side, t_front);
    });
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_mesh_set_tile_uv(tile: u32, u0: f32, v0: f32, u1: f32, v1: f32) {
    with_mesher(|m| m.set_tile_uv(tile, u0, v0, u1, v1));
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_mesh_neighbors_ptr() -> *mut u8 {
    with_mesher(|m| m.neighbors_buf.as_mut_ptr())
}

#[unsafe(no_mangle)]
#[allow(clippy::too_many_arguments)]
pub extern "C" fn rust_mesh_build_chunk(
    cx: i32,
    cz: i32,
    present_mask: u32,
    is_nether: u32,
    max_non_air_y: i32,
    halo_max_y: i32,
    halo_min_em_y: i32,
    halo_max_em_y: i32,
    slice_lo: u32,
    slice_hi: u32,
    skip_water_for_fluid_extra: u32,
) -> u32 {
    with_mesher(|m| {
        m.build_chunk(
            cx,
            cz,
            present_mask,
            is_nether != 0,
            max_non_air_y,
            halo_max_y,
            halo_min_em_y,
            halo_max_em_y,
            slice_lo,
            slice_hi,
            skip_water_for_fluid_extra != 0,
        )
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_mesh_vertex_count(layer: u32) -> u32 {
    with_mesher(|m| m.layer(layer).vertex_count)
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_mesh_index_count(layer: u32) -> u32 {
    with_mesher(|m| m.layer(layer).indices.len() as u32)
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_mesh_positions_ptr(layer: u32) -> *const f32 {
    with_mesher(|m| m.layer(layer).positions.as_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_mesh_normals_ptr(layer: u32) -> *const f32 {
    with_mesher(|m| m.layer(layer).normals.as_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_mesh_uvs_ptr(layer: u32) -> *const f32 {
    with_mesher(|m| m.layer(layer).uvs.as_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_mesh_tile_rects_ptr(layer: u32) -> *const f32 {
    with_mesher(|m| m.layer(layer).tile_rects.as_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_mesh_colors_ptr(layer: u32) -> *const f32 {
    with_mesher(|m| m.layer(layer).colors.as_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_mesh_sways_ptr(layer: u32) -> *const f32 {
    with_mesher(|m| m.layer(layer).sways.as_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_mesh_indices_ptr(layer: u32) -> *const u32 {
    with_mesher(|m| m.layer(layer).indices.as_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_mesh_bounds_ptr(layer: u32) -> *const f32 {
    with_mesher(|m| m.layer(layer).bounds.as_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_mesh_special_count() -> u32 {
    with_mesher(|m| m.special_coords.len() as u32)
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_mesh_special_ptr() -> *const u16 {
    with_mesher(|m| m.special_coords.as_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn rust_mesh_light_has_block_light() -> u32 {
    with_mesher(|m| u32::from(m.has_block_light))
}

