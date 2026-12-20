impl LiveMeshEngine {

    #[allow(clippy::too_many_arguments)]
    fn run_flat_water_greedy_pass(
        &mut self,
        start_x: i32,
        start_z: i32,
        is_nether: bool,
        flat_water_min_y: usize,
        flat_water_max_y: usize,
        slice_lo: u32,
        slice_hi: u32,
    ) {
        const MAX_WATER_MERGE: usize = 4;
        let center_base = 4 * CHUNK_BYTE_LEN;
        let top_sky_value: u8 = if is_nether { 5 } else { 15 };
        let uv = self.tile_uvs[self.water_tile as usize];
        let top_shade = FACES[0].shade;

        for y in flat_water_min_y..=flat_water_max_y {
            let y_bit = if y < 32 {
                slice_lo & (1u32 << y)
            } else {
                slice_hi & (1u32 << (y - 32))
            };
            if y_bit == 0 {
                continue;
            }

            let mut any_water_in_slice = false;
            let y_offset = y << 8;
            let p_above_y = (y + 2) * PADDED_SLICE;
            let l_above_y = if y + 1 < CHUNK_HEIGHT {
                Some((y + 1) * LIGHT_GRID_SLICE)
            } else {
                None
            };

            for lz in 0..CHUNK_SIZE {
                let z_offset = y_offset | (lz << 4);
                let row_off = lz << 4;
                let p_row = p_above_y + (lz + 1) * PADDED_W + 1;
                let l_row = l_above_y.map(|ly| ly + (lz + LIGHT_HALO) * LIGHT_GRID_W + LIGHT_HALO);
                for lx in 0..CHUNK_SIZE {
                    let id = self.neighbors_buf[center_base + (z_offset | lx)];
                    if (self.block_meta[id as usize].flags & MFLAG_WATER) == 0 {
                        continue;
                    }
                    let above = self.pad_blocks[p_row + lx];
                    if (self.block_meta[above as usize].flags & MFLAG_WATER) != 0
                        || self.pad_opaque[p_row + lx] == 1
                    {
                        continue;
                    }
                    let face_light = if self.has_block_light {
                        l_row.map_or(0, |lr| self.block_levels[lr + lx])
                    } else {
                        0
                    };
                    let face_sky = l_row.map_or(top_sky_value, |lr| self.sky_levels[lr + lx]);
                    let cell = row_off + lx;
                    self.greedy_mask[cell] =
                        (((face_light as i32) & 0xf) << 5) | (((face_sky as i32) & 0xf) << 1) | 1;
                    self.greedy_light[cell] = face_light;
                    self.greedy_sky[cell] = face_sky;
                    any_water_in_slice = true;
                }
            }

            if !any_water_in_slice {
                continue;
            }

            let py = y as f32 + 0.88;
            for lz in 0..CHUNK_SIZE {
                let v_row = lz << 4;
                let mut lx = 0usize;
                while lx < CHUNK_SIZE {
                    let cell = v_row + lx;
                    let key = self.greedy_mask[cell];
                    if key == 0 {
                        lx += 1;
                        continue;
                    }

                    let mut w = 1usize;
                    while w < MAX_WATER_MERGE
                        && lx + w < CHUNK_SIZE
                        && self.greedy_mask[cell + w] == key
                    {
                        w += 1;
                    }

                    let mut h = 1usize;
                    'outer_water_h: while h < MAX_WATER_MERGE && lz + h < CHUNK_SIZE {
                        let next_row = ((lz + h) << 4) + lx;
                        for k in 0..w {
                            if self.greedy_mask[next_row + k] != key {
                                break 'outer_water_h;
                            }
                        }
                        h += 1;
                    }

                    for dz in 0..h {
                        let clear_row = ((lz + dz) << 4) + lx;
                        for dx in 0..w {
                            self.greedy_mask[clear_row + dx] = 0;
                        }
                    }

                    let face_light = self.greedy_light[cell];
                    let face_sky = self.greedy_sky[cell];
                    let base_x = start_x + lx as i32;
                    let base_z = start_z + lz as i32;

                    let mut rgb = compute_voxel_vertex_tint(
                        top_shade,
                        1.0,
                        true,
                        false,
                        base_x,
                        base_z,
                        false,
                        false,
                        face_sky as f32,
                        is_nether,
                    );
                    if face_light > 0 {
                        if let Some(ly) = l_above_y {
                            let wl_idx =
                                ly + (lz + LIGHT_HALO) * LIGHT_GRID_W + (lx + LIGHT_HALO);
                            apply_colored_block_light_tint(
                                &mut rgb,
                                self.light_r[wl_idx] as f32,
                                self.light_g[wl_idx] as f32,
                                self.light_b[wl_idx] as f32,
                            );
                        }
                    }

                    let bx = base_x as f32;
                    let bz = base_z as f32;
                    let wf = w as f32;
                    let hf = h as f32;
                    let base_vertex = self.water.vertex_count;
                    self.water.push_vertex(
                        bx, py, bz + hf, 0.0, 1.0, 0.0, uv.u0, uv.v0, uv.u0, uv.v0, uv.u_span,
                        uv.v_span, rgb[0], rgb[1], rgb[2], 0.0,
                    );
                    self.water.push_vertex(
                        bx + wf, py, bz + hf, 0.0, 1.0, 0.0, uv.u1, uv.v0, uv.u0, uv.v0, uv.u_span,
                        uv.v_span, rgb[0], rgb[1], rgb[2], 0.0,
                    );
                    self.water.push_vertex(
                        bx + wf, py, bz, 0.0, 1.0, 0.0, uv.u1, uv.v1, uv.u0, uv.v0, uv.u_span,
                        uv.v_span, rgb[0], rgb[1], rgb[2], 0.0,
                    );
                    self.water.push_vertex(
                        bx, py, bz, 0.0, 1.0, 0.0, uv.u0, uv.v1, uv.u0, uv.v0, uv.u_span,
                        uv.v_span, rgb[0], rgb[1], rgb[2], 0.0,
                    );
                    self.water.push_quad_indices(base_vertex, false);

                    lx += w;
                }
            }
        }
    }
}

