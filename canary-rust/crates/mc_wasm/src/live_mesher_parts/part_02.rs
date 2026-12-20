impl LiveMeshEngine {

    fn compute_chunk_lighting(
        &mut self,
        present_mask: u32,
        is_nether: bool,
        halo_max_y: i32,
        halo_min_em_y: i32,
        halo_max_em_y: i32,
    ) {
        self.light_grids_computed = self.light_grids_computed.wrapping_add(1);
        self.has_block_light = false;

        let max_y = halo_max_y.clamp(1, (CHUNK_HEIGHT - 1) as i32) as usize;
        let scan_top = (CHUNK_HEIGHT - 1).min(max_y + 2);
        let top_y = (CHUNK_HEIGHT - 1).min(scan_top + 1);
        let active_clear_end = LIGHT_GRID_TOTAL.min((top_y + 2) * LIGHT_GRID_SLICE);

        if self.last_block_light_dirty_end > 0 {
            let end = self.last_block_light_dirty_end;
            self.block_levels[..end].fill(0);
            self.light_r[..end].fill(0);
            self.light_g[..end].fill(0);
            self.light_b[..end].fill(0);
            self.last_block_light_dirty_end = 0;
        }
        self.sky_levels[..active_clear_end].fill(if is_nether { 5 } else { 0 });

        // 1. Seed & propagate 3D RGB Colored BFS Block Light
        if halo_max_em_y >= halo_min_em_y {
            let mut head = 0usize;
            let mut tail = 0usize;
            let mut max_touched_idx = 0usize;
            let em_start_y = halo_min_em_y.max(0) as usize;
            let em_end_y = (halo_max_em_y.max(0) as usize).min(scan_top);

            for y in em_start_y..=em_end_y {
                let y_off = y * LIGHT_GRID_SLICE;
                let y_shift = y << 8;
                for gz in 0..LIGHT_GRID_W {
                    let dz3 = self.gz_to_dz3[gz] as usize;
                    let lz4 = self.gz_to_lz4[gz];
                    let z_off = y_off + gz * LIGHT_GRID_W;
                    for gx in 0..LIGHT_GRID_W {
                        let slot = dz3 + self.gx_to_dx[gx] as usize;
                        if (present_mask & (1u32 << slot)) == 0 {
                            continue;
                        }
                        let id = self.neighbors_buf
                            [slot * CHUNK_BYTE_LEN + (y_shift | lz4 | self.gx_to_lx[gx] as usize)];
                        if id == 0 {
                            continue;
                        }
                        let meta = self.block_meta[id as usize];
                        let em = meta.emission;
                        if em > 0 {
                            let idx = z_off + gx;
                            if em > self.block_levels[idx] {
                                self.block_levels[idx] = em;
                            }
                            if meta.em_r > self.light_r[idx] {
                                self.light_r[idx] = meta.em_r;
                            }
                            if meta.em_g > self.light_g[idx] {
                                self.light_g[idx] = meta.em_g;
                            }
                            if meta.em_b > self.light_b[idx] {
                                self.light_b[idx] = meta.em_b;
                            }
                            if tail < LIGHT_GRID_TOTAL {
                                self.light_queue[tail] = idx as u32;
                                tail += 1;
                            }
                            if idx > max_touched_idx {
                                max_touched_idx = idx;
                            }
                        }
                    }
                }
            }

            if tail > 0 {
                self.has_block_light = true;
                while head < tail {
                    let idx = self.light_queue[head] as usize;
                    head += 1;
                    let cur_lvl = self.block_levels[idx];
                    let cur_r = self.light_r[idx];
                    let cur_g = self.light_g[idx];
                    let cur_b = self.light_b[idx];
                    if cur_lvl <= 1 && cur_r <= 1 && cur_g <= 1 && cur_b <= 1 {
                        continue;
                    }
                    let gx = self.idx_to_gx[idx] as usize;
                    let gz = self.idx_to_gz[idx] as usize;
                    let y = self.idx_to_y[idx] as usize;
                    let next_lvl = cur_lvl.saturating_sub(1);
                    let next_r = cur_r.saturating_sub(1);
                    let next_g = cur_g.saturating_sub(1);
                    let next_b = cur_b.saturating_sub(1);

                    let dirs: [(bool, usize, usize, usize, usize); 6] = [
                        (gx + 1 < LIGHT_GRID_W, idx + 1, gx + 1, y, gz),
                        (gx > 0, idx.wrapping_sub(1), gx.wrapping_sub(1), y, gz),
                        (y + 1 < CHUNK_HEIGHT, idx + LIGHT_GRID_SLICE, gx, y + 1, gz),
                        (y > 0, idx.wrapping_sub(LIGHT_GRID_SLICE), gx, y.wrapping_sub(1), gz),
                        (gz + 1 < LIGHT_GRID_W, idx + LIGHT_GRID_W, gx, y, gz + 1),
                        (gz > 0, idx.wrapping_sub(LIGHT_GRID_W), gx, y, gz.wrapping_sub(1)),
                    ];

                    for (ok, n_idx, nx, ny, nz) in dirs {
                        if !ok {
                            continue;
                        }
                        if self.block_levels[n_idx] >= next_lvl
                            && self.light_r[n_idx] >= next_r
                            && self.light_g[n_idx] >= next_g
                            && self.light_b[n_idx] >= next_b
                        {
                            continue;
                        }
                        let slot = self.gz_to_dz3[nz] as usize + self.gx_to_dx[nx] as usize;
                        if (present_mask & (1u32 << slot)) != 0 {
                            let bid = self.neighbors_buf[slot * CHUNK_BYTE_LEN
                                + ((ny << 8) | self.gz_to_lz4[nz] | self.gx_to_lx[nx] as usize)];
                            if (self.block_meta[bid as usize].flags & MFLAG_OPAQUE) != 0 {
                                continue;
                            }
                        }
                        if next_lvl > self.block_levels[n_idx] {
                            self.block_levels[n_idx] = next_lvl;
                        }
                        if next_r > self.light_r[n_idx] {
                            self.light_r[n_idx] = next_r;
                        }
                        if next_g > self.light_g[n_idx] {
                            self.light_g[n_idx] = next_g;
                        }
                        if next_b > self.light_b[n_idx] {
                            self.light_b[n_idx] = next_b;
                        }
                        if tail < LIGHT_GRID_TOTAL {
                            self.light_queue[tail] = n_idx as u32;
                            tail += 1;
                        }
                        if n_idx > max_touched_idx {
                            max_touched_idx = n_idx;
                        }
                    }
                }
                self.last_block_light_dirty_end = LIGHT_GRID_TOTAL.min(max_touched_idx + 1);
            }
        }

        // 2. Overworld Vertical Skylight Columns + Frontier-Gated Lateral Spill
        if !is_nether {
            self.sky_levels[top_y * LIGHT_GRID_SLICE..LIGHT_GRID_TOTAL].fill(MAX_BLOCK_LIGHT);

            let top_base = top_y * LIGHT_GRID_SLICE;
            for gz in 0..LIGHT_GRID_W {
                let dz3 = self.gz_to_dz3[gz] as usize;
                let lz4 = self.gz_to_lz4[gz];
                let z_off = gz * LIGHT_GRID_W;
                for gx in 0..LIGHT_GRID_W {
                    let slot = dz3 + self.gx_to_dx[gx] as usize;
                    let mut idx = top_base + z_off + gx;
                    if (present_mask & (1u32 << slot)) == 0 {
                        for _ in (0..=top_y).rev() {
                            self.sky_levels[idx] = MAX_BLOCK_LIGHT;
                            idx = idx.wrapping_sub(LIGHT_GRID_SLICE);
                        }
                        continue;
                    }
                    let base_off = slot * CHUNK_BYTE_LEN;
                    let col = lz4 | self.gx_to_lx[gx] as usize;
                    let mut sky = MAX_BLOCK_LIGHT;
                    for y in (0..=top_y).rev() {
                        let id = self.neighbors_buf[base_off + ((y << 8) | col)];
                        if id != 0 {
                            let flags = self.block_meta[id as usize].flags;
                            if (flags & MFLAG_OPAQUE) != 0 {
                                break;
                            }
                            if (flags & (MFLAG_LEAVES | MFLAG_WATER)) != 0 {
                                sky = sky.saturating_sub(2);
                            }
                        }
                        self.sky_levels[idx] = sky;
                        idx = idx.wrapping_sub(LIGHT_GRID_SLICE);
                    }
                }
            }

            let mut sky_head = 0usize;
            let mut sky_tail = 0usize;
            for y in 0..=scan_top {
                let y_off = y * LIGHT_GRID_SLICE;
                let has_down = y > 0;
                for gz in 0..LIGHT_GRID_W {
                    let z_off = y_off + gz * LIGHT_GRID_W;
                    let has_z_plus = gz + 1 < LIGHT_GRID_W;
                    let has_z_minus = gz > 0;
                    for gx in 0..LIGHT_GRID_W {
                        let idx = z_off + gx;
                        let cur_sky = self.sky_levels[idx];
                        if cur_sky <= 2 {
                            continue;
                        }
                        let threshold = cur_sky - 2;
                        if (gx + 1 < LIGHT_GRID_W && self.sky_levels[idx + 1] < threshold)
                            || (gx > 0 && self.sky_levels[idx - 1] < threshold)
                            || (has_z_plus && self.sky_levels[idx + LIGHT_GRID_W] < threshold)
                            || (has_z_minus && self.sky_levels[idx - LIGHT_GRID_W] < threshold)
                            || (has_down && self.sky_levels[idx - LIGHT_GRID_SLICE] < threshold)
                        {
                            self.light_queue[sky_tail] = idx as u32;
                            sky_tail += 1;
                        }
                    }
                }
            }

            while sky_head < sky_tail {
                let idx = self.light_queue[sky_head] as usize;
                sky_head += 1;
                let cur_sky = self.sky_levels[idx];
                if cur_sky <= 2 {
                    continue;
                }
                let gx = self.idx_to_gx[idx] as usize;
                let gz = self.idx_to_gz[idx] as usize;
                let y = self.idx_to_y[idx] as usize;
                let next_sky = cur_sky - 2;
                let y_shift = y << 8;
                let dz3 = self.gz_to_dz3[gz] as usize;
                let lz4 = self.gz_to_lz4[gz];

                let try_sky = |engine: &mut Self,
                               n_idx: usize,
                               slot: usize,
                               vox_off: usize,
                               tail: &mut usize| {
                    if engine.sky_levels[n_idx] < next_sky {
                        let blocked = if (present_mask & (1u32 << slot)) != 0 {
                            let bid = engine.neighbors_buf[slot * CHUNK_BYTE_LEN + vox_off];
                            (engine.block_meta[bid as usize].flags & MFLAG_OPAQUE) != 0
                        } else {
                            false
                        };
                        if !blocked {
                            engine.sky_levels[n_idx] = next_sky;
                            if *tail < LIGHT_GRID_TOTAL {
                                engine.light_queue[*tail] = n_idx as u32;
                                *tail += 1;
                            }
                        }
                    }
                };

                if gx + 1 < LIGHT_GRID_W {
                    let slot = dz3 + self.gx_to_dx[gx + 1] as usize;
                    let off = y_shift | lz4 | self.gx_to_lx[gx + 1] as usize;
                    try_sky(self, idx + 1, slot, off, &mut sky_tail);
                }
                if gx > 0 {
                    let slot = dz3 + self.gx_to_dx[gx - 1] as usize;
                    let off = y_shift | lz4 | self.gx_to_lx[gx - 1] as usize;
                    try_sky(self, idx - 1, slot, off, &mut sky_tail);
                }
                if y + 1 <= scan_top {
                    let slot = dz3 + self.gx_to_dx[gx] as usize;
                    let off = ((y + 1) << 8) | lz4 | self.gx_to_lx[gx] as usize;
                    try_sky(self, idx + LIGHT_GRID_SLICE, slot, off, &mut sky_tail);
                }
                if y > 0 {
                    let slot = dz3 + self.gx_to_dx[gx] as usize;
                    let off = ((y - 1) << 8) | lz4 | self.gx_to_lx[gx] as usize;
                    try_sky(self, idx - LIGHT_GRID_SLICE, slot, off, &mut sky_tail);
                }
                if gz + 1 < LIGHT_GRID_W {
                    let slot = self.gz_to_dz3[gz + 1] as usize + self.gx_to_dx[gx] as usize;
                    let off = y_shift | self.gz_to_lz4[gz + 1] | self.gx_to_lx[gx] as usize;
                    try_sky(self, idx + LIGHT_GRID_W, slot, off, &mut sky_tail);
                }
                if gz > 0 {
                    let slot = self.gz_to_dz3[gz - 1] as usize + self.gx_to_dx[gx] as usize;
                    let off = y_shift | self.gz_to_lz4[gz - 1] | self.gx_to_lx[gx] as usize;
                    try_sky(self, idx - LIGHT_GRID_W, slot, off, &mut sky_tail);
                }
            }
        } else if active_clear_end < LIGHT_GRID_TOTAL {
            self.sky_levels[active_clear_end..LIGHT_GRID_TOTAL].fill(5);
        }
    }

    fn fill_padded_halo(&mut self, present_mask: u32, halo_max_y: i32) {
        let clamped_max_y = halo_max_y.clamp(0, (CHUNK_HEIGHT - 1) as i32) as usize;
        let active_end = (clamped_max_y + 2) * PADDED_SLICE;
        let clear_end = active_end.max(self.last_padded_dirty_end);
        self.pad_blocks[PADDED_SLICE..clear_end].fill(0);
        self.pad_opaque[PADDED_SLICE..clear_end].fill(0);
        self.last_padded_dirty_end = active_end;

        let has = |slot: usize| (present_mask & (1u32 << slot)) != 0;

        for y in 0..=clamped_max_y {
            let y_off = y << 8;
            let p_y = (y + 1) * PADDED_SLICE;

            if has(4) {
                let base = 4 * CHUNK_BYTE_LEN;
                for lz in 0..CHUNK_SIZE {
                    let z_off = y_off | (lz << 4);
                    let p_row = p_y + (lz + 1) * PADDED_W + 1;
                    for lx in 0..CHUNK_SIZE {
                        let id = self.neighbors_buf[base + (z_off | lx)];
                        if id != 0 {
                            self.pad_blocks[p_row + lx] = id;
                            self.pad_opaque[p_row + lx] = self.is_opaque(id);
                        }
                    }
                }
            }

            if has(1) {
                let base = CHUNK_BYTE_LEN;
                let z_off = y_off | (15 << 4);
                let p_row = p_y + 1;
                for lx in 0..CHUNK_SIZE {
                    let id = self.neighbors_buf[base + (z_off | lx)];
                    if id != 0 {
                        self.pad_blocks[p_row + lx] = id;
                        self.pad_opaque[p_row + lx] = self.is_opaque(id);
                    }
                }
            }

            if has(7) {
                let base = 7 * CHUNK_BYTE_LEN;
                let p_row = p_y + 17 * PADDED_W + 1;
                for lx in 0..CHUNK_SIZE {
                    let id = self.neighbors_buf[base + (y_off | lx)];
                    if id != 0 {
                        self.pad_blocks[p_row + lx] = id;
                        self.pad_opaque[p_row + lx] = self.is_opaque(id);
                    }
                }
            }

            if has(3) {
                let base = 3 * CHUNK_BYTE_LEN;
                for lz in 0..CHUNK_SIZE {
                    let id = self.neighbors_buf[base + (y_off | (lz << 4) | 15)];
                    if id != 0 {
                        let p_idx = p_y + (lz + 1) * PADDED_W;
                        self.pad_blocks[p_idx] = id;
                        self.pad_opaque[p_idx] = self.is_opaque(id);
                    }
                }
            }

            if has(5) {
                let base = 5 * CHUNK_BYTE_LEN;
                for lz in 0..CHUNK_SIZE {
                    let id = self.neighbors_buf[base + (y_off | (lz << 4))];
                    if id != 0 {
                        let p_idx = p_y + (lz + 1) * PADDED_W + 17;
                        self.pad_blocks[p_idx] = id;
                        self.pad_opaque[p_idx] = self.is_opaque(id);
                    }
                }
            }

            if has(0) {
                let id = self.neighbor_block(present_mask, 0, y_off | (15 << 4) | 15);
                if id != 0 {
                    self.pad_blocks[p_y] = id;
                    self.pad_opaque[p_y] = self.is_opaque(id);
                }
            }
            if has(2) {
                let id = self.neighbor_block(present_mask, 2, y_off | (15 << 4));
                if id != 0 {
                    self.pad_blocks[p_y + 17] = id;
                    self.pad_opaque[p_y + 17] = self.is_opaque(id);
                }
            }
            if has(6) {
                let id = self.neighbor_block(present_mask, 6, y_off | 15);
                if id != 0 {
                    self.pad_blocks[p_y + 17 * PADDED_W] = id;
                    self.pad_opaque[p_y + 17 * PADDED_W] = self.is_opaque(id);
                }
            }
            if has(8) {
                let id = self.neighbor_block(present_mask, 8, y_off);
                if id != 0 {
                    self.pad_blocks[p_y + 17 * PADDED_W + 17] = id;
                    self.pad_opaque[p_y + 17 * PADDED_W + 17] = self.is_opaque(id);
                }
            }
        }
    }

    #[allow(clippy::too_many_arguments)]
    pub fn build_chunk(
        &mut self,
        cx: i32,
        cz: i32,
        present_mask: u32,
        is_nether: bool,
        max_non_air_y: i32,
        halo_max_y: i32,
        halo_min_em_y: i32,
        halo_max_em_y: i32,
        slice_lo: u32,
        slice_hi: u32,
        skip_water_for_fluid_extra: bool,
    ) -> u32 {
        self.opaque.reset();
        self.cutout.reset();
        self.water.reset();
        self.special_coords.clear();

        if (present_mask & (1u32 << 4)) == 0 {
            return 0;
        }

        // 1. 3D RGB Block-Light BFS + Skylight Columns & Lateral Spill in Rust
        self.compute_chunk_lighting(present_mask, is_nether, halo_max_y, halo_min_em_y, halo_max_em_y);

        // 2. Pack 18x66x18 flat padded block & opacity halo in Rust
        self.fill_padded_halo(present_mask, halo_max_y);

        let start_x = cx * CHUNK_SIZE as i32;
        let start_z = cz * CHUNK_SIZE as i32;
        let max_y = max_non_air_y.clamp(0, (CHUNK_HEIGHT - 1) as i32) as usize;

        // 3. Pass 1: Non-opaque cubes (leaves, glass, ice, lava, water) + cross flora
        let (has_flat_water, flat_water_min_y, flat_water_max_y) = self.run_non_opaque_pass(
            start_x,
            start_z,
            is_nether,
            max_y,
            slice_lo,
            slice_hi,
            skip_water_for_fluid_extra,
        );

        // 4. Pass 2: Full-opaque 2D-slice Greedy Meshing + Smooth AO + Smooth RGB Lighting
        self.run_opaque_greedy_pass(start_x, start_z, is_nether, max_y, slice_lo, slice_hi);

        // 5. Pass 2B: Capped 4x4 Greedy Flat Water surfaces
        if has_flat_water && !skip_water_for_fluid_extra {
            self.run_flat_water_greedy_pass(
                start_x,
                start_z,
                is_nether,
                flat_water_min_y,
                flat_water_max_y,
                slice_lo,
                slice_hi,
            );
        }

        // 6. Finalize analytical bounds
        self.opaque.finalize_bounds();
        self.cutout.finalize_bounds();
        self.water.finalize_bounds();

        let verts = self.opaque.vertex_count + self.cutout.vertex_count + self.water.vertex_count;
        let inds = (self.opaque.indices.len() + self.cutout.indices.len() + self.water.indices.len()) as u32;
        self.chunks_meshed = self.chunks_meshed.wrapping_add(1);
        self.vertices_built = self.vertices_built.wrapping_add(verts);
        self.indices_built = self.indices_built.wrapping_add(inds);

        verts
    }

    #[allow(clippy::too_many_arguments)]
    fn run_non_opaque_pass(
        &mut self,
        start_x: i32,
        start_z: i32,
        is_nether: bool,
        max_y: usize,
        slice_lo: u32,
        slice_hi: u32,
        skip_water_for_fluid_extra: bool,
    ) -> (bool, usize, usize) {
        let center_base = 4 * CHUNK_BYTE_LEN;
        let top_sky_value: u8 = if is_nether { 5 } else { 15 };

        let mut has_flat_water = false;
        let mut flat_water_min_y = CHUNK_HEIGHT;
        let mut flat_water_max_y = 0usize;

        for y in 0..=max_y {
            let slice_bit = if y < 32 {
                slice_lo & (1u32 << y)
            } else {
                slice_hi & (1u32 << (y - 32))
            };
            if slice_bit == 0 {
                continue;
            }

            let y_offset = y << 8;
            let p_y = (y + 1) * PADDED_SLICE;
            let l_y = y * LIGHT_GRID_SLICE;

            for lz in 0..CHUNK_SIZE {
                let wz = start_z + lz as i32;
                let z_offset = y_offset | (lz << 4);
                let p_row = p_y + (lz + 1) * PADDED_W + 1;
                let l_row = l_y + (lz + LIGHT_HALO) * LIGHT_GRID_W + LIGHT_HALO;

                for lx in 0..CHUNK_SIZE {
                    let id = self.neighbors_buf[center_base + (z_offset | lx)];
                    if id == 0 {
                        continue;
                    }
                    let meta = self.block_meta[id as usize];
                    if (meta.flags & MFLAG_FULL_OPAQUE_CUBE) != 0 {
                        continue;
                    }
                    if (meta.flags & MFLAG_HAS_FACES) == 0 {
                        continue;
                    }

                    let wx = start_x + lx as i32;
                    let l_idx = l_row + lx;
                    let center_light = if self.has_block_light {
                        self.block_levels[l_idx]
                    } else {
                        0
                    };
                    let center_sky = self.sky_levels[l_idx];

                    // Cross-billboard flora (TallGrass, flowers, saplings) emitted directly in Rust!
                    if (meta.flags & MFLAG_CROSS) != 0 {
                        let is_tall_grass = (meta.flags & MFLAG_TALL_GRASS) != 0;
                        let side_tile = meta.face_tiles[2];
                        self.emit_cross_billboard(
                            wx,
                            y as i32,
                            wz,
                            side_tile,
                            is_tall_grass,
                            center_light,
                            center_sky,
                            is_nether,
                        );
                        continue;
                    }

                    // Rare non-cube interactive blocks (torches, fences, slabs, stairs, pistons, rails...)
                    if (meta.flags & MFLAG_SPECIAL_SHAPE) != 0 {
                        self.special_coords
                            .push(((y << 8) | (lz << 4) | lx) as u16);
                        continue;
                    }

                    let is_water = (meta.flags & MFLAG_WATER) != 0;
                    let is_lava = (meta.flags & MFLAG_LAVA) != 0;
                    let is_liquid = (meta.flags & MFLAG_LIQUID) != 0;
                    if is_liquid && skip_water_for_fluid_extra {
                        self.special_coords
                            .push(((y << 8) | (lz << 4) | lx) as u16);
                        continue;
                    }

                    let is_glass = (meta.flags & MFLAG_GLASS) != 0;
                    let is_ice = (meta.flags & MFLAG_ICE) != 0;
                    let is_leaves = (meta.flags & MFLAG_LEAVES) != 0;
                    let is_emissive = meta.emission > 0;
                    let target_layer: u8 = if is_water {
                        2
                    } else if is_lava {
                        0
                    } else {
                        1
                    };
                    let use_tile_rect = is_lava;
                    let use_sway = !is_water && !is_lava;
                    let p_center = p_row + lx;
                    let above_same_liquid = is_liquid && self.pad_blocks[p_center + PADDED_SLICE] == id;
                    let liquid_top_y: f32 = if is_liquid {
                        if above_same_liquid { 1.0 } else { 0.88 }
                    } else {
                        1.0
                    };

                    for fi in 0..6usize {
                        let face = FACES[fi];
                        let nlx = lx as i32 + face.dir[0];
                        let nly = y as i32 + face.dir[1];
                        let nlz = lz as i32 + face.dir[2];
                        let p_n = (p_center as isize
                            + face.dir[0] as isize
                            + (face.dir[2] as isize) * (PADDED_W as isize)
                            + (face.dir[1] as isize) * (PADDED_SLICE as isize))
                            as usize;
                        let neighbor = self.pad_blocks[p_n];

                        if is_liquid {
                            if self.pad_opaque[p_n] == 1 {
                                continue;
                            }
                            if neighbor == id {
                                if fi == 0 || fi == 1 {
                                    continue;
                                }
                                let n_above_same = self.pad_blocks[p_n + PADDED_SLICE] == id;
                                let n_top_y = if n_above_same { 1.0 } else { 0.88 };
                                if liquid_top_y <= n_top_y + 0.02 {
                                    continue;
                                }
                            }
                            if is_water && fi == 0 && !above_same_liquid {
                                has_flat_water = true;
                                if y < flat_water_min_y {
                                    flat_water_min_y = y;
                                }
                                if y > flat_water_max_y {
                                    flat_water_max_y = y;
                                }
                                continue;
                            }
                        } else {
                            if is_glass && neighbor == id {
                                continue;
                            }
                            if is_ice && neighbor == id {
                                continue;
                            }
                            if self.pad_opaque[p_n] == 1 {
                                continue;
                            }
                        }

                        let tile = meta.face_tiles[fi];
                        let (face_light, face_sky) = if is_emissive {
                            (15u8, 15u8)
                        } else if nly < 0 {
                            (0u8, 0u8)
                        } else if (nly as usize) < CHUNK_HEIGHT {
                            let nl_idx = (nly as usize) * LIGHT_GRID_SLICE
                                + ((nlz + LIGHT_HALO as i32) as usize) * LIGHT_GRID_W
                                + ((nlx + LIGHT_HALO as i32) as usize);
                            (
                                if self.has_block_light {
                                    self.block_levels[nl_idx]
                                } else {
                                    0
                                },
                                self.sky_levels[nl_idx],
                            )
                        } else {
                            (0u8, top_sky_value)
                        };

                        let foliage_tint = is_leaves || ((meta.flags & MFLAG_GRASS) != 0 && fi == 0);
                        let leaf_sway = if use_sway && is_leaves { 0.24 } else { 0.0 };

                        self.emit_single_face(
                            target_layer,
                            use_tile_rect,
                            fi,
                            tile,
                            wx,
                            y as i32,
                            wz,
                            nlx,
                            nly,
                            nlz,
                            is_liquid,
                            is_emissive,
                            foliage_tint,
                            leaf_sway,
                            liquid_top_y,
                            face_light,
                            face_sky,
                            is_nether,
                            top_sky_value,
                        );
                    }
                }
            }
        }

        (has_flat_water, flat_water_min_y, flat_water_max_y)
    }
}
