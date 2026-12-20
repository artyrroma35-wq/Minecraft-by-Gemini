impl LiveMeshEngine {

    #[allow(clippy::too_many_arguments)]
    fn run_opaque_greedy_pass(
        &mut self,
        start_x: i32,
        start_z: i32,
        is_nether: bool,
        max_y: usize,
        slice_lo: u32,
        slice_hi: u32,
    ) {
        let center_base = 4 * CHUNK_BYTE_LEN;
        let top_sky_value: u8 = if is_nether { 5 } else { 15 };
        let slice_count_h = max_y + 1;

        for fi in 0..6usize {
            let face = FACES[fi];
            let is_y_face = fi == 0 || fi == 1;
            let is_x_face = fi == 2 || fi == 3;
            let is_top = fi == 0;
            let is_bottom = fi == 1;
            let check_sky_grad = !is_bottom;
            let dir_x = face.dir[0];
            let dir_y = face.dir[1];
            let dir_z = face.dir[2];
            let dir_xf = dir_x as f32;
            let dir_yf = dir_y as f32;
            let dir_zf = dir_z as f32;
            let face_shade = face.shade;

            let p_dir = dir_x as isize
                + (dir_z as isize) * (PADDED_W as isize)
                + (dir_y as isize) * (PADDED_SLICE as isize);
            let p_u = face.u_axis[0] as isize
                + (face.u_axis[2] as isize) * (PADDED_W as isize)
                + (face.u_axis[1] as isize) * (PADDED_SLICE as isize);
            let p_v = face.v_axis[0] as isize
                + (face.v_axis[2] as isize) * (PADDED_W as isize)
                + (face.v_axis[1] as isize) * (PADDED_SLICE as isize);
            let p_neg_u = -p_u;
            let p_neg_v = -p_v;
            let p_d0 = p_neg_u + p_neg_v;
            let p_d1 = p_u + p_neg_v;
            let p_d2 = p_u + p_v;
            let p_d3 = p_neg_u + p_v;

            let l_u = face.u_axis[0] as isize
                + (face.u_axis[2] as isize) * (LIGHT_GRID_W as isize)
                + (face.u_axis[1] as isize) * (LIGHT_GRID_SLICE as isize);
            let l_v = face.v_axis[0] as isize
                + (face.v_axis[2] as isize) * (LIGHT_GRID_W as isize)
                + (face.v_axis[1] as isize) * (LIGHT_GRID_SLICE as isize);
            let l_neg_u = -l_u;
            let l_neg_v = -l_v;
            let l_d0 = l_neg_u + l_neg_v;
            let l_d1 = l_u + l_neg_v;
            let l_d2 = l_u + l_v;
            let l_d3 = l_neg_u + l_v;

            let d_limit = if is_y_face { slice_count_h } else { CHUNK_SIZE };
            let u_limit = CHUNK_SIZE;
            let v_limit = if is_y_face { CHUNK_SIZE } else { slice_count_h };

            let c_step: usize = if is_x_face { 16 } else { 1 };
            let p_step: isize = if is_x_face { PADDED_W as isize } else { 1 };
            let l_step: isize = if is_x_face { LIGHT_GRID_W as isize } else { 1 };

            for d in 0..d_limit {
                if is_y_face {
                    let y_bit = if d < 32 {
                        slice_lo & (1u32 << d)
                    } else {
                        slice_hi & (1u32 << (d - 32))
                    };
                    if y_bit == 0 {
                        continue;
                    }
                }

                let mut any_face_in_slice = false;

                for v in 0..v_limit {
                    if !is_y_face {
                        let y_bit = if v < 32 {
                            slice_lo & (1u32 << v)
                        } else {
                            slice_hi & (1u32 << (v - 32))
                        };
                        if y_bit == 0 {
                            continue;
                        }
                    }

                    let row_off = v * u_limit;
                    let y = if is_y_face { d } else { v };
                    let nly = y as i32 + dir_y;
                    let y_in_light_bounds = nly >= 0 && (nly as usize) < CHUNK_HEIGHT;
                    let out_of_bounds_sky: u8 = if nly >= CHUNK_HEIGHT as i32 {
                        top_sky_value
                    } else {
                        0
                    };
                    let has_v_below = if is_y_face { y_in_light_bounds } else { y > 0 };
                    let has_v_above = if is_y_face {
                        y_in_light_bounds
                    } else {
                        y + 1 < CHUNK_HEIGHT
                    };
                    let y_off = y << 8;
                    let p_y = ((y + 1) * PADDED_SLICE) as isize;
                    let l_ny = if y_in_light_bounds {
                        ((nly as usize) * LIGHT_GRID_SLICE) as isize
                    } else {
                        0
                    };

                    let (mut c_idx, mut p_n, mut l_n): (usize, isize, isize) = if is_y_face {
                        (
                            y_off | (v << 4),
                            p_y + ((v + 1) * PADDED_W + 1) as isize + p_dir,
                            if y_in_light_bounds {
                                l_ny + ((v as i32 + dir_z + LIGHT_HALO as i32) as isize)
                                    * (LIGHT_GRID_W as isize)
                                    + (dir_x + LIGHT_HALO as i32) as isize
                            } else {
                                -1
                            },
                        )
                    } else if is_x_face {
                        (
                            y_off | d,
                            p_y + (PADDED_W + d + 1) as isize + p_dir,
                            if y_in_light_bounds {
                                l_ny + ((dir_z + LIGHT_HALO as i32) as isize)
                                    * (LIGHT_GRID_W as isize)
                                    + (d as i32 + dir_x + LIGHT_HALO as i32) as isize
                            } else {
                                -1
                            },
                        )
                    } else {
                        (
                            y_off | (d << 4),
                            p_y + ((d + 1) * PADDED_W + 1) as isize + p_dir,
                            if y_in_light_bounds {
                                l_ny + ((d as i32 + dir_z + LIGHT_HALO as i32) as isize)
                                    * (LIGHT_GRID_W as isize)
                                    + (dir_x + LIGHT_HALO as i32) as isize
                            } else {
                                -1
                            },
                        )
                    };

                    for u in 0..u_limit {
                        let id = self.neighbors_buf[center_base + c_idx];
                        let meta = self.block_meta[id as usize];

                        if (meta.flags & MFLAG_FULL_OPAQUE_CUBE) != 0
                            && self.pad_opaque[p_n as usize] == 0
                        {
                            let tile = meta.face_tiles[fi];
                            let is_emissive = meta.emission > 0;

                            if is_emissive {
                                let cell = row_off + u;
                                self.greedy_mask[cell] =
                                    ((tile as i32) << 12) | (15 << 8) | (15 << 4) | (3 << 2) | 2 | 1;
                                self.greedy_tile[cell] = tile as u16;
                                self.greedy_light[cell] = 15;
                                self.greedy_sky[cell] = 15;
                                self.greedy_ao[cell] = 3;
                                self.greedy_emissive[cell] = 1;
                                self.greedy_foliage[cell] = 0;
                                any_face_in_slice = true;
                            } else {
                                let foliage_tint = is_top && (meta.flags & MFLAG_GRASS) != 0;

                                let s_u0 = self.pad_opaque[(p_n + p_neg_u) as usize];
                                let s_u1 = self.pad_opaque[(p_n + p_u) as usize];
                                let s_v0 = self.pad_opaque[(p_n + p_neg_v) as usize];
                                let s_v1 = self.pad_opaque[(p_n + p_v) as usize];
                                let d0 = self.pad_opaque[(p_n + p_d0) as usize];
                                let d1 = self.pad_opaque[(p_n + p_d1) as usize];
                                let d2 = self.pad_opaque[(p_n + p_d2) as usize];
                                let d3 = self.pad_opaque[(p_n + p_d3) as usize];

                                let ao0 = if (s_u0 & s_v0) != 0 { 0 } else { 3 - s_u0 - s_v0 - d0 };
                                let ao1 = if (s_u1 & s_v0) != 0 { 0 } else { 3 - s_u1 - s_v0 - d1 };
                                let ao2 = if (s_u1 & s_v1) != 0 { 0 } else { 3 - s_u1 - s_v1 - d2 };
                                let ao3 = if (s_u0 & s_v1) != 0 { 0 } else { 3 - s_u0 - s_v1 - d3 };

                                let face_sky = if y_in_light_bounds {
                                    self.sky_levels[l_n as usize]
                                } else {
                                    out_of_bounds_sky
                                };
                                let face_light = if self.has_block_light && y_in_light_bounds {
                                    self.block_levels[l_n as usize]
                                } else {
                                    0
                                };

                                let (mut sky_u0, mut sky_u1, mut sky_v0, mut sky_v1) = (0u8, 0u8, 0u8, 0u8);
                                let (mut sky_d0, mut sky_d1, mut sky_d2, mut sky_d3) = (0u8, 0u8, 0u8, 0u8);
                                if y_in_light_bounds {
                                    if s_u0 == 0 {
                                        sky_u0 = self.sky_levels[(l_n + l_neg_u) as usize];
                                    }
                                    if s_u1 == 0 {
                                        sky_u1 = self.sky_levels[(l_n + l_u) as usize];
                                    }
                                    if has_v_below {
                                        if s_v0 == 0 {
                                            sky_v0 = self.sky_levels[(l_n + l_neg_v) as usize];
                                        }
                                        if d0 == 0 {
                                            sky_d0 = self.sky_levels[(l_n + l_d0) as usize];
                                        }
                                        if d1 == 0 {
                                            sky_d1 = self.sky_levels[(l_n + l_d1) as usize];
                                        }
                                    }
                                    if has_v_above {
                                        if s_v1 == 0 {
                                            sky_v1 = self.sky_levels[(l_n + l_v) as usize];
                                        }
                                        if d2 == 0 {
                                            sky_d2 = self.sky_levels[(l_n + l_d2) as usize];
                                        }
                                        if d3 == 0 {
                                            sky_d3 = self.sky_levels[(l_n + l_d3) as usize];
                                        }
                                    } else if !is_y_face {
                                        if s_v1 == 0 {
                                            sky_v1 = top_sky_value;
                                        }
                                        if d2 == 0 {
                                            sky_d2 = top_sky_value;
                                        }
                                        if d3 == 0 {
                                            sky_d3 = top_sky_value;
                                        }
                                    }
                                } else if out_of_bounds_sky > 0 {
                                    if s_u0 == 0 { sky_u0 = out_of_bounds_sky; }
                                    if s_u1 == 0 { sky_u1 = out_of_bounds_sky; }
                                    if s_v0 == 0 { sky_v0 = out_of_bounds_sky; }
                                    if s_v1 == 0 { sky_v1 = out_of_bounds_sky; }
                                    if d0 == 0 { sky_d0 = out_of_bounds_sky; }
                                    if d1 == 0 { sky_d1 = out_of_bounds_sky; }
                                    if d2 == 0 { sky_d2 = out_of_bounds_sky; }
                                    if d3 == 0 { sky_d3 = out_of_bounds_sky; }
                                }

                                let (mut bl_u0, mut bl_u1, mut bl_v0, mut bl_v1) = (0u8, 0u8, 0u8, 0u8);
                                let (mut bl_d0, mut bl_d1, mut bl_d2, mut bl_d3) = (0u8, 0u8, 0u8, 0u8);
                                let mut any_bl = face_light > 0;
                                if self.has_block_light && y_in_light_bounds {
                                    if s_u0 == 0 {
                                        bl_u0 = self.block_levels[(l_n + l_neg_u) as usize];
                                        if bl_u0 > 0 { any_bl = true; }
                                    }
                                    if s_u1 == 0 {
                                        bl_u1 = self.block_levels[(l_n + l_u) as usize];
                                        if bl_u1 > 0 { any_bl = true; }
                                    }
                                    if has_v_below {
                                        if s_v0 == 0 {
                                            bl_v0 = self.block_levels[(l_n + l_neg_v) as usize];
                                            if bl_v0 > 0 { any_bl = true; }
                                        }
                                        if d0 == 0 {
                                            bl_d0 = self.block_levels[(l_n + l_d0) as usize];
                                            if bl_d0 > 0 { any_bl = true; }
                                        }
                                        if d1 == 0 {
                                            bl_d1 = self.block_levels[(l_n + l_d1) as usize];
                                            if bl_d1 > 0 { any_bl = true; }
                                        }
                                    }
                                    if has_v_above {
                                        if s_v1 == 0 {
                                            bl_v1 = self.block_levels[(l_n + l_v) as usize];
                                            if bl_v1 > 0 { any_bl = true; }
                                        }
                                        if d2 == 0 {
                                            bl_d2 = self.block_levels[(l_n + l_d2) as usize];
                                            if bl_d2 > 0 { any_bl = true; }
                                        }
                                        if d3 == 0 {
                                            bl_d3 = self.block_levels[(l_n + l_d3) as usize];
                                            if bl_d3 > 0 { any_bl = true; }
                                        }
                                    }
                                }

                                let mut is_uniform = !any_bl && ao0 == ao1 && ao0 == ao2 && ao0 == ao3;
                                if is_uniform
                                    && check_sky_grad
                                    && ((s_u0 == 0 && sky_u0 != face_sky)
                                        || (s_u1 == 0 && sky_u1 != face_sky)
                                        || (s_v0 == 0 && sky_v0 != face_sky)
                                        || (s_v1 == 0 && sky_v1 != face_sky)
                                        || (d0 == 0 && sky_d0 != face_sky)
                                        || (d1 == 0 && sky_d1 != face_sky)
                                        || (d2 == 0 && sky_d2 != face_sky)
                                        || (d3 == 0 && sky_d3 != face_sky))
                                {
                                    is_uniform = false;
                                }

                                let lx = if is_x_face { d } else { u };
                                let lz = if is_y_face {
                                    v
                                } else if is_x_face {
                                    u
                                } else {
                                    d
                                };

                                if is_uniform {
                                    let foliage_patch_bits: i32 = if foliage_tint {
                                        (1 << 20)
                                            | ((((lx >> 2) & 3) | (((lz >> 2) & 3) << 2)) << 21)
                                                as i32
                                    } else {
                                        0
                                    };
                                    let cell = row_off + u;
                                    self.greedy_mask[cell] = foliage_patch_bits
                                        | ((tile as i32) << 12)
                                        | ((face_sky as i32 & 0xf) << 4)
                                        | ((ao0 as i32 & 0x3) << 2)
                                        | 1;
                                    self.greedy_tile[cell] = tile as u16;
                                    self.greedy_light[cell] = 0;
                                    self.greedy_sky[cell] = face_sky;
                                    self.greedy_ao[cell] = ao0;
                                    self.greedy_emissive[cell] = 0;
                                    self.greedy_foliage[cell] = u8::from(foliage_tint);
                                    any_face_in_slice = true;
                                } else {
                                    // Non-uniform face: emit directly with smooth AO + smooth RGB lighting
                                    let wx = start_x + lx as i32;
                                    let wz = start_z + lz as i32;
                                    let uv = self.tile_uvs[tile as usize];

                                    let o0u = s_u0 == 0;
                                    let o0v = s_v0 == 0;
                                    let o0d = (o0u || o0v) && d0 == 0;
                                    let c0_inv =
                                        1.0 / (1 + u8::from(o0u) + u8::from(o0v) + u8::from(o0d)) as f32;
                                    let c_sky0 = (face_sky as f32
                                        + if o0u { sky_u0 as f32 } else { 0.0 }
                                        + if o0v { sky_v0 as f32 } else { 0.0 }
                                        + if o0d { sky_d0 as f32 } else { 0.0 })
                                        * c0_inv;

                                    let o1u = s_u1 == 0;
                                    let o1v = o0v;
                                    let o1d = (o1u || o1v) && d1 == 0;
                                    let c1_inv =
                                        1.0 / (1 + u8::from(o1u) + u8::from(o1v) + u8::from(o1d)) as f32;
                                    let c_sky1 = (face_sky as f32
                                        + if o1u { sky_u1 as f32 } else { 0.0 }
                                        + if o1v { sky_v0 as f32 } else { 0.0 }
                                        + if o1d { sky_d1 as f32 } else { 0.0 })
                                        * c1_inv;

                                    let o2u = o1u;
                                    let o2v = s_v1 == 0;
                                    let o2d = (o2u || o2v) && d2 == 0;
                                    let c2_inv =
                                        1.0 / (1 + u8::from(o2u) + u8::from(o2v) + u8::from(o2d)) as f32;
                                    let c_sky2 = (face_sky as f32
                                        + if o2u { sky_u1 as f32 } else { 0.0 }
                                        + if o2v { sky_v1 as f32 } else { 0.0 }
                                        + if o2d { sky_d2 as f32 } else { 0.0 })
                                        * c2_inv;

                                    let o3u = o0u;
                                    let o3v = o2v;
                                    let o3d = (o3u || o3v) && d3 == 0;
                                    let c3_inv =
                                        1.0 / (1 + u8::from(o3u) + u8::from(o3v) + u8::from(o3d)) as f32;
                                    let c_sky3 = (face_sky as f32
                                        + if o3u { sky_u0 as f32 } else { 0.0 }
                                        + if o3v { sky_v1 as f32 } else { 0.0 }
                                        + if o3d { sky_d3 as f32 } else { 0.0 })
                                        * c3_inv;

                                    let f_ao0 = AO_CURVE[ao0 as usize];
                                    let f_ao1 = AO_CURVE[ao1 as usize];
                                    let f_ao2 = AO_CURVE[ao2 as usize];
                                    let f_ao3 = AO_CURVE[ao3 as usize];

                                    let (mut c_bl0, mut c_bl1, mut c_bl2, mut c_bl3) = (0.0f32, 0.0f32, 0.0f32, 0.0f32);
                                    let (mut r0, mut g0, mut b0) = (0.0f32, 0.0f32, 0.0f32);
                                    let (mut r1, mut g1, mut b1) = (0.0f32, 0.0f32, 0.0f32);
                                    let (mut r2, mut g2, mut b2) = (0.0f32, 0.0f32, 0.0f32);
                                    let (mut r3, mut g3, mut b3) = (0.0f32, 0.0f32, 0.0f32);

                                    if any_bl && y_in_light_bounds {
                                        c_bl0 = (face_light as f32
                                            + if o0u { bl_u0 as f32 } else { 0.0 }
                                            + if o0v { bl_v0 as f32 } else { 0.0 }
                                            + if o0d { bl_d0 as f32 } else { 0.0 })
                                            * c0_inv;
                                        c_bl1 = (face_light as f32
                                            + if o1u { bl_u1 as f32 } else { 0.0 }
                                            + if o1v { bl_v0 as f32 } else { 0.0 }
                                            + if o1d { bl_d1 as f32 } else { 0.0 })
                                            * c1_inv;
                                        c_bl2 = (face_light as f32
                                            + if o2u { bl_u1 as f32 } else { 0.0 }
                                            + if o2v { bl_v1 as f32 } else { 0.0 }
                                            + if o2d { bl_d2 as f32 } else { 0.0 })
                                            * c2_inv;
                                        c_bl3 = (face_light as f32
                                            + if o3u { bl_u0 as f32 } else { 0.0 }
                                            + if o3v { bl_v1 as f32 } else { 0.0 }
                                            + if o3d { bl_d3 as f32 } else { 0.0 })
                                            * c3_inv;

                                        let f_r = self.light_r[l_n as usize] as f32;
                                        let f_g = self.light_g[l_n as usize] as f32;
                                        let f_b = self.light_b[l_n as usize] as f32;

                                        let (r_u0, g_u0, b_u0) = if o0u {
                                            let i = (l_n + l_neg_u) as usize;
                                            (self.light_r[i] as f32, self.light_g[i] as f32, self.light_b[i] as f32)
                                        } else {
                                            (0.0, 0.0, 0.0)
                                        };
                                        let (r_u1, g_u1, b_u1) = if o1u {
                                            let i = (l_n + l_u) as usize;
                                            (self.light_r[i] as f32, self.light_g[i] as f32, self.light_b[i] as f32)
                                        } else {
                                            (0.0, 0.0, 0.0)
                                        };
                                        let (r_v0, g_v0, b_v0) = if has_v_below && o0v {
                                            let i = (l_n + l_neg_v) as usize;
                                            (self.light_r[i] as f32, self.light_g[i] as f32, self.light_b[i] as f32)
                                        } else {
                                            (0.0, 0.0, 0.0)
                                        };
                                        let (r_v1, g_v1, b_v1) = if has_v_above && o2v {
                                            let i = (l_n + l_v) as usize;
                                            (self.light_r[i] as f32, self.light_g[i] as f32, self.light_b[i] as f32)
                                        } else {
                                            (0.0, 0.0, 0.0)
                                        };

                                        if c_bl0 > 0.01 {
                                            let (rd, gd, bd) = if has_v_below && o0d {
                                                let i = (l_n + l_d0) as usize;
                                                (self.light_r[i] as f32, self.light_g[i] as f32, self.light_b[i] as f32)
                                            } else {
                                                (0.0, 0.0, 0.0)
                                            };
                                            r0 = (f_r + r_u0 + r_v0 + rd) * c0_inv;
                                            g0 = (f_g + g_u0 + g_v0 + gd) * c0_inv;
                                            b0 = (f_b + b_u0 + b_v0 + bd) * c0_inv;
                                        }
                                        if c_bl1 > 0.01 {
                                            let (rd, gd, bd) = if has_v_below && o1d {
                                                let i = (l_n + l_d1) as usize;
                                                (self.light_r[i] as f32, self.light_g[i] as f32, self.light_b[i] as f32)
                                            } else {
                                                (0.0, 0.0, 0.0)
                                            };
                                            r1 = (f_r + r_u1 + r_v0 + rd) * c1_inv;
                                            g1 = (f_g + g_u1 + g_v0 + gd) * c1_inv;
                                            b1 = (f_b + b_u1 + b_v0 + bd) * c1_inv;
                                        }
                                        if c_bl2 > 0.01 {
                                            let (rd, gd, bd) = if has_v_above && o2d {
                                                let i = (l_n + l_d2) as usize;
                                                (self.light_r[i] as f32, self.light_g[i] as f32, self.light_b[i] as f32)
                                            } else {
                                                (0.0, 0.0, 0.0)
                                            };
                                            r2 = (f_r + r_u1 + r_v1 + rd) * c2_inv;
                                            g2 = (f_g + g_u1 + g_v1 + gd) * c2_inv;
                                            b2 = (f_b + b_u1 + b_v1 + bd) * c2_inv;
                                        }
                                        if c_bl3 > 0.01 {
                                            let (rd, gd, bd) = if has_v_above && o3d {
                                                let i = (l_n + l_d3) as usize;
                                                (self.light_r[i] as f32, self.light_g[i] as f32, self.light_b[i] as f32)
                                            } else {
                                                (0.0, 0.0, 0.0)
                                            };
                                            r3 = (f_r + r_u0 + r_v1 + rd) * c3_inv;
                                            g3 = (f_g + g_u0 + g_v1 + gd) * c3_inv;
                                            b3 = (f_b + b_u0 + b_v1 + bd) * c3_inv;
                                        }
                                    }

                                    let lum0 = f_ao0 * (0.52 + 0.48 * (c_sky0.max(c_bl0) * (1.0 / 15.0)));
                                    let lum1 = f_ao1 * (0.52 + 0.48 * (c_sky1.max(c_bl1) * (1.0 / 15.0)));
                                    let lum2 = f_ao2 * (0.52 + 0.48 * (c_sky2.max(c_bl2) * (1.0 / 15.0)));
                                    let lum3 = f_ao3 * (0.52 + 0.48 * (c_sky3.max(c_bl3) * (1.0 / 15.0)));

                                    let base_vertex = self.opaque.vertex_count;
                                    let wxf = wx as f32;
                                    let yf = y as f32;
                                    let wzf = wz as f32;

                                    let corners_data = [
                                        (face.corners[0], 0.0f32, 0.0f32, f_ao0, c_sky0, c_bl0, r0, g0, b0),
                                        (face.corners[1], 1.0f32, 0.0f32, f_ao1, c_sky1, c_bl1, r1, g1, b1),
                                        (face.corners[2], 1.0f32, 1.0f32, f_ao2, c_sky2, c_bl2, r2, g2, b2),
                                        (face.corners[3], 0.0f32, 1.0f32, f_ao3, c_sky3, c_bl3, r3, g3, b3),
                                    ];

                                    for (c, cu, cv, fao, csky, cbl, cr, cg, cb) in corners_data {
                                        let mut rgb = compute_voxel_vertex_tint(
                                            face_shade,
                                            fao,
                                            is_top,
                                            is_bottom,
                                            wx,
                                            wz,
                                            foliage_tint,
                                            false,
                                            csky,
                                            is_nether,
                                        );
                                        if cbl > 0.01 {
                                            apply_colored_block_light_tint(&mut rgb, cr, cg, cb);
                                        }
                                        self.opaque.push_vertex(
                                            wxf + c[0],
                                            yf + c[1],
                                            wzf + c[2],
                                            dir_xf,
                                            dir_yf,
                                            dir_zf,
                                            cu,
                                            cv,
                                            uv.u0,
                                            uv.v0,
                                            uv.u_span,
                                            uv.v_span,
                                            rgb[0],
                                            rgb[1],
                                            rgb[2],
                                            0.0,
                                        );
                                    }
                                    self.opaque
                                        .push_quad_indices(base_vertex, lum0 + lum2 < lum1 + lum3);
                                }
                            }
                        }

                        c_idx += c_step;
                        p_n += p_step;
                        l_n += l_step;
                    }
                }

                if !any_face_in_slice {
                    continue;
                }

                // 2D Greedy Rectangle Sweep across populated mask (clears every written cell back to 0)
                for v in 0..v_limit {
                    let v_row = v * u_limit;
                    let mut u = 0usize;
                    while u < u_limit {
                        let cell = v_row + u;
                        let key = self.greedy_mask[cell];
                        if key == 0 {
                            u += 1;
                            continue;
                        }

                        let mut w = 1usize;
                        while u + w < u_limit && self.greedy_mask[cell + w] == key {
                            w += 1;
                        }

                        let mut h = 1usize;
                        'outer_h: while v + h < v_limit {
                            let next_row = (v + h) * u_limit + u;
                            for k in 0..w {
                                if self.greedy_mask[next_row + k] != key {
                                    break 'outer_h;
                                }
                            }
                            h += 1;
                        }

                        for dv in 0..h {
                            let clear_row = (v + dv) * u_limit + u;
                            for du in 0..w {
                                self.greedy_mask[clear_row + du] = 0;
                            }
                        }

                        let tile = (self.greedy_tile[cell] & 255) as usize;
                        let face_light = self.greedy_light[cell];
                        let face_sky = self.greedy_sky[cell];
                        let ao = AO_CURVE[self.greedy_ao[cell] as usize];
                        let is_emissive = self.greedy_emissive[cell] == 1;
                        let is_foliage = self.greedy_foliage[cell] == 1;
                        let uv = self.tile_uvs[tile];

                        let base_x = start_x + (if is_x_face { d } else { u }) as i32;
                        let base_y = (if is_y_face { d } else { v }) as i32;
                        let base_z = start_z
                            + (if is_y_face {
                                v
                            } else if is_x_face {
                                u
                            } else {
                                d
                            }) as i32;

                        let mut rgb = compute_voxel_vertex_tint(
                            face_shade,
                            ao,
                            is_top,
                            is_bottom,
                            base_x,
                            base_z,
                            is_foliage,
                            is_emissive,
                            face_sky as f32,
                            is_nether,
                        );
                        if !is_emissive && face_light > 0 {
                            apply_block_light_tint(&mut rgb, face_light as f32);
                        }

                        let bx = base_x as f32;
                        let by = base_y as f32;
                        let bz = base_z as f32;
                        let wf = w as f32;
                        let hf = h as f32;

                        let (p0, p1, p2, p3) = match fi {
                            0 => (
                                [bx, by + 1.0, bz + hf],
                                [bx + wf, by + 1.0, bz + hf],
                                [bx + wf, by + 1.0, bz],
                                [bx, by + 1.0, bz],
                            ),
                            1 => (
                                [bx, by, bz],
                                [bx + wf, by, bz],
                                [bx + wf, by, bz + hf],
                                [bx, by, bz + hf],
                            ),
                            2 => (
                                [bx + 1.0, by, bz + wf],
                                [bx + 1.0, by, bz],
                                [bx + 1.0, by + hf, bz],
                                [bx + 1.0, by + hf, bz + wf],
                            ),
                            3 => (
                                [bx, by, bz],
                                [bx, by, bz + wf],
                                [bx, by + hf, bz + wf],
                                [bx, by + hf, bz],
                            ),
                            4 => (
                                [bx, by, bz + 1.0],
                                [bx + wf, by, bz + 1.0],
                                [bx + wf, by + hf, bz + 1.0],
                                [bx, by + hf, bz + 1.0],
                            ),
                            _ => (
                                [bx + wf, by, bz],
                                [bx, by, bz],
                                [bx, by + hf, bz],
                                [bx + wf, by + hf, bz],
                            ),
                        };

                        let base_vertex = self.opaque.vertex_count;
                        self.opaque.push_vertex(
                            p0[0], p0[1], p0[2], dir_xf, dir_yf, dir_zf, 0.0, 0.0, uv.u0, uv.v0,
                            uv.u_span, uv.v_span, rgb[0], rgb[1], rgb[2], 0.0,
                        );
                        self.opaque.push_vertex(
                            p1[0], p1[1], p1[2], dir_xf, dir_yf, dir_zf, wf, 0.0, uv.u0, uv.v0,
                            uv.u_span, uv.v_span, rgb[0], rgb[1], rgb[2], 0.0,
                        );
                        self.opaque.push_vertex(
                            p2[0], p2[1], p2[2], dir_xf, dir_yf, dir_zf, wf, hf, uv.u0, uv.v0,
                            uv.u_span, uv.v_span, rgb[0], rgb[1], rgb[2], 0.0,
                        );
                        self.opaque.push_vertex(
                            p3[0], p3[1], p3[2], dir_xf, dir_yf, dir_zf, 0.0, hf, uv.u0, uv.v0,
                            uv.u_span, uv.v_span, rgb[0], rgb[1], rgb[2], 0.0,
                        );
                        self.opaque.push_quad_indices(base_vertex, false);

                        u += w;
                    }
                }
            }
        }
    }
}