#[allow(clippy::too_many_arguments)]
fn emit_double_sided_quad(
    acc: &mut RustMeshBuffer,
    x0: f32,
    y0: f32,
    z0: f32,
    x1: f32,
    y1: f32,
    z1: f32,
    x2: f32,
    y2: f32,
    z2: f32,
    x3: f32,
    y3: f32,
    z3: f32,
    nx: f32,
    ny: f32,
    nz: f32,
    u0: f32,
    v0: f32,
    u1: f32,
    v1: f32,
    rb: f32,
    gb: f32,
    bb: f32,
    rt: f32,
    gt: f32,
    bt: f32,
    sway_top: f32,
) {
    let base = acc.vertex_count;
    acc.push_vertex(x0, y0, z0, nx, ny, nz, u0, v0, 0.0, 0.0, 0.0, 0.0, rb, gb, bb, 0.0);
    acc.push_vertex(x1, y1, z1, nx, ny, nz, u1, v0, 0.0, 0.0, 0.0, 0.0, rb, gb, bb, 0.0);
    acc.push_vertex(x2, y2, z2, nx, ny, nz, u1, v1, 0.0, 0.0, 0.0, 0.0, rt, gt, bt, sway_top);
    acc.push_vertex(x3, y3, z3, nx, ny, nz, u0, v1, 0.0, 0.0, 0.0, 0.0, rt, gt, bt, sway_top);
    acc.push_quad_indices(base, false);

    let base2 = acc.vertex_count;
    acc.push_vertex(x1, y1, z1, nx, ny, nz, u0, v0, 0.0, 0.0, 0.0, 0.0, rb, gb, bb, 0.0);
    acc.push_vertex(x0, y0, z0, nx, ny, nz, u1, v0, 0.0, 0.0, 0.0, 0.0, rb, gb, bb, 0.0);
    acc.push_vertex(x3, y3, z3, nx, ny, nz, u1, v1, 0.0, 0.0, 0.0, 0.0, rt, gt, bt, sway_top);
    acc.push_vertex(x2, y2, z2, nx, ny, nz, u0, v1, 0.0, 0.0, 0.0, 0.0, rt, gt, bt, sway_top);
    acc.push_quad_indices(base2, false);
}

#[inline]
fn hash2_int(x: i32, z: i32) -> f32 {
    let n = x
        .wrapping_mul(374_761_393)
        .wrapping_add(z.wrapping_mul(668_265_263)) as u32;
    let n = (n ^ (n >> 13)).wrapping_mul(1_274_126_177);
    ((n ^ (n >> 16)) as f64 / 4_294_967_296.0) as f32
}

