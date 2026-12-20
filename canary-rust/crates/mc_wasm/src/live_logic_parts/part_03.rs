impl LiveVoxelStore {

    /// Batched Rust Mob physics, herd separation, hazard lookahead, spider climbing & step-up solver.
    pub fn step_mobs_batch(&mut self, count: usize, dt: f32, player_y: f32) -> u32 {
        let n = count.min(self.mobs_io.len() / MOB_STRIDE);
        if n == 0 {
            return 0;
        }
        let clamped_dt = dt.clamp(0.0, 0.05);
        self.mob_batch_steps = self.mob_batch_steps.wrapping_add(1);
        self.mob_entities_stepped = self.mob_entities_stepped.wrapping_add(n as u32);

        // Snapshot positions for O(N^2) herd separation so every mob sees a consistent frame
        let mut snap_x = [0.0f32; 256];
        let mut snap_y = [0.0f32; 256];
        let mut snap_z = [0.0f32; 256];
        let snap_n = n.min(256);
        for i in 0..snap_n {
            let base = i * MOB_STRIDE;
            snap_x[i] = self.mobs_io[base];
            snap_y[i] = self.mobs_io[base + 1];
            snap_z[i] = self.mobs_io[base + 2];
        }

        let blend = 1.0 - (-8.0 * clamped_dt).exp();

        for i in 0..n {
            let base = i * MOB_STRIDE;
            let mut x = self.mobs_io[base];
            let mut y = self.mobs_io[base + 1];
            let mut z = self.mobs_io[base + 2];
            let mut vx = self.mobs_io[base + 3];
            let mut vy = self.mobs_io[base + 4];
            let mut vz = self.mobs_io[base + 5];
            let mut target_vx = self.mobs_io[base + 6];
            let mut target_vz = self.mobs_io[base + 7];
            let flags = self.mobs_io[base + 8] as u32;
            let max_safe_drop = (self.mobs_io[base + 9].round() as i32).clamp(1, 12);
            let idle_time = self.mobs_io[base + 10];
            let mut wander_yaw = self.mobs_io[base + 11];
            let mut panic_yaw = self.mobs_io[base + 12];
            let mut strafe_sign = self.mobs_io[base + 13];

            let is_hovering = (flags & MOB_FLAG_HOVERING) != 0;
            let is_dolphin = (flags & MOB_FLAG_DOLPHIN) != 0;
            let is_guardian = (flags & MOB_FLAG_GUARDIAN) != 0;
            let is_wither = (flags & MOB_FLAG_WITHER) != 0;
            let is_chicken = (flags & MOB_FLAG_CHICKEN) != 0;
            let is_spider = (flags & MOB_FLAG_SPIDER) != 0;
            let can_aggro = (flags & MOB_FLAG_CAN_AGGRO) != 0;

            // Soft herd separation (exact parity with accumulateMobSeparation)
            if !is_hovering && snap_n > 1 && i < snap_n {
                let min_dist = 1.05f32;
                let min_dist_sq = min_dist * min_dist;
                let push_strength = 1.85f32;
                let mut sep_x = 0.0f32;
                let mut sep_z = 0.0f32;
                for j in 0..snap_n {
                    if j == i || (snap_y[j] - y).abs() > 1.5 {
                        continue;
                    }
                    let dx = x - snap_x[j];
                    let dz = z - snap_z[j];
                    let d2 = dx * dx + dz * dz;
                    if d2 > 1e-6 && d2 < min_dist_sq {
                        let d = d2.sqrt();
                        let push = ((min_dist - d) / min_dist) * push_strength;
                        sep_x += (dx / d) * push;
                        sep_z += (dz / d) * push;
                    }
                }
                target_vx += sep_x;
                target_vz += sep_z;
            }

            vx += (target_vx - vx) * blend;
            vz += (target_vz - vz) * blend;

            if is_dolphin || is_guardian {
                let swim_target_y = if is_dolphin {
                    18.6 + (idle_time * 2.4).sin() * 0.8
                } else {
                    15.8 + (idle_time * 1.5).sin() * 1.1
                };
                vy = (swim_target_y - y) * 2.4;
            } else if is_hovering {
                let hover_y = 24.5_f32.max(player_y + if is_wither { 2.2 } else { 1.1 });
                vy = (hover_y - y) * 2.5;
            } else {
                let g = if is_chicken && vy < 0.0 { 11.0 } else { 26.0 };
                vy -= g * clamped_dt;
            }

            let nx = x + vx * clamped_dt;
            let nz = z + vz * clamped_dt;
            let step_safe = is_hovering || self.is_step_safe_for_mob(nx, y, nz, max_safe_drop);
            let blocked_by_wall = !is_hovering
                && self.is_solid(self.get_block(nx.floor() as i32, (y + 0.2).floor() as i32, nz.floor() as i32));

            if step_safe {
                x = nx;
                z = nz;
            } else if blocked_by_wall && is_spider && can_aggro {
                vy = 4.2;
            } else if blocked_by_wall {
                let can_step_up = !self.is_solid(self.get_block(
                    nx.floor() as i32,
                    (y + 1.2).floor() as i32,
                    nz.floor() as i32,
                )) && !self.is_solid(self.get_block(
                    nx.floor() as i32,
                    (y + 2.1).floor() as i32,
                    nz.floor() as i32,
                ));
                if can_step_up && vy.abs() < 0.5 {
                    vy = 8.4;
                } else {
                    wander_yaw += std::f32::consts::PI * 0.72;
                    panic_yaw += std::f32::consts::PI * 0.65;
                    vx = 0.0;
                    vz = 0.0;
                }
            } else {
                wander_yaw += std::f32::consts::PI * 0.85;
                panic_yaw += std::f32::consts::PI * 0.85;
                strafe_sign = -strafe_sign;
                vx *= -0.25;
                vz *= -0.25;
            }

            let ny = y + vy * clamped_dt;
            if !is_hovering
                && vy <= 0.0
                && self.is_solid(self.get_block(x.floor() as i32, ny.floor() as i32, z.floor() as i32))
            {
                y = ny.floor() + 1.0;
                vy = 0.0;
            } else {
                y = ny.clamp(2.0, 44.0);
            }

            self.mobs_io[base] = x;
            self.mobs_io[base + 1] = y;
            self.mobs_io[base + 2] = z;
            self.mobs_io[base + 3] = vx;
            self.mobs_io[base + 4] = vy;
            self.mobs_io[base + 5] = vz;
            self.mobs_io[base + 11] = wander_yaw;
            self.mobs_io[base + 12] = panic_yaw;
            self.mobs_io[base + 13] = strafe_sign;
        }

        n as u32
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn build_flat_store() -> LiveVoxelStore {
        let mut store = LiveVoxelStore::default();
        store.set_block_prop(0, 0, 0); // Air
        store.set_block_prop(1, 1, 0); // Solid stone
        store.set_block_prop(2, 2, 0); // Half slab (0.5)
        store.set_block_prop(3, 0, u32::from(PROP_WATER)); // Water
        store.set_block_prop(4, 1, u32::from(PROP_SLIME)); // Slime block

        // Fill y = 20 with solid stone across chunk (0, 0)
        for lz in 0..16 {
            for lx in 0..16 {
                store.chunk_upload_buf[(20 << 8) | (lz << 4) | lx] = 1;
            }
        }
        store.commit_chunk(0, 0);
        store
    }

    #[test]
    fn rust_live_physics_gravity_jump_and_slab_step_up() {
        let mut store = build_flat_store();
        // Place a 3-block slab walkway at x=5..=7, y=21, z=4
        for sx in 5..=7 {
            assert!(store.set_block(sx, 21, 4, 2));
        }

        // Start player standing on y=21.0 at (4.2, 21.0, 4.5) facing +X (yaw = -PI/2)
        store.physics_io = [0.0; PHYSICS_IO_LEN];
        store.physics_io[0] = 4.2;
        store.physics_io[1] = 21.0;
        store.physics_io[2] = 4.5;
        store.physics_io[6] = -std::f32::consts::FRAC_PI_2;
        store.physics_io[8] = 1.0; // onGround
        store.physics_io[19] = 21.0; // fallStartY
        store.physics_io[24] = 1.0; // forward = 1
        store.physics_io[31] = 1.0; // speedMult = 1
        store.physics_io[36] = 1.0 / 60.0;

        for _ in 0..24 {
            store.step_player_physics();
        }
        assert!(store.physics_io[0] > 5.0, "player should walk onto slab, x={}", store.physics_io[0]);
        assert!(
            (store.physics_io[1] - 21.5).abs() < 0.05,
            "player should auto-step onto 0.5 slab, y={}",
            store.physics_io[1]
        );
        assert!(store.physics_steps == 24);
    }

    #[test]
    fn rust_live_raycast_and_mob_batch_step() {
        let mut store = build_flat_store();
        assert!(store.set_block(8, 22, 8, 1));

        // Raycast from (8.5, 22.5, 4.5) toward +Z
        let hit = store.raycast_voxel(8.5, 22.5, 4.5, 0.0, 0.0, 1.0, 6.0, false);
        assert_eq!(hit, 1);
        assert_eq!(store.raycast_out[0], 8.0);
        assert_eq!(store.raycast_out[1], 22.0);
        assert_eq!(store.raycast_out[2], 8.0);
        assert_eq!(store.raycast_out[5], -1.0);
        assert_eq!(store.raycast_out[6], 1.0);

        // Batched mob stepping: 2 close mobs should separate and settle on floor y=21
        let _ = store.ensure_mobs_capacity(2);
        // Mob 0 at (4.0, 22.0, 4.0)
        store.mobs_io[0] = 4.0;
        store.mobs_io[1] = 22.0;
        store.mobs_io[2] = 4.0;
        store.mobs_io[9] = 3.0;
        // Mob 1 at (4.3, 22.0, 4.0)
        store.mobs_io[16] = 4.3;
        store.mobs_io[17] = 22.0;
        store.mobs_io[18] = 4.0;
        store.mobs_io[25] = 3.0;

        for _ in 0..40 {
            assert_eq!(store.step_mobs_batch(2, 1.0 / 60.0, 21.0), 2);
        }
        let dist_after = (store.mobs_io[16] - store.mobs_io[0]).abs();
        assert!(dist_after > 0.45, "mobs should separate cleanly, dist={dist_after}");
        assert!((store.mobs_io[1] - 21.0).abs() < 0.05, "mob 0 should land on floor y=21");
    }
}
