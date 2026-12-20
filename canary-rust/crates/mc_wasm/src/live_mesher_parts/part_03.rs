impl LiveMeshEngine {

    #[allow(clippy::too_many_arguments)]
    fn emit_cross_billboard(
        &mut self,
        wx: i32,
        y: i32,
        wz: i32,
        tile: u8,
        is_grass: bool,
        block_light: u8,
        sky_light: u8,
        is_nether: bool,
    ) {
        let uv = self.tile_uvs[tile as usize];
        let inset = 0.14f32;
        let x_a = wx as f32 + inset;
        let x_b = wx as f32 + 1.0 - inset;
        let z_a = wz as f32 + inset;
        let z_b = wz as f32 + 1.0 - inset;
        let y_f = y as f32;
        let y_top = y_f + 0.92;

        let mut rgb = compute_voxel_vertex_tint(
            1.0,
            1.0,
            true,
            false,
            wx,
            wz,
            is_grass,
            false,
            sky_light as f32,
            is_nether,
        );
        if block_light > 0 {
            apply_block_light_tint(&mut rgb, block_light as f32);
        }
        let tr = rgb[0];
        let tg = rgb[1];
        let tb = rgb[2];
        let br = tr * 0.74;
        let bg = tg * 0.74;
        let bb = tb * 0.74;

        // Diagonal 1 (front + back)
        emit_double_sided_quad(
            &mut self.cutout,
            x_a, y_f, z_a,
            x_b, y_f, z_b,
            x_b, y_top, z_b,
            x_a, y_top, z_a,
            0.0, 1.0, 0.0,
            uv.u0, uv.v0, uv.u1, uv.v1,
            br, bg, bb,
            tr, tg, tb,
            0.82,
        );
        // Diagonal 2 (front + back)
        emit_double_sided_quad(
            &mut self.cutout,
            x_b, y_f, z_a,
            x_a, y_f, z_b,
            x_a, y_top, z_b,
            x_b, y_top, z_a,
            0.0, 1.0, 0.0,
            uv.u0, uv.v0, uv.u1, uv.v1,
            br, bg, bb,
            tr, tg, tb,
            0.82,
        );
    }

    #[allow(clippy::too_many_arguments)]
    fn emit_single_face(
        &mut self,
        target_layer: u8,
        use_tile_rect: bool,
        fi: usize,
        tile: u8,
        wx: i32,
        y: i32,
        wz: i32,
        nlx: i32,
        nly: i32,
        nlz: i32,
        is_liquid: bool,
        is_emissive: bool,
        foliage_tint: bool,
        leaf_sway: f32,
        liquid_top_y: f32,
        face_light: u8,
        face_sky: u8,
        is_nether: bool,
        top_sky_value: u8,
    ) {
        let face = FACES[fi];
        let uv = self.tile_uvs[tile as usize];
        let is_top = fi == 0;
        let is_bottom = fi == 1;
        let dir_x = face.dir[0] as f32;
        let dir_y = face.dir[1] as f32;
        let dir_z = face.dir[2] as f32;

        let n_in_y = nly >= 0 && (nly as usize) < CHUNK_HEIGHT;
        let nl_idx = if n_in_y {
            Some(
                (nly as usize) * LIGHT_GRID_SLICE
                    + ((nlz + LIGHT_HALO as i32) as usize) * LIGHT_GRID_W
                    + ((nlx + LIGHT_HALO as i32) as usize),
            )
        } else {
            None
        };
        let face_r = if is_emissive {
            15.0
        } else if self.has_block_light {
            nl_idx.map_or(0.0, |i| self.light_r[i] as f32)
        } else {
            0.0
        };
        let face_g = if is_emissive {
            15.0
        } else if self.has_block_light {
            nl_idx.map_or(0.0, |i| self.light_g[i] as f32)
        } else {
            0.0
        };
        let face_b = if is_emissive {
            15.0
        } else if self.has_block_light {
            nl_idx.map_or(0.0, |i| self.light_b[i] as f32)
        } else {
            0.0
        };

        let mut verts = [[0.0f32; 8]; 4]; // px, py, pz, uv_u, uv_v, r, g, b
        let mut aos = [0.0f32; 4];

        for ci in 0..4usize {
            let c = face.corners[ci];
            let py = if is_liquid && c[1] > 0.5 {
                y as f32 + liquid_top_y
            } else {
                y as f32 + c[1]
            };
            let uo = face.uv_order[ci];
            let uv_u = if use_tile_rect {
                uo[0] as f32
            } else if uo[0] == 0 {
                uv.u0
            } else {
                uv.u1
            };
            let uv_v = if use_tile_rect {
                uo[1] as f32
            } else if uo[1] == 0 {
                uv.v0
            } else {
                uv.v1
            };

            let mut ao = 1.0f32;
            let mut corner_sky = face_sky as f32;
            let mut corner_light = face_light as f32;
            let mut corner_r = face_r;
            let mut corner_g = face_g;
            let mut corner_b = face_b;

            if !is_liquid && !is_emissive {
                let sign = CORNER_UV_SIGNS[ci];
                let su = sign[0];
                let sv = sign[1];
                let s1x = nlx + face.u_axis[0] * su;
                let s1y = nly + face.u_axis[1] * su;
                let s1z = nlz + face.u_axis[2] * su;
                let s2x = nlx + face.v_axis[0] * sv;
                let s2y = nly + face.v_axis[1] * sv;
                let s2z = nlz + face.v_axis[2] * sv;
                let crx = nlx + face.u_axis[0] * su + face.v_axis[0] * sv;
                let cry = nly + face.u_axis[1] * su + face.v_axis[1] * sv;
                let crz = nlz + face.u_axis[2] * su + face.v_axis[2] * sv;

                let s1 = self.pad_opaque[((s1y + 1) as usize) * PADDED_SLICE
                    + ((s1z + 1) as usize) * PADDED_W
                    + ((s1x + 1) as usize)];
                let s2 = self.pad_opaque[((s2y + 1) as usize) * PADDED_SLICE
                    + ((s2z + 1) as usize) * PADDED_W
                    + ((s2x + 1) as usize)];
                let cr = self.pad_opaque[((cry + 1) as usize) * PADDED_SLICE
                    + ((crz + 1) as usize) * PADDED_W
                    + ((crx + 1) as usize)];
                let ao_idx = if s1 != 0 && s2 != 0 {
                    0usize
                } else {
                    (3 - s1 - s2 - cr) as usize
                };
                ao = AO_CURVE[ao_idx];

                let l_idx1 = if s1 == 0 && s1y >= 0 && (s1y as usize) < CHUNK_HEIGHT {
                    Some(
                        (s1y as usize) * LIGHT_GRID_SLICE
                            + ((s1z + LIGHT_HALO as i32) as usize) * LIGHT_GRID_W
                            + ((s1x + LIGHT_HALO as i32) as usize),
                    )
                } else {
                    None
                };
                let l_idx2 = if s2 == 0 && s2y >= 0 && (s2y as usize) < CHUNK_HEIGHT {
                    Some(
                        (s2y as usize) * LIGHT_GRID_SLICE
                            + ((s2z + LIGHT_HALO as i32) as usize) * LIGHT_GRID_W
                            + ((s2x + LIGHT_HALO as i32) as usize),
                    )
                } else {
                    None
                };
                let l_idx_c = if cr == 0 && cry >= 0 && (cry as usize) < CHUNK_HEIGHT {
                    Some(
                        (cry as usize) * LIGHT_GRID_SLICE
                            + ((crz + LIGHT_HALO as i32) as usize) * LIGHT_GRID_W
                            + ((crx + LIGHT_HALO as i32) as usize),
                    )
                } else {
                    None
                };

                let sk1 = if s1 == 0 {
                    l_idx1.map_or(if s1y >= CHUNK_HEIGHT as i32 { top_sky_value as f32 } else { 0.0 }, |i| {
                        self.sky_levels[i] as f32
                    })
                } else {
                    0.0
                };
                let sk2 = if s2 == 0 {
                    l_idx2.map_or(if s2y >= CHUNK_HEIGHT as i32 { top_sky_value as f32 } else { 0.0 }, |i| {
                        self.sky_levels[i] as f32
                    })
                } else {
                    0.0
                };
                let sk_c = if cr == 0 {
                    l_idx_c.map_or(if cry >= CHUNK_HEIGHT as i32 { top_sky_value as f32 } else { 0.0 }, |i| {
                        self.sky_levels[i] as f32
                    })
                } else {
                    0.0
                };
                corner_sky = compute_smooth_corner_light(face_sky as f32, sk1, sk2, sk_c, s1, s2, cr);

                if self.has_block_light {
                    let l1 = l_idx1.map_or(0.0, |i| self.block_levels[i] as f32);
                    let l2 = l_idx2.map_or(0.0, |i| self.block_levels[i] as f32);
                    let lc = l_idx_c.map_or(0.0, |i| self.block_levels[i] as f32);
                    corner_light =
                        compute_smooth_corner_light(face_light as f32, l1, l2, lc, s1, s2, cr);
                    if face_light > 0 || l1 > 0.0 || l2 > 0.0 || lc > 0.0 {
                        corner_r = compute_smooth_corner_light(
                            face_r,
                            l_idx1.map_or(0.0, |i| self.light_r[i] as f32),
                            l_idx2.map_or(0.0, |i| self.light_r[i] as f32),
                            l_idx_c.map_or(0.0, |i| self.light_r[i] as f32),
                            s1,
                            s2,
                            cr,
                        );
                        corner_g = compute_smooth_corner_light(
                            face_g,
                            l_idx1.map_or(0.0, |i| self.light_g[i] as f32),
                            l_idx2.map_or(0.0, |i| self.light_g[i] as f32),
                            l_idx_c.map_or(0.0, |i| self.light_g[i] as f32),
                            s1,
                            s2,
                            cr,
                        );
                        corner_b = compute_smooth_corner_light(
                            face_b,
                            l_idx1.map_or(0.0, |i| self.light_b[i] as f32),
                            l_idx2.map_or(0.0, |i| self.light_b[i] as f32),
                            l_idx_c.map_or(0.0, |i| self.light_b[i] as f32),
                            s1,
                            s2,
                            cr,
                        );
                    }
                }
            }

            let max_corner = corner_sky.max(corner_light);
            aos[ci] = ao * (0.52 + 0.48 * (max_corner * (1.0 / 15.0)));

            let mut rgb = compute_voxel_vertex_tint(
                face.shade,
                ao,
                is_top,
                is_bottom,
                wx,
                wz,
                foliage_tint,
                is_emissive,
                corner_sky,
                is_nether,
            );
            if !is_emissive && corner_light > 0.01 {
                apply_colored_block_light_tint(&mut rgb, corner_r, corner_g, corner_b);
            }

            verts[ci] = [
                wx as f32 + c[0],
                py,
                wz as f32 + c[2],
                uv_u,
                uv_v,
                rgb[0],
                rgb[1],
                rgb[2],
            ];
        }

        let target = match target_layer {
            0 => &mut self.opaque,
            1 => &mut self.cutout,
            _ => &mut self.water,
        };
        let base_vertex = target.vertex_count;
        for v in verts {
            target.push_vertex(
                v[0],
                v[1],
                v[2],
                dir_x,
                dir_y,
                dir_z,
                v[3],
                v[4],
                uv.u0,
                uv.v0,
                uv.u_span,
                uv.v_span,
                v[5],
                v[6],
                v[7],
                leaf_sway,
            );
        }
        target.push_quad_indices(base_vertex, aos[0] + aos[2] < aos[1] + aos[3]);
    }
}