#[inline]
#[allow(clippy::too_many_arguments)]
fn compute_voxel_vertex_tint(
    face_shade: f32,
    ao: f32,
    is_top: bool,
    is_bottom: bool,
    wx: i32,
    wz: i32,
    is_foliage: bool,
    is_emissive: bool,
    sky_light: f32,
    is_nether: bool,
) -> [f32; 3] {
    if is_emissive {
        return [1.1, 1.05, 0.98];
    }

    let sky_norm = if sky_light <= 0.0 {
        0.0
    } else if sky_light >= 15.0 {
        1.0
    } else {
        sky_light * (1.0 / 15.0)
    };
    let sky_factor = if is_nether {
        0.62 + sky_norm * 0.24
    } else {
        0.36 + sky_norm * sky_norm * 0.64
    };

    let base = face_shade * ao * sky_factor;
    let shadow_cool = (1.0 - ao) * 0.085;
    let warm_top = if is_top { 0.028 * ao * sky_norm } else { 0.0 };
    let cool_bottom = if is_bottom { 0.04 } else { 0.0 };

    let (mut r, mut g, mut b) = if is_nether {
        (
            base * (1.14 + warm_top),
            base * (0.86 - shadow_cool * 0.35),
            base * (0.8 - shadow_cool * 0.45),
        )
    } else {
        (
            base * (1.0 + warm_top - shadow_cool * 0.7 - cool_bottom * 0.8),
            base * (1.0 + warm_top * 0.4 - shadow_cool * 0.15 - cool_bottom * 0.2),
            base * (1.0 - warm_top * 0.7 + shadow_cool * 0.95 + cool_bottom * 0.65),
        )
    };

    if is_foliage {
        let cx = wx >> 2;
        let cz = wz >> 2;
        let patch = (hash2_int(cx, cz) - 0.5) * 0.08;
        let fine = (hash2_int(wx, wz) - 0.5) * 0.03;
        let delta = patch + fine;
        r *= 1.0 + delta * 0.95;
        g *= 1.0 + delta * 0.55;
        b *= 1.0 - delta * 0.65;
    }

    [
        r.clamp(0.14, 1.2),
        g.clamp(0.14, 1.2),
        b.clamp(0.14, 1.2),
    ]
}

#[inline]
fn compute_smooth_corner_light(
    center: f32,
    side1: f32,
    side2: f32,
    diag: f32,
    side1_opaque: u8,
    side2_opaque: u8,
    diag_opaque: u8,
) -> f32 {
    let mut sum = center;
    let mut count = 1.0f32;
    if side1_opaque == 0 {
        sum += side1;
        count += 1.0;
    }
    if side2_opaque == 0 {
        sum += side2;
        count += 1.0;
    }
    if (side1_opaque == 0 || side2_opaque == 0) && diag_opaque == 0 {
        sum += diag;
        count += 1.0;
    }
    sum / count
}

#[inline]
fn apply_colored_block_light_tint(rgb: &mut [f32; 3], light_r: f32, light_g: f32, light_b: f32) {
    if light_r <= 0.01 && light_g <= 0.01 && light_b <= 0.01 {
        return;
    }
    let inv_max = 1.0 / (MAX_BLOCK_LIGHT as f32);
    let tr = (light_r * inv_max).clamp(0.0, 1.0);
    let tg = (light_g * inv_max).clamp(0.0, 1.0);
    let tb = (light_b * inv_max).clamp(0.0, 1.0);
    let gr = tr * tr * 0.62 + tr * 0.16;
    let gg = tg * tg * 0.62 + tg * 0.16;
    let gb = tb * tb * 0.62 + tb * 0.16;
    rgb[0] = (rgb[0] + gr * 0.60).min(1.46);
    rgb[1] = (rgb[1] + gg * 0.56).min(1.42);
    rgb[2] = (rgb[2] + gb * 0.56).min(1.44);
}

#[inline]
fn apply_block_light_tint(rgb: &mut [f32; 3], block_light: f32) {
    if block_light <= 0.0 {
        return;
    }
    let t = (block_light * (1.0 / MAX_BLOCK_LIGHT as f32)).clamp(0.0, 1.0);
    let glow = t * t * 0.64 + t * 0.17;
    rgb[0] = (rgb[0] + glow * 0.58).min(1.44);
    rgb[1] = (rgb[1] + glow * 0.40).min(1.36);
    rgb[2] = (rgb[2] + glow * 0.16).min(1.24);
}

#[cfg(test)]
mod tests {
    use super::*;

    fn setup_test_engine() -> LiveMeshEngine {
        let mut eng = LiveMeshEngine::default();
        // Tile 1 = stone, 2 = grass top, 3 = water, 4 = tall grass, 5 = glowstone
        for t in 0..16u32 {
            let u0 = (t as f32) / 16.0;
            eng.set_tile_uv(t, u0, 0.0, u0 + 1.0 / 16.0, 1.0 / 16.0);
        }
        // Block 1: Stone (full opaque)
        eng.set_block_meta(
            1,
            MFLAG_FULL_OPAQUE_CUBE | MFLAG_OPAQUE | MFLAG_HAS_FACES,
            0, 0, 0, 0, 1, 1, 1, 1,
        );
        // Block 2: Grass
        eng.set_block_meta(
            2,
            MFLAG_FULL_OPAQUE_CUBE | MFLAG_OPAQUE | MFLAG_GRASS | MFLAG_HAS_FACES,
            0, 0, 0, 0, 2, 1, 1, 1,
        );
        // Block 3: Water
        eng.set_block_meta(
            3,
            MFLAG_LIQUID | MFLAG_WATER | MFLAG_HAS_FACES,
            0, 0, 0, 0, 3, 3, 3, 3,
        );
        // Block 4: TallGrass (cross billboard)
        eng.set_block_meta(
            4,
            MFLAG_CROSS | MFLAG_TALL_GRASS | MFLAG_HAS_FACES,
            0, 0, 0, 0, 4, 4, 4, 4,
        );
        // Block 5: Glowstone (emissive full opaque)
        eng.set_block_meta(
            5,
            MFLAG_FULL_OPAQUE_CUBE | MFLAG_OPAQUE | MFLAG_HAS_FACES,
            15, 15, 11, 5, 5, 5, 5, 5,
        );
        eng
    }

