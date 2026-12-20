impl<W: EngineWorld> MinecraftEngine<W> {

    pub fn damage_player(&mut self, amount: u32, bypass_armor: bool, is_hostile_source: bool) {
        if self.mode == GameMode::Creative || amount == 0 || self.app_state != AppState::Playing {
            return;
        }
        let scaled = scale_incoming_damage(f64::from(amount), self.difficulty, is_hostile_source);
        if scaled <= 0.0 {
            return;
        }
        let mut final_dmg = scaled.round().max(1.0) as u32;

        // Shield block (-70%)
        let has_shield = self.held_item() == Some(BlockId::SHIELD)
            || self
                .offhand_slot
                .as_ref()
                .is_some_and(|s| s.id == BlockId::SHIELD);
        if !bypass_armor && self.blocking_with_shield && has_shield {
            final_dmg = ((f64::from(final_dmg) * 0.3).round() as u32).max(1);
            if self.held_item() == Some(BlockId::SHIELD) {
                self.wear_selected_slot_durability();
            }
            self.push_audio(EngineAudioEvent::BlockPlace(SoundMaterial::Stone));
            self.show_toast("Блок щитом! (-70% урона)");
        }

        if !bypass_armor {
            let totals = compute_armor_totals(self.armor);
            if totals.defense > 0 {
                final_dmg = compute_mitigated_damage(f64::from(final_dmg), totals.defense, totals.toughness);
            }
        }

        self.hp = self.hp.saturating_sub(final_dmg);
        self.damage_flash = 0.65;
        self.camera_trauma = (self.camera_trauma + 0.45).min(1.0);
        let sign = if self.rng.next_f64() < 0.5 { 1.0 } else { -1.0 };
        trigger_damage_tilt(&mut self.camera_feel, sign);
        self.push_audio(EngineAudioEvent::Hurt);

        if self.hp == 0 {
            // Totem of Undying check (offhand, selected slot, or hotbar)
            let saved_by_totem = if self
                .offhand_slot
                .as_ref()
                .is_some_and(|s| s.id == BlockId::TOTEM_OF_UNDYING)
            {
                self.offhand_slot = None;
                true
            } else if let Some(idx) = (0..HOTBAR_SIZE)
                .find(|&i| self.inventory[i].as_ref().is_some_and(|s| s.id == BlockId::TOTEM_OF_UNDYING))
            {
                let _ = consume_slot_item(&mut self.inventory, idx, 1);
                true
            } else {
                false
            };

            if saved_by_totem {
                self.hp = self.max_hp.min(10);
                upsert_status_effect(&mut self.status_effects, StatusEffectId::Regeneration, 30.0);
                upsert_status_effect(&mut self.status_effects, StatusEffectId::FireResistance, 40.0);
                self.totem_flash = 1.0;
                self.damage_flash = 0.0;
                self.push_audio(EngineAudioEvent::TotemResurrect);
                self.unlock_advancement(AdvancementId::PostMortem);
                self.particle_system.emit_burst(
                    self.player.x as f32,
                    (self.player.y + 1.2) as f32,
                    self.player.z as f32,
                    "#facc15",
                    28,
                    false,
                );
                self.show_toast("✨ Тотем бессмертия спас вас от гибели!");
                return;
            }

            self.world_stats.deaths = self.world_stats.deaths.saturating_add(1);
            self.last_death_pos = Some(DeathLocation {
                x: self.player.x.round() as i32,
                y: self.player.y.round() as i32,
                z: self.player.z.round() as i32,
                dimension: self.dimension,
            });
            if !self.game_rules.keep_inventory && self.mode == GameMode::Survival {
                self.xp_level = 0;
                self.xp_progress = 0.0;
                for i in HOTBAR_SIZE..self.inventory.len() {
                    if let Some(slot) = self.inventory[i].take() {
                        let ang = self.rng.next_f64() * TAU;
                        let spd = 1.6 + self.rng.next_f64() * 1.6;
                        self.drop_system.spawn(
                            slot.id,
                            slot.count.min(u32::from(u16::MAX)) as u16,
                            self.player.x,
                            self.player.y + 0.7,
                            self.player.z,
                            ang.cos() * spd,
                            3.2,
                            ang.sin() * spd,
                            0.9,
                        );
                    }
                }
            }
            self.app_state = AppState::GameOver;
            self.clear_all_inputs();
        }
        self.hud_dirty = true;
    }

    // --- Item Drop, TNT, Explosions, Projectiles, Beacons, Fluids, Hoppers ---

    pub fn drop_active_item(&mut self) {
        let Some(slot) = self.inventory[self.selected_slot].clone() else {
            return;
        };
        if slot.count == 0 {
            return;
        }
        if self.mode == GameMode::Survival {
            let _ = consume_slot_item(&mut self.inventory, self.selected_slot, 1);
        }
        self.camera.recompute_forward();
        let d = self.camera.forward;
        let eye_y = self.player.y
            + if self.player.sneaking {
                PLAYER_EYE_HEIGHT - 0.22
            } else {
                PLAYER_EYE_HEIGHT
            };
        let vel = compute_drop_throw_velocity(d[0], d[1], d[2]);
        self.drop_system.spawn(
            slot.id,
            1,
            self.player.x + d[0] * 0.75,
            eye_y - 0.2,
            self.player.z + d[2] * 0.75,
            vel[0],
            vel[1],
            vel[2],
            0.55,
        );
        self.swing_timer = 0.2;
        self.push_audio(EngineAudioEvent::ItemDrop);
        self.hud_dirty = true;
    }

    pub fn ignite_tnt(&mut self, bx: i32, by: i32, bz: i32, fuse_seconds: f64) {
        self.active_world_mut().set_block(bx, by, bz, BlockId::AIR);
        let _ = self.tnt_system.ignite(bx, by, bz, fuse_seconds);
        self.push_audio(EngineAudioEvent::CreeperHiss);
    }

    pub fn detonate_explosion(&mut self, cx: f64, cy: f64, cz: f64, radius: f64) {
        let world_mut = match self.dimension {
            DimensionId::Overworld => &mut self.overworld,
            DimensionId::Nether => &mut self.nether,
            DimensionId::End => &mut self.end,
        };
        let mut tnt_chain = Vec::new();
        let mut destroyed = Vec::new();
        let r = radius.ceil() as i32;
        let r_sq = radius * radius;
        let ix = cx.floor() as i32;
        let iy = cy.floor() as i32;
        let iz = cz.floor() as i32;
        for dy in -r..=r {
            for dz in -r..=r {
                for dx in -r..=r {
                    if f64::from(dx * dx + dy * dy + dz * dz) > r_sq {
                        continue;
                    }
                    let bx = ix + dx;
                    let by = iy + dy;
                    let bz = iz + dz;
                    let id = world_mut.get_block(bx, by, bz);
                    if matches!(id, BlockId::AIR | BlockId::BEDROCK | BlockId::OBSIDIAN | BlockId::WATER | BlockId::LAVA) {
                        continue;
                    }
                    if id == BlockId::TNT {
                        tnt_chain.push((bx, by, bz));
                    } else {
                        world_mut.set_block(bx, by, bz, BlockId::AIR);
                        destroyed.push((bx, by, bz, id));
                    }
                }
            }
        }
        for (bx, by, bz) in tnt_chain {
            self.ignite_tnt(bx, by, bz, 0.55);
        }
        self.camera_trauma = (self.camera_trauma + 0.55).min(1.0);
        self.particle_system
            .emit_burst(cx as f32, cy as f32, cz as f32, "#fb923c", 28, false);
        let p_dist = ((self.player.x - cx).powi(2)
            + (self.player.y - cy).powi(2)
            + (self.player.z - cz).powi(2))
        .sqrt();
        if p_dist < radius * 1.6 {
            let dmg = ((1.0 - p_dist / (radius * 1.6)) * 12.0).round() as u32;
            if dmg > 0 {
                self.damage_player(dmg, false, true);
            }
        }
        self.trigger_acoustic_vibration(cx, cy, cz, VibrationSource::Explosion);
    }

    pub fn shoot_arrow(&mut self, charge: f64) {
        if self.mode == GameMode::Survival
            && !super::remove_items_from_inventory(&mut self.inventory, BlockId::ARROW, 1)
        {
            self.show_toast("Нет стрел!");
            return;
        }
        self.camera.recompute_forward();
        let d = self.camera.forward;
        let spd = 18.0 + charge.clamp(0.15, 1.0) * 24.0;
        let dmg = (3.0 + charge * 6.0).round() as u32;
        self.projectile_system.spawn(
            self.player.x + d[0] * 0.7,
            self.player.y + PLAYER_EYE_HEIGHT - 0.1,
            self.player.z + d[2] * 0.7,
            d[0] * spd,
            d[1] * spd + 1.5,
            d[2] * spd,
            ProjectileOwner::Player,
            ProjectileKind::Arrow,
            dmg,
        );
        self.push_audio(EngineAudioEvent::BowShoot);
        self.wear_selected_slot_durability();
    }

    fn update_primed_tnts(&mut self, dt: f64) {
        let dets = {
            let world_ref = match self.dimension {
                DimensionId::Overworld => &self.overworld,
                DimensionId::Nether => &self.nether,
                DimensionId::End => &self.end,
            };
            self.tnt_system
                .update(dt, |bx, by, bz| world_ref.get_block(bx, by, bz))
        };
        for det in dets {
            self.detonate_explosion(det.x, det.y, det.z, 3.4);
        }
    }

    fn update_projectiles(&mut self, dt: f64) {
        let targets: Vec<ProjectileMobTarget> = self
            .mobs
            .mobs
            .iter()
            .map(|m| ProjectileMobTarget {
                x: m.x,
                y: m.y,
                z: m.z,
                dead: m.dead,
                dying_timer: m.dying_timer,
            })
            .collect();
        let mut ppos = [self.player.x, self.player.y, self.player.z];
        let mut pvel = [self.player.vx, self.player.vy, self.player.vz];
        let nav_dim = to_nav_dimension(self.dimension);
        let is_survival = self.mode == GameMode::Survival;
        let events = {
            let world_ref = match self.dimension {
                DimensionId::Overworld => &self.overworld,
                DimensionId::Nether => &self.nether,
                DimensionId::End => &self.end,
            };
            self.projectile_system.update(
                dt,
                nav_dim,
                is_survival,
                &mut ppos,
                &mut pvel,
                &self.status_effects,
                &mut self.end_dragon,
                &targets,
                |bx, by, bz| world_ref.get_block(bx, by, bz),
            )
        };
        self.player.x = ppos[0];
        self.player.y = ppos[1];
        self.player.z = ppos[2];
        self.player.vx = pvel[0];
        self.player.vy = pvel[1];
        self.player.vz = pvel[2];

        for ev in events {
            match ev {
                crate::projectile_system::ProjectileEvent::PearlTeleport { x, y, z } => {
                    self.teleport_to(x, y, z);
                    self.damage_player(3, true, false);
                    self.push_audio(EngineAudioEvent::EndermanTeleport);
                }
                crate::projectile_system::ProjectileEvent::DamagePlayer {
                    amount,
                    bypass_armor,
                } => {
                    self.damage_player(amount, bypass_armor, true);
                }
                crate::projectile_system::ProjectileEvent::HitMob {
                    mob_index,
                    damage,
                    ..
                } => {
                    if let Some(m) = self.mobs.mobs.get(mob_index) {
                        let (kind, hostile, mx, my, mz) =
                            (m.kind.clone(), m.hostile, m.x, m.y, m.z);
                        if self.mobs.damage_mob_at(
                            mob_index,
                            f64::from(damage),
                            self.player.x,
                            self.player.z,
                        ) {
                            self.handle_mob_killed(&kind, hostile, mx, my, mz);
                        }
                    }
                }
                crate::projectile_system::ProjectileEvent::DestroyEndCrystal(cid) => {
                    let _ = self
                        .end_dimension_system
                        .handle_crystal_destroyed(&mut self.end_dragon, cid);
                }
                crate::projectile_system::ProjectileEvent::HitEnderDragon { x, y, z, .. } => {
                    self.particle_system
                        .emit_burst(x as f32, y as f32, z as f32, "#c084fc", 10, false);
                    self.push_audio(EngineAudioEvent::Hurt);
                }
                crate::projectile_system::ProjectileEvent::ArrowStuck {
                    x,
                    y,
                    z,
                    sound,
                    color,
                } => {
                    self.particle_system
                        .emit_burst(x as f32, y as f32, z as f32, color, 4, false);
                    self.push_audio(EngineAudioEvent::BlockPlace(sound));
                }
                crate::projectile_system::ProjectileEvent::SpawnParticles {
                    x,
                    y,
                    z,
                    color,
                    count,
                } => {
                    self.particle_system
                        .emit_burst(x as f32, y as f32, z as f32, color, count, false);
                }
            }
        }
    }

    fn update_beacons(&mut self, dt: f64, active_play: bool) {
        let needs_heal = self.hp < self.max_hp;
        let heal_hp = {
            let world_ref = match self.dimension {
                DimensionId::Overworld => &self.overworld,
                DimensionId::Nether => &self.nether,
                DimensionId::End => &self.end,
            };
            self.beacon_system.update(
                dt,
                active_play,
                self.player.x,
                self.player.z,
                needs_heal,
                |bx, by, bz| world_ref.get_block(bx, by, bz),
            )
        };
        if heal_hp > 0 && self.hp < self.max_hp {
            self.hp = (self.hp + heal_hp).min(self.max_hp);
        }
    }

    fn update_campfires_and_jukebox(&mut self, dt: f64) {
        let (camp_events, juke_events) = {
            let world_ref = match self.dimension {
                DimensionId::Overworld => &self.overworld,
                DimensionId::Nether => &self.nether,
                DimensionId::End => &self.end,
            };
            let c = self.campfire_jukebox.update_campfires(
                dt,
                [self.player.x, self.player.y, self.player.z],
                |bx, by, bz| world_ref.get_block(bx, by, bz),
            );
            let j = self
                .campfire_jukebox
                .update_jukebox(dt, |bx, by, bz| world_ref.get_block(bx, by, bz));
            (c, j)
        };
        for ev in camp_events {
            match ev {
                crate::campfire_jukebox_system::CampfireEvent::CookedDrop {
                    id,
                    x,
                    y,
                    z,
                    vx,
                    vy,
                    vz,
                    pickup_delay,
                } => {
                    self.drop_system
                        .spawn(id, 1, x, y, z, vx, vy, vz, pickup_delay);
                }
                crate::campfire_jukebox_system::CampfireEvent::PlaySizzle => {
                    self.push_audio(EngineAudioEvent::SteamHiss);
                }
                crate::campfire_jukebox_system::CampfireEvent::Particle {
                    x,
                    y,
                    z,
                    color,
                    count,
                }
                | crate::campfire_jukebox_system::CampfireEvent::Smoke {
                    x,
                    y,
                    z,
                    color,
                    count,
                } => {
                    self.particle_system
                        .emit_burst(x as f32, y as f32, z as f32, color, count, true);
                }
            }
        }
        for ev in juke_events {
            if let crate::campfire_jukebox_system::JukeboxEvent::NoteParticle {
                x,
                y,
                z,
                color,
                count,
            } = ev
            {
                self.particle_system
                    .emit_burst(x as f32, y as f32, z as f32, color, count, false);
            }
        }
    }

    fn update_drops(&mut self, dt: f64) {
        let events = {
            let world_ref = match self.dimension {
                DimensionId::Overworld => &self.overworld,
                DimensionId::Nether => &self.nether,
                DimensionId::End => &self.end,
            };
            self.drop_system.update(
                dt,
                [self.player.x, self.player.y, self.player.z],
                |bx, by, bz| world_ref.get_block(bx, by, bz),
                |_| true,
            )
        };
        for ev in events {
            match ev {
                DropEvent::PickedUp { id, count } => {
                    let added = add_item_to_inventory(&mut self.inventory, id, u32::from(count));
                    if added > 0 {
                        self.push_audio(EngineAudioEvent::Pickup);
                        self.backpack_pulse_token = self.backpack_pulse_token.wrapping_add(1);
                        self.hud_dirty = true;
                    }
                }
                DropEvent::BurnedInLava { x, y, z } => {
                    self.particle_system
                        .emit_burst(x as f32, y as f32, z as f32, "#f97316", 6, false);
                    self.push_audio(EngineAudioEvent::SteamHiss);
                }
            }
        }
    }

    fn step_fluids(&mut self, dt: f64) {
        let player_pos = [self.player.x, self.player.y, self.player.z];
        let world_mut = match self.dimension {
            DimensionId::Overworld => &mut self.overworld,
            DimensionId::Nether => &mut self.nether,
            DimensionId::End => &mut self.end,
        };
        let mut bridge = EngineWorldBridge(world_mut);
        let outcome = self.world_sim.step(dt, &mut bridge, player_pos);
        let has_reaction = outcome
            .water_result
            .as_ref()
            .is_some_and(|r| !r.reactions.is_empty())
            || outcome
                .lava_result
                .as_ref()
                .is_some_and(|r| !r.reactions.is_empty());
        if has_reaction {
            self.push_audio(EngineAudioEvent::SteamHiss);
            self.unlock_advancement(AdvancementId::Hydrodynamics);
        }
    }

    fn step_hopper_vacuum(&mut self, dt: f64) {
        self.hopper_accum += dt;
        if self.hopper_accum < 0.45 || self.drop_system.items.is_empty() {
            return;
        }
        self.hopper_accum = 0.0;
        let dim_str = match self.dimension {
            DimensionId::Overworld => "overworld",
            DimensionId::Nether => "nether",
            DimensionId::End => "end",
        };
        let dirs = [(0, -1, 0), (1, 0, 0), (-1, 0, 0), (0, 0, 1), (0, 0, -1)];
        let mut idx = self.drop_system.items.len();
        while idx > 0 {
            idx -= 1;
            let drop = &self.drop_system.items[idx];
            if drop.picking_up {
                continue;
            }
            let bx = drop.x.floor() as i32;
            let by = (drop.y - 0.15).floor() as i32;
            let bz = drop.z.floor() as i32;
            if self.active_world().get_block(bx, by, bz) == BlockId::HOPPER {
                let drop_id = drop.id;
                let drop_count = drop.count;
                let mut stored = false;
                for (ox, oy, oz) in dirs {
                    if self.active_world().get_block(bx + ox, by + oy, bz + oz) == BlockId::CHEST {
                        let key = chest_pos_key(dim_str, bx + ox, by + oy, bz + oz);
                        let slots = get_or_create_chest_slots(&mut self.chest_storages, &key);
                        if add_item_to_inventory(slots, drop_id, u32::from(drop_count)) > 0 {
                            stored = true;
                            break;
                        }
                    }
                }
                if stored {
                    self.drop_system.items.remove(idx);
                    self.particle_system.emit_burst(
                        bx as f32 + 0.5,
                        by as f32 + 0.9,
                        bz as f32 + 0.5,
                        "#94a3b8",
                        5,
                        false,
                    );
                }
            }
        }
    }

    fn trigger_acoustic_vibration(&mut self, x: f64, y: f64, z: f64, source: VibrationSource) {
        if source.loudness(self.player.sneaking) == 0 {
            return;
        }
        if self.dimension == DimensionId::Overworld && y <= 18.0 {
            let below = self
                .active_world()
                .get_block(x.floor() as i32, (y - 1.0).floor() as i32, z.floor() as i32);
            if below == BlockId::SCULK_BLOCK {
                self.unlock_advancement(AdvancementId::DeepDark);
            }
        }
    }
}
