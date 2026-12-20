impl<W: EngineWorld> MinecraftEngine<W> {

    // --- Directional Circular Chunk Streaming (supports 2..=512 chunks) ---

    pub fn stream_chunks(&mut self) {
        let pcx = (self.player.x.floor() as i32).div_euclid(CHUNK_SIZE);
        let pcz = (self.player.z.floor() as i32).div_euclid(CHUNK_SIZE);
        let near_r = self.render_distance;
        self.active_near_radius = near_r;
        let stream_caps = compute_worker_streaming_caps(
            self.is_software_gl,
            self.last_reported_frame_ms,
            self.chunk_workers.stats().pool_size,
        );

        let ready = self.chunk_workers.drain_completed(stream_caps.max_drain_per_frame);
        for job in ready {
            if !is_chunk_in_circular_radius(job.cx - pcx, job.cz - pcz, f64::from(near_r + 1)) {
                continue;
            }
            self.active_world_mut().clear_chunk_dirty(job.cx, job.cz);
            self.rendered_chunks.insert(job.key);
        }

        let crossed_boundary = pcx != self.last_stream_chunk_x || pcz != self.last_stream_chunk_z;
        if crossed_boundary {
            self.last_stream_chunk_x = pcx;
            self.last_stream_chunk_z = pcz;
            self.chunks_fully_streamed = false;
            self.chunk_workers
                .prune_out_of_range(pcx, pcz, f64::from(near_r + 1));
            self.chunk_workers.prioritize_near(pcx, pcz);
            let cache_limit = compute_chunk_cache_limit(f64::from(near_r));
            self.active_world_mut()
                .prune_distant_chunks(pcx, pcz, near_r + 2, cache_limit);
        }

        let terrain_ver = self.active_world().terrain_version();
        if self.chunks_fully_streamed
            && terrain_ver == self.last_stream_terrain_version
            && self.chunk_workers.pending_count() == 0
        {
            return;
        }
        self.last_stream_terrain_version = terrain_ver;

        self.pending_chunks_scratch.clear();
        let look_x = self.camera.forward[0];
        let look_z = self.camera.forward[2];
        let collect_target = (stream_caps.max_dispatch_per_frame * 3).max(32);
        let mut stopped_early = false;
        let mut has_in_flight = false;

        let world_ref = match self.dimension {
            DimensionId::Overworld => &self.overworld,
            DimensionId::Nether => &self.nether,
            DimensionId::End => &self.end,
        };
        let rendered = &self.rendered_chunks;
        let workers = &self.chunk_workers;
        let pending = &mut self.pending_chunks_scratch;

        for_each_concentric_circular_chunk(f64::from(near_r), |dx, dz, _ring| {
            let cx = pcx + dx;
            let cz = pcz + dz;
            let key = fast_chunk_key(cx, cz);
            let is_dirty = world_ref.is_chunk_dirty(cx, cz);
            if !rendered.contains(&key) || is_dirty {
                if !is_dirty && workers.has_in_flight(cx, cz) {
                    has_in_flight = true;
                    return true;
                }
                let dist = f64::from(dx).hypot(f64::from(dz));
                let forward_dot = if dist > 0.01 {
                    (f64::from(dx) * look_x + f64::from(dz) * look_z) / dist
                } else {
                    0.0
                };
                let score = dist - forward_dot * 2.4 - if is_dirty { 16.0 } else { 0.0 };
                pending.push((cx, cz, score));
                if pending.len() >= collect_target {
                    stopped_early = true;
                    return false;
                }
            }
            true
        });

        if self.pending_chunks_scratch.is_empty() {
            if !has_in_flight && !stopped_early {
                self.chunks_fully_streamed = true;
            }
            return;
        }
        self.pending_chunks_scratch
            .sort_by(|a, b| a.2.total_cmp(&b.2));
        let budget_chunks = stream_caps.max_dispatch_per_frame.max(4);
        let count = budget_chunks.min(self.pending_chunks_scratch.len());
        for i in 0..count {
            let (cx, cz, _) = self.pending_chunks_scratch[i];
            let key = fast_chunk_key(cx, cz);
            self.active_world_mut().clear_chunk_dirty(cx, cz);
            self.rendered_chunks.insert(key);
        }
    }

    // --- Mining & Right-Click Placement/Interaction ---

    pub fn reset_mining(&mut self) {
        self.mining_block_pos = None;
        self.mining_elapsed = 0.0;
        self.viewmodel.crack_visible = false;
        self.viewmodel.crack_stage = 0;
    }

    fn update_mining(&mut self, dt: f64) {
        let holding = self.left_mouse_down || self.virtual_mining;
        let Some(hit) = self.current_target else {
            self.reset_mining();
            return;
        };
        if !holding {
            self.reset_mining();
            return;
        }
        let block_id = BlockId(hit.block_id);
        let pos = [hit.x, hit.y, hit.z];
        if self.mining_block_pos != Some(pos) {
            self.mining_block_pos = Some(pos);
            self.mining_elapsed = 0.0;
            let held_meta = self
                .inventory
                .get(self.selected_slot)
                .and_then(|s| s.as_ref().and_then(|slot| slot.meta.as_ref()));
            let haste_mult = if self.beacon_system.active_aura == Some(BeaconEffectId::Haste) {
                1.45
            } else {
                1.0
            };
            let eff_mult = get_efficiency_speed_multiplier(held_meta) * haste_mult;
            self.mining_duration = mining_duration_seconds(
                block_id,
                self.held_item(),
                self.mode == GameMode::Creative,
                eff_mult,
            );
            self.mine_tick_accum = 0.0;
        }
        if !self.mining_duration.is_finite() {
            self.viewmodel.crack_visible = false;
            return;
        }
        self.mining_elapsed += dt;
        self.mine_tick_accum += dt;
        if self.swing_timer <= 0.04 {
            self.swing_timer = 0.22;
        }
        let progress = (self.mining_elapsed / self.mining_duration).min(1.0);
        if self.mine_tick_accum >= 0.14 {
            self.mine_tick_accum = 0.0;
            self.push_audio(EngineAudioEvent::MineTick {
                material: block_sound_material(block_id),
                progress,
            });
            self.particle_system.emit_mining_hit(
                hit.x,
                hit.y,
                hit.z,
                hit.nx,
                hit.ny,
                hit.nz,
                block_id,
                progress as f32,
            );
        }
        self.viewmodel.crack_visible = progress > 0.05 && self.mode != GameMode::Creative;
        self.viewmodel.crack_stage = ((progress * 9.0).floor() as u8).min(9);

        if self.mining_elapsed >= self.mining_duration {
            self.break_block_at(hit.x, hit.y, hit.z, block_id);
            self.blocks_mined = self.blocks_mined.saturating_add(1);
            self.reset_mining();
            if self.mode == GameMode::Creative {
                self.left_mouse_down = false;
                self.virtual_mining = false;
            }
            self.hud_dirty = true;
        }
    }

    pub fn break_block_at(&mut self, x: i32, y: i32, z: i32, block_id: BlockId) {
        if block_id == BlockId::TNT {
            self.ignite_tnt(x, y, z, 2.2);
            return;
        }
        self.active_world_mut().set_block(x, y, z, BlockId::AIR);
        {
            let world_ref = match self.dimension {
                DimensionId::Overworld => &self.overworld,
                DimensionId::Nether => &self.nether,
                DimensionId::End => &self.end,
            };
            let bridge = EngineWorldRefBridge(world_ref);
            self.world_sim.on_block_changed(&bridge, x, y, z);
        }
        self.trigger_acoustic_vibration(
            f64::from(x) + 0.5,
            f64::from(y) + 0.5,
            f64::from(z) + 0.5,
            VibrationSource::Mine,
        );
        self.break_unsupported_above(x, y + 1, z);
        self.settle_gravity_at(x, y + 1, z);

        if matches!(block_id, BlockId::AMETHYST_BLOCK | BlockId::AMETHYST_CLUSTER) {
            self.push_audio(EngineAudioEvent::AmethystChime);
        } else {
            self.push_audio(EngineAudioEvent::BlockBreak(block_sound_material(block_id)));
        }
        self.particle_system.emit_block_break(x, y, z, block_id);
        self.camera_trauma = (self.camera_trauma + 0.075).min(1.0);

        // Spill stored chest items
        if block_id == BlockId::CHEST {
            let dim_str = match self.dimension {
                DimensionId::Overworld => "overworld",
                DimensionId::Nether => "nether",
                DimensionId::End => "end",
            };
            let key = chest_pos_key(dim_str, x, y, z);
            if let Some(stored) = self.chest_storages.remove(&key) {
                for slot in stored.into_iter().flatten() {
                    if slot.count > 0 {
                        self.drop_system.spawn(
                            slot.id,
                            slot.count.min(u32::from(u16::MAX)) as u16,
                            f64::from(x) + 0.5,
                            f64::from(y) + 0.55,
                            f64::from(z) + 0.5,
                            0.0,
                            2.4,
                            0.0,
                            0.25,
                        );
                    }
                }
            }
        }
        if block_id == BlockId::BEACON {
            self.sync_beacon_at(x, y, z, Some(None));
        }

        if self.mode == GameMode::Survival {
            let held_meta = self
                .inventory
                .get(self.selected_slot)
                .and_then(|s| s.as_ref().and_then(|slot| slot.meta.as_ref()));
            let rng_unit = self.rng.next_f64();
            let fortune_bonus = roll_fortune_bonus_count(held_meta, rng_unit);
            if is_wheat_crop_block(block_id) {
                let harvest = roll_crop_harvest(block_id, fortune_bonus, || self.rng.next_f64());
                if harvest.wheat_count > 0 {
                    self.drop_system.spawn(
                        BlockId::WHEAT,
                        harvest.wheat_count.min(u32::from(u16::MAX)) as u16,
                        f64::from(x) + 0.5,
                        f64::from(y) + 0.45,
                        f64::from(z) + 0.5,
                        0.0,
                        2.6,
                        0.0,
                        0.2,
                    );
                }
                if harvest.seed_count > 0 {
                    self.drop_system.spawn(
                        BlockId::WHEAT_SEEDS,
                        harvest.seed_count.min(u32::from(u16::MAX)) as u16,
                        f64::from(x) + 0.5,
                        f64::from(y) + 0.5,
                        f64::from(z) + 0.5,
                        0.0,
                        2.6,
                        0.0,
                        0.2,
                    );
                }
            } else {
                let drop_id = match block_id {
                    BlockId::STONE => BlockId::COBBLESTONE,
                    BlockId::GRASS => BlockId::DIRT,
                    BlockId::COAL_ORE => BlockId::COAL,
                    BlockId::DIAMOND_ORE => BlockId::DIAMOND,
                    BlockId::EMERALD_ORE => BlockId::EMERALD,
                    BlockId::QUARTZ_ORE => BlockId::QUARTZ,
                    other => other,
                };
                if drop_id != BlockId::AIR {
                    let extra = if matches!(
                        block_id,
                        BlockId::COAL_ORE
                            | BlockId::DIAMOND_ORE
                            | BlockId::EMERALD_ORE
                            | BlockId::QUARTZ_ORE
                    ) {
                        fortune_bonus
                    } else {
                        0
                    };
                    self.drop_system.spawn(
                        drop_id,
                        (1 + extra).min(u32::from(u16::MAX)) as u16,
                        f64::from(x) + 0.5,
                        f64::from(y) + 0.45,
                        f64::from(z) + 0.5,
                        0.0,
                        2.6,
                        0.0,
                        0.2,
                    );
                }
            }
            if is_ore_block(block_id) {
                self.add_xp(0.35);
                self.unlock_advancement(AdvancementId::StoneAge);
                if block_id == BlockId::DIAMOND_ORE {
                    self.unlock_advancement(AdvancementId::Diamonds);
                }
            } else if matches!(block_id, BlockId::STONE | BlockId::COBBLESTONE) {
                self.unlock_advancement(AdvancementId::StoneAge);
            } else if matches!(block_id, BlockId::OAK_LOG | BlockId::BIRCH_LOG | BlockId::SPRUCE_LOG) {
                self.unlock_advancement(AdvancementId::GettingWood);
            }
            self.wear_selected_slot_durability();
        }
    }

    fn break_unsupported_above(&mut self, x: i32, start_y: i32, z: i32) {
        let unsupported = collect_unsupported_column_blocks(
            x,
            start_y,
            z,
            64,
            |bx, by, bz| self.active_world().get_block(bx, by, bz),
        );
        for (ux, uy, uz, id) in unsupported {
            self.active_world_mut().set_block(ux, uy, uz, BlockId::AIR);
            if self.mode == GameMode::Survival {
                self.drop_system.spawn(
                    id,
                    1,
                    f64::from(ux) + 0.5,
                    f64::from(uy) + 0.4,
                    f64::from(uz) + 0.5,
                    0.0,
                    2.2,
                    0.0,
                    0.2,
                );
            }
        }
    }

    fn settle_gravity_at(&mut self, x: i32, start_y: i32, z: i32) {
        for y in start_y..64 {
            let id = self.active_world().get_block(x, y, z);
            if !is_gravity_block(id) {
                break;
            }
            let mut dest_y = y;
            while dest_y > 1 && !is_block_solid(self.active_world().get_block(x, dest_y - 1, z)) {
                dest_y -= 1;
            }
            if dest_y != y {
                self.active_world_mut().set_block(x, y, z, BlockId::AIR);
                self.active_world_mut().set_block(x, dest_y, z, id);
            }
        }
    }

    pub fn handle_right_click_action(&mut self) {
        let Some(hit) = self.current_target else {
            return;
        };
        let target_id = BlockId(hit.block_id);
        let held = self.held_item();

        // Interactive world blocks when not sneaking
        if !self.player.sneaking {
            match target_id {
                BlockId::CRAFTING_TABLE => {
                    self.open_inventory(true);
                    return;
                }
                BlockId::FURNACE => {
                    self.open_furnace();
                    return;
                }
                BlockId::CHEST => {
                    self.open_chest(hit.x, hit.y, hit.z);
                    return;
                }
                BlockId::ENCHANTING_TABLE => {
                    self.open_enchanting_table(hit.x, hit.y, hit.z);
                    return;
                }
                BlockId::ANVIL => {
                    self.open_anvil();
                    return;
                }
                BlockId::BEACON => {
                    self.open_beacon(hit.x, hit.y, hit.z);
                    return;
                }
                BlockId::SMITHING_TABLE => {
                    self.open_smithing();
                    return;
                }
                BlockId::BED => {
                    self.custom_spawn = Some([
                        f64::from(hit.x) + 0.5,
                        f64::from(hit.y) + 1.1,
                        f64::from(hit.z) + 0.5,
                    ]);
                    self.show_toast("Точка возрождения установлена!");
                    return;
                }
                BlockId::END_PORTAL_FRAME if held == Some(BlockId::EYE_OF_ENDER) => {
                    let mut bridge = EngineWorldBridge(self.active_world_mut());
                    let res = place_eye_in_portal_frame(&mut bridge, hit.x, hit.y, hit.z);
                    if res.slotted {
                        if self.mode == GameMode::Survival {
                            let _ = consume_slot_item(&mut self.inventory, self.selected_slot, 1);
                        }
                        self.push_audio(EngineAudioEvent::Advancement);
                        if res.portal_activated {
                            self.show_toast("Портал в Край активирован!");
                        }
                    }
                    return;
                }
                _ => {}
            }
        }

        // Flint & Steel Nether portal ignition or TNT ignition
        if held == Some(BlockId::FLINT_AND_STEEL) {
            if target_id == BlockId::TNT {
                self.ignite_tnt(hit.x, hit.y, hit.z, 2.2);
                self.wear_selected_slot_durability();
                return;
            }
            if target_id == BlockId::OBSIDIAN {
                let mut bridge = EngineWorldBridge(self.active_world_mut());
                let res = ignite_nether_portal_at(&mut bridge, hit.x, hit.y, hit.z);
                if res.ignited {
                    self.wear_selected_slot_durability();
                    self.push_audio(EngineAudioEvent::Advancement);
                    self.show_toast("Портал в Незер зажжён!");
                    return;
                }
            }
        }

        // Standard block placement
        if let Some(place_id) = held
            && is_block_placeable(place_id)
        {
            let px = hit.x + hit.nx;
            let py = hit.y + hit.ny;
            let pz = hit.z + hit.nz;
            if is_block_solid(place_id)
                && block_intersects_player(px, py, pz, self.player.x, self.player.y, self.player.z)
            {
                return;
            }
            if self.active_world_mut().set_block(px, py, pz, place_id) {
                if self.mode == GameMode::Survival {
                    let _ = consume_slot_item(&mut self.inventory, self.selected_slot, 1);
                }
                self.blocks_placed = self.blocks_placed.saturating_add(1);
                self.swing_timer = 0.22;
                self.push_audio(EngineAudioEvent::BlockPlace(block_sound_material(place_id)));
                self.particle_system.emit_block_place(px, py, pz, place_id);
                self.trigger_acoustic_vibration(
                    f64::from(px) + 0.5,
                    f64::from(py) + 0.5,
                    f64::from(pz) + 0.5,
                    VibrationSource::Place,
                );
                if place_id == BlockId::BEACON {
                    self.sync_beacon_at(px, py, pz, None);
                }
                self.hud_dirty = true;
            }
        }
    }

    // --- Combat, Mob Loot, Player Damage & Totem of Undying ---

    pub(crate) fn wear_selected_slot_durability(&mut self) {
        if self.mode != GameMode::Survival {
            return;
        }
        let Some(slot) = self.inventory[self.selected_slot].clone() else {
            return;
        };
        let step = consume_item_durability(slot.clone(), self.rng.next_f64());
        if step.durability_consumed {
            let broken_name = item_label(slot.id);
            self.inventory[self.selected_slot] = step.slot;
            if step.broke {
                self.push_audio(EngineAudioEvent::Hurt);
                self.show_toast(format!("Сломано: {broken_name}!"));
            }
            self.hud_dirty = true;
        }
    }

    pub fn try_attack_mob(&mut self) {
        let held_slot = self.inventory.get(self.selected_slot).and_then(|s| s.clone());
        let held_id = held_slot.as_ref().map(|s| s.id);
        let is_sword = held_id.is_some_and(is_sword_item);
        let charge_mult = 0.45 + 0.55 * (1.0 - self.attack_cooldown / 0.55).max(0.0);
        self.attack_cooldown = 0.55;

        self.camera.recompute_forward();
        let eye = [self.player.x, self.player.y + PLAYER_EYE_HEIGHT, self.player.z];
        let dir = self.camera.forward;

        // End Dragon & Crystal melee strikes
        if self.dimension == DimensionId::End {
            if let Some(cid) = EndBossRenderer::raycast_crystal(&self.end_dragon, eye, dir, 6.0) {
                self.hit_marker_timer = 0.24;
                self.hit_marker_crit = true;
                let crystal_pos = self
                    .end_dragon
                    .crystals
                    .iter()
                    .find(|c| c.id == cid)
                    .map(|c| [c.x, c.y, c.z]);
                let (destroyed, events) = self
                    .end_dimension_system
                    .handle_crystal_destroyed(&mut self.end_dragon, cid);
                if destroyed {
                    for ev in events {
                        if let crate::end_dimension_system::EndDimensionEvent::Toast(msg) = ev {
                            self.show_toast(msg);
                        }
                    }
                    if let Some(pos) = crystal_pos {
                        self.detonate_explosion(pos[0], pos[1], pos[2], 3.0);
                    }
                }
                return;
            }
            if EndBossRenderer::raycast_dragon(&self.end_dragon, eye, dir, 7.5) {
                let sharp = get_sharpness_bonus_damage(held_slot.as_ref().and_then(|s| s.meta.as_ref()));
                let raw = f64::from(base_attack_damage(held_id) + sharp);
                let dmg = (raw * charge_mult).round().max(2.0);
                let _ = damage_ender_dragon(&mut self.end_dragon, dmg);
                self.wear_selected_slot_durability();
                self.push_audio(EngineAudioEvent::Hurt);
                self.hitstop_timer = 0.05;
                self.hit_marker_timer = 0.24;
                self.hit_marker_crit = false;
                self.camera_trauma = (self.camera_trauma + 0.24).min(1.0);
                self.hud_dirty = true;
                return;
            }
        }

        let Some(hit_idx) = self.mobs.hit_test_ray(eye, dir, 4.2) else {
            return;
        };
        let aerial = evaluate_aerial_crit(
            self.player.vy,
            self.player.on_ground,
            self.player.in_water,
            false,
        );
        let is_crit = aerial.is_crit && charge_mult > 0.85;
        let sharp = get_sharpness_bonus_damage(held_slot.as_ref().and_then(|s| s.meta.as_ref()));
        let raw_dmg = f64::from(base_attack_damage(held_id) + sharp)
            * if is_crit { 1.5 } else { 1.0 };
        let base_charge_dmg = (raw_dmg * charge_mult).round().max(1.0);
        let target_hp = self.mobs.mobs[hit_idx].hp;
        let combo = register_combat_hit(
            &mut self.neo_combat,
            base_charge_dmg,
            is_crit,
            target_hp <= base_charge_dmg,
        );
        let final_dmg = combo.final_damage;
        let (mob_id, mob_kind, mob_hostile, mx, my, mz) = {
            let m = &self.mobs.mobs[hit_idx];
            (m.id, m.kind.clone(), m.hostile, m.x, m.y, m.z)
        };
        let killed = self
            .mobs
            .damage_mob_at(hit_idx, f64::from(final_dmg), self.player.x, self.player.z);
        self.wear_selected_slot_durability();
        self.push_audio(EngineAudioEvent::Hurt);
        self.hitstop_timer = (if is_crit { 0.055f64 } else { 0.04f64 }).max(combo.hitstop);
        self.hit_marker_timer = if is_crit { 0.30 } else { 0.22 };
        self.hit_marker_crit = is_crit;
        self.last_hit_mob_id = if killed { None } else { Some(mob_id) };
        self.last_hit_mob_timer = if killed { 0.0 } else { 2.6 };
        self.camera_trauma = (self.camera_trauma + if is_crit { 0.24 } else { 0.16 }).min(1.0);
        self.particle_system.emit_burst(
            mx as f32,
            (my + 0.9) as f32,
            mz as f32,
            if is_crit { "#ffe066" } else { "#e04a4a" },
            if killed { 18 } else if is_crit { 12 } else { 7 },
            false,
        );
        if is_crit {
            self.show_toast(format!("Критический удар! (-{final_dmg})"));
        }
        if killed {
            self.handle_mob_killed(&mob_kind, mob_hostile, mx, my, mz);
        }

        // Fully charged Sword Sweep Cleave
        if is_sword && charge_mult > 0.85 {
            let cleave_dmg = (f64::from(final_dmg) * 0.6).round().max(2.0);
            let mut cleave_targets = Vec::new();
            for (idx, other) in self.mobs.mobs.iter().enumerate() {
                if other.id == mob_id || other.dead || other.dying_timer > 0.0 || !other.hostile {
                    continue;
                }
                let d = ((other.x - mx).powi(2) + (other.y - my).powi(2) + (other.z - mz).powi(2))
                    .sqrt();
                if d <= 2.4 {
                    cleave_targets.push((idx, other.kind.clone(), other.hostile, other.x, other.y, other.z));
                }
            }
            for (idx, kind, hostile, ox, oy, oz) in cleave_targets {
                let okill = self
                    .mobs
                    .damage_mob_at(idx, cleave_dmg, self.player.x, self.player.z);
                if okill {
                    self.handle_mob_killed(&kind, hostile, ox, oy, oz);
                }
            }
        }
        self.hud_dirty = true;
    }

    pub(crate) fn handle_mob_killed(
        &mut self,
        kind: &str,
        hostile: bool,
        x: f64,
        y: f64,
        z: f64,
    ) {
        self.mobs_defeated = self.mobs_defeated.saturating_add(1);
        let xp = match kind {
            "wither_boss" => 3.5,
            "blaze" => 0.65,
            _ => 0.28,
        };
        self.add_xp(xp);
        if hostile || matches!(kind, "zombie" | "skeleton" | "creeper" | "blaze") {
            self.unlock_advancement(AdvancementId::MonsterHunter);
        }
        if kind == "wither_boss" {
            self.unlock_advancement(AdvancementId::NetherSlayer);
        } else if kind == "warden" {
            self.unlock_advancement(AdvancementId::DeepDark);
        } else if kind == "guardian" {
            self.unlock_advancement(AdvancementId::AquaticExplorer);
        }

        // Raid wave progression
        if self.raid.active && matches!(kind, "pillager" | "evoker" | "ravager") {
            self.raid.remaining_mobs = self.raid.remaining_mobs.saturating_sub(1);
            if self.raid.remaining_mobs == 0 {
                if self.raid.wave < self.raid.max_waves {
                    self.raid.wave += 1;
                    self.push_audio(EngineAudioEvent::RaidHorn);
                    self.spawn_raid_wave(self.raid.wave);
                    self.show_toast(format!("⚔ Волна {} / {}!", self.raid.wave, self.raid.max_waves));
                } else {
                    self.raid.active = false;
                    upsert_status_effect(&mut self.status_effects, StatusEffectId::HeroOfVillage, 300.0);
                    self.unlock_advancement(AdvancementId::HeroOfTheVillage);
                    self.push_audio(EngineAudioEvent::Advancement);
                    self.show_toast("🏆 Победа в рейде! Герой деревни (-35% цены)");
                }
            }
        }

        let loot = roll_mob_loot(kind, || self.rng.next_f64());
        for (idx, drop) in loot.iter().enumerate() {
            let ang = (idx as f64 / loot.len().max(1) as f64) * TAU + self.rng.next_f64() * 0.9;
            let spd = if loot.len() > 1 { 1.6 } else { 0.9 };
            self.drop_system.spawn(
                drop.id,
                drop.count.min(u32::from(u16::MAX)) as u16,
                x,
                y + 0.65,
                z,
                ang.cos() * spd,
                3.5,
                ang.sin() * spd,
                0.24,
            );
            self.particle_system.emit_burst(
                x as f32,
                (y + 0.7) as f32,
                z as f32,
                block_particle_color(drop.id),
                5,
                false,
            );
        }
        self.hud_dirty = true;
    }
}