    #[test]
    fn greedy_merges_flat_stone_slab_and_computes_analytical_bounds() {
        let mut eng = setup_test_engine();
        let center_base = 4 * CHUNK_BYTE_LEN;
        // Fill 16x16 flat stone slab at y = 10
        for lz in 0..16usize {
            for lx in 0..16usize {
                eng.neighbors_buf[center_base + ((10 << 8) | (lz << 4) | lx)] = 1;
            }
        }
        let verts = eng.build_chunk(0, 0, 1u32 << 4, false, 10, 10, 64, -1, 1u32 << 10, 0, false);
        assert!(verts > 0);
        // Floating 16x16 slab has 576 raw faces (2,304 verts); greedy meshing + skylight rings compresses by >90%
        assert!(eng.opaque.vertex_count >= 24 && eng.opaque.vertex_count <= 200);
        assert_eq!(eng.opaque.indices.len() % 6, 0);
        assert_eq!(eng.opaque.bounds[0], 0.0);
        assert_eq!(eng.opaque.bounds[1], 10.0);
        assert_eq!(eng.opaque.bounds[3], 16.0);
        assert_eq!(eng.opaque.bounds[4], 11.0);
        assert_eq!(eng.chunks_meshed, 1);
        assert_eq!(eng.light_grids_computed, 1);

        // Ground-level 16x16 slab at y = 0: 1 merged top quad (4) + 1 merged bottom quad (4) + 64 smooth-lit side quads (256) = 264
        eng.neighbors_buf[center_base..center_base + CHUNK_BYTE_LEN].fill(0);
        for lz in 0..16usize {
            for lx in 0..16usize {
                eng.neighbors_buf[center_base + ((lz << 4) | lx)] = 1;
            }
        }
        let ground_verts = eng.build_chunk(0, 0, 1u32 << 4, false, 0, 0, 64, -1, 1u32, 0, false);
        assert_eq!(ground_verts, 264);
        assert_eq!(eng.opaque.indices.len(), 396);
    }

    #[test]
    fn emits_rgb_block_light_flat_water_greedy_and_cross_billboard_flora() {
        let mut eng = setup_test_engine();
        let center_base = 4 * CHUNK_BYTE_LEN;
        // 8x8 flat water pool at y = 5
        for lz in 0..8usize {
            for lx in 0..8usize {
                eng.neighbors_buf[center_base + ((5 << 8) | (lz << 4) | lx)] = 3;
            }
        }
        // Tall grass cross billboard at (10, 6, 10)
        eng.neighbors_buf[center_base + ((6 << 8) | (10 << 4) | 10)] = 4;
        // Glowstone emitter at (12, 6, 12)
        eng.neighbors_buf[center_base + ((6 << 8) | (12 << 4) | 12)] = 5;

        let verts = eng.build_chunk(0, 0, 1u32 << 4, false, 6, 6, 6, 6, (1 << 5) | (1 << 6), 0, false);
        assert!(verts > 0);
        assert!(eng.has_block_light);
        // 8x8 water capped at 4x4 greedy -> 4 top quads (16 verts) + side faces
        assert!(eng.water.vertex_count >= 16);
        // Tall grass double-sided X-cross = 4 quads = 16 vertices with wind sway 0.82
        assert_eq!(eng.cutout.vertex_count, 16);
        assert!(eng.cutout.sways.iter().any(|&s| (s - 0.82).abs() < 0.001));
        // Glowstone emitted RGB light into neighboring air cell (11, 6, 12)
        let nl = 6 * LIGHT_GRID_SLICE + (12 + LIGHT_HALO) * LIGHT_GRID_W + (11 + LIGHT_HALO);
        assert_eq!(eng.block_levels[nl], 14);
        assert_eq!(eng.light_r[nl], 14);
        assert_eq!(eng.light_g[nl], 10);
        assert_eq!(eng.light_b[nl], 4);
    }
}
