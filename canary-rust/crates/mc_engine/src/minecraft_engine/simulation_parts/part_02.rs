impl<W: EngineWorld> MinecraftEngine<W> {
    // --- Main Frame Tick (`step`) ---

    /// Advances the entire engine simulation by `dt` seconds (clamped to `[0, 0.1]`).
    pub fn step(&mut self, raw_dt: f64) {
        if self.disposed {
            return;
        }
        let dt = raw_dt.clamp(0.0, 0.1);
        self.water_time += dt;

        if self.toast_timer > 0.0 {
            self.toast_timer -= dt;
            if self.toast_timer <= 0.0 {
                self.toast_message = None;
                self.hud_dirty = true;
            }
        }
        if self.advancement_banner_timer > 0.0 {
            self.advancement_banner_timer -= dt;
            if self.advancement_banner_timer <= 0.0 {
                self.advancement_banner = None;
                self.hud_dirty = true;
            }
        }
        if self.damage_flash > 0.0 {
            self.damage_flash = (self.damage_flash - dt * 1.8).max(0.0);
        }
        if self.camera_trauma > 0.0 {
            self.camera_trauma = (self.camera_trauma - dt * 2.4).max(0.0);
        }

        if self.app_state == AppState::Title {
            self.title_orbit_angle += dt * 0.09;
            let radius = 22.0;
            self.camera.position = [
                self.player.x + self.title_orbit_angle.cos() * radius,
                (self.player.y + 11.0).max(34.0),
                self.player.z + self.title_orbit_angle.sin() * radius,
            ];
            self.sky.update(dt * 0.35, self.dimension, true, false);
            self.stream_chunks();
            return;
        }

        if matches!(self.app_state, AppState::Paused | AppState::GameOver) {
            return;
        }

        if self.hitstop_timer > 0.0 {
            self.hitstop_timer = (self.hitstop_timer - dt).max(0.0);
            let world_ref = match self.dimension {
                DimensionId::Overworld => &self.overworld,
                DimensionId::Nether => &self.nether,
                DimensionId::End => &self.end,
            };
            let _ = self
                .particle_system
                .update(dt as f32, |x, y, z| is_block_solid(world_ref.get_block(x, y, z)));
            return;
        }

        let active_play = self.app_state == AppState::Playing;
        let key_forward = if active_play {
            let fwd = i32::from(self.keys.contains("KeyW") || self.keys.contains("ArrowUp"));
            let back = i32::from(self.keys.contains("KeyS") || self.keys.contains("ArrowDown"));
            f64::from(fwd - back)
        } else {
            0.0
        };
        let key_strafe = if active_play {
            let right = i32::from(self.keys.contains("KeyD") || self.keys.contains("ArrowRight"));
            let left = i32::from(self.keys.contains("KeyA") || self.keys.contains("ArrowLeft"));
            f64::from(right - left)
        } else {
            0.0
        };
        let forward = if active_play {
            (key_forward + self.virtual_forward).clamp(-1.0, 1.0)
        } else {
            0.0
        };
        let strafe = if active_play {
            (key_strafe + self.virtual_strafe).clamp(-1.0, 1.0)
        } else {
            0.0
        };

        let prev_x = self.player.x;
        let prev_z = self.player.z;
        let prev_on_ground = self.player.on_ground;
        let pre_step_vy = self.player.vy;
        if prev_on_ground {
            self.air_peak_y = self.player.y;
        } else if self.player.y > self.air_peak_y {
            self.air_peak_y = self.player.y;
        }

        let feet_pre = self.active_world().get_block(
            self.player.x.floor() as i32,
            (self.player.y + 0.3).floor() as i32,
            self.player.z.floor() as i32,
        );
        let head_pre = self.active_world().get_block(
            self.player.x.floor() as i32,
            (self.player.y + 1.3).floor() as i32,
            self.player.z.floor() as i32,
        );
        let in_cobweb = feet_pre == BlockId::COBWEB || head_pre == BlockId::COBWEB;
        let beacon_speed_mult = if self.beacon_system.active_aura == Some(BeaconEffectId::Speed) {
            1.32
        } else {
            1.0
        };
        let swiftness_mult =
            (if has_status_effect(&self.status_effects, StatusEffectId::Swiftness) {
                1.38
            } else {
                1.0
            }) * beacon_speed_mult
                * (if in_cobweb { 0.28 } else { 1.0 });

        // Spyglass & quick-zoom state
        let wants_spyglass = active_play
            && ((self.right_mouse_held && self.held_item() == Some(BlockId::SPYGLASS))
                || (self.keys.contains("KeyZ") && self.has_spyglass()));
        let wants_quick_zoom = active_play && self.keys.contains("KeyZ") && !wants_spyglass;
        if wants_spyglass != self.spyglass_zooming || wants_quick_zoom != self.quick_zooming {
            if wants_spyglass != self.spyglass_zooming {
                self.spyglass_zooming = wants_spyglass;
                self.push_audio(EngineAudioEvent::SpyglassClick(wants_spyglass));
            }
            self.quick_zooming = wants_quick_zoom;
            self.hud_dirty = true;
        }

        if self.hit_marker_timer > 0.0 {
            self.hit_marker_timer = (self.hit_marker_timer - dt).max(0.0);
        }
        if self.last_hit_mob_timer > 0.0 {
            self.last_hit_mob_timer = (self.last_hit_mob_timer - dt).max(0.0);
            if self.last_hit_mob_timer == 0.0 {
                self.last_hit_mob_id = None;
            }
        }
        if self.attack_cooldown > 0.0 {
            self.attack_cooldown = (self.attack_cooldown - dt).max(0.0);
        }
        if self.bow_charging && active_play && self.held_item() == Some(BlockId::BOW) {
            self.bow_charge = (self.bow_charge + dt / 0.85).min(1.0);
        } else if self.bow_charging {
            self.bow_charging = false;
            self.bow_charge = 0.0;
        }

        // Player movement physics (when not mounted on a boat/minecart/horse)
        if self.vehicle_system.riding_boat_id.is_none()
            && self.vehicle_system.riding_minecart_id.is_none()
            && self.horse_system.riding_horse_id.is_none()
        {
            let world_ref = match self.dimension {
                DimensionId::Overworld => &self.overworld,
                DimensionId::Nether => &self.nether,
                DimensionId::End => &self.end,
            };
            let fluid_bridge = EngineWorldRefBridge(world_ref);
            let fluid_flow = self.world_sim.fluids.compute_flow_vector(
                &fluid_bridge,
                self.player.x,
                self.player.y + 0.35,
                self.player.z,
            );
            let sneak_input = active_play
                && (self.keys.contains("KeyC")
                    || self.keys.contains("ControlLeft")
                    || self.virtual_sneak);
            let auto_jump = active_play
                && should_trigger_auto_jump(
                    AutoJumpState {
                        enabled: self.player_settings.auto_jump,
                        on_ground: self.player.on_ground,
                        flying: self.player.flying,
                        sneaking: sneak_input,
                        in_water: self.player.in_water,
                        forward_input: forward,
                        x: self.player.x,
                        y: self.player.y,
                        z: self.player.z,
                        yaw: self.player.yaw,
                    },
                    |bx, by, bz| is_block_solid(world_ref.get_block(bx, by, bz)),
                );
            let movement = MovementInput {
                forward,
                strafe,
                jump_held: active_play
                    && (self.keys.contains("Space") || self.virtual_jump_held || auto_jump),
                jump_just_pressed: active_play && (self.jump_just_pressed || auto_jump),
                sprint: active_play
                    && (self.keys.contains("ShiftLeft")
                        || self.keys.contains("ShiftRight")
                        || self.double_tap_sprint.active
                        || self.virtual_sprint),
                sneak: sneak_input,
                creative: self.mode == GameMode::Creative,
                wearing_elytra: self.armor.chestplate == Some(BlockId::ELYTRA),
                speed_multiplier: swiftness_mult,
                fluid_current: Some(fluid_flow),
            };
            step_player_physics(&mut self.player, &movement, dt, |bx, by, bz| {
                world_ref.get_block(bx, by, bz)
            });

            if prev_on_ground && !self.player.on_ground && self.player.vy > 2.5 {
                self.world_stats.jumps = self.world_stats.jumps.saturating_add(1);
            }
            if (self.beacon_system.active_aura == Some(BeaconEffectId::JumpBoost)
                || has_status_effect(&self.status_effects, StatusEffectId::JumpBoost))
                && prev_on_ground
                && !self.player.on_ground
                && self.player.vy > 4.0
            {
                let boost = if has_status_effect(&self.status_effects, StatusEffectId::JumpBoost) {
                    1.36
                } else {
                    1.24
                };
                self.player.vy *= boost;
            }
        }
        self.jump_just_pressed = false;

        let shield_equipped = self.held_item() == Some(BlockId::SHIELD)
            || self
                .offhand_slot
                .as_ref()
                .is_some_and(|s| s.id == BlockId::SHIELD);
        self.blocking_with_shield = active_play
            && shield_equipped
            && (self.player.sneaking || (self.right_mouse_held && !self.spyglass_zooming));

        // Nether & End portal warp timers
        if self.portal_cooldown > 0.0 {
            self.portal_cooldown = (self.portal_cooldown - dt).max(0.0);
        }
        let feet_block = self.active_world().get_block(
            self.player.x.floor() as i32,
            (self.player.y + 0.3).floor() as i32,
            self.player.z.floor() as i32,
        );
        let head_block = self.active_world().get_block(
            self.player.x.floor() as i32,
            (self.player.y + 1.3).floor() as i32,
            self.player.z.floor() as i32,
        );
        let inside_nether_portal = active_play
            && self.portal_cooldown <= 0.0
            && (feet_block == BlockId::NETHER_PORTAL || head_block == BlockId::NETHER_PORTAL);
        let inside_end_portal = active_play
            && self.portal_cooldown <= 0.0
            && (feet_block == BlockId::END_PORTAL || head_block == BlockId::END_PORTAL);
        if inside_end_portal {
            self.portal_timer += dt;
            self.portal_overlay = (self.portal_timer / 0.45).min(1.0);
            if self.portal_timer >= 0.45 {
                let target = if self.dimension == DimensionId::End {
                    DimensionId::Overworld
                } else {
                    DimensionId::End
                };
                self.switch_dimension(target);
                return;
            }
        } else if inside_nether_portal {
            self.portal_timer += dt;
            self.portal_overlay = (self.portal_timer / 1.45).min(1.0);
            if self.portal_timer >= 1.45 {
                let target = if self.dimension == DimensionId::Overworld {
                    DimensionId::Nether
                } else {
                    DimensionId::Overworld
                };
                self.switch_dimension(target);
                return;
            }
        } else {
            self.portal_timer = (self.portal_timer - dt * 2.5).max(0.0);
            self.portal_overlay = (self.portal_overlay - dt * 2.5).max(0.0);
        }

        // Play time, distance, pressure plate TNT trap, jump/land/footstep foley
        let step_dist = (self.player.x - prev_x).hypot(self.player.z - prev_z);
        if active_play {
            self.world_stats.play_time_seconds += dt;
            if step_dist > 0.0 && step_dist < 8.0 {
                self.world_stats.distance_walked += step_dist;
            }
        }
        let under_block = self.active_world().get_block(
            self.player.x.floor() as i32,
            (self.player.y - 0.2).floor() as i32,
            self.player.z.floor() as i32,
        );
        let under_sound = block_sound_material(under_block);

        if self.pressure_plate_cooldown > 0.0 {
            self.pressure_plate_cooldown = (self.pressure_plate_cooldown - dt).max(0.0);
        }
        if active_play
            && self.pressure_plate_cooldown <= 0.0
            && matches!(
                feet_block,
                BlockId::PRESSURE_PLATE | BlockId::PRESSURE_PLATE_PRESSED
            )
        {
            let px = self.player.x.floor() as i32;
            let py = self.player.y.floor() as i32;
            let pz = self.player.z.floor() as i32;
            let mut triggered = false;
            for dy in -2..=0 {
                for dz in -1..=1 {
                    for dx in -1..=1 {
                        if self.active_world().get_block(px + dx, py + dy, pz + dz) == BlockId::TNT
                        {
                            let fuse = 1.7 + self.rng.next_f64() * 0.25;
                            self.ignite_tnt(px + dx, py + dy, pz + dz, fuse);
                            triggered = true;
                        }
                    }
                }
            }
            if triggered {
                self.pressure_plate_cooldown = 4.0;
                self.unlock_advancement(AdvancementId::DungeonRaider);
                self.show_toast("Сработала ловушка в пустынной пирамиде! Бегите!");
            }
        }

        if active_play {
            if prev_on_ground && !self.player.on_ground && !self.player.in_water && self.player.vy > 4.0 {
                self.push_audio(EngineAudioEvent::Jump(under_sound));
            }
            let fall_dist = (self.air_peak_y - self.player.y).max(0.0);
            match get_movement_sfx_kind(
                self.was_on_ground,
                self.player.on_ground,
                self.was_in_water,
                self.player.in_water,
                fall_dist,
            ) {
                MovementSfxKind::SplashEnter => {
                    self.push_audio(EngineAudioEvent::WaterSplash(true));
                }
                MovementSfxKind::SplashExit => {
                    self.push_audio(EngineAudioEvent::WaterSplash(false));
                }
                MovementSfxKind::LandHeavy => {
                    self.push_audio(EngineAudioEvent::Land {
                        material: under_sound,
                        heavy: true,
                    });
                }
                MovementSfxKind::LandSoft => {
                    self.push_audio(EngineAudioEvent::Land {
                        material: under_sound,
                        heavy: false,
                    });
                }
                MovementSfxKind::None => {}
            }
        }
        self.was_on_ground = self.player.on_ground;
        self.was_in_water = self.player.in_water;

        if self.player.last_fall_damage > 0 {
            self.damage_player(self.player.last_fall_damage, false, false);
        }

        // Footsteps & swimming strokes
        if self.player.in_water && step_dist > 0.001 {
            self.walk_bob_phase += step_dist * 1.8;
            self.swim_stroke_dist += step_dist;
            if self.swim_stroke_dist >= 2.25 {
                self.swim_stroke_dist = 0.0;
                self.push_audio(EngineAudioEvent::SwimStroke);
            }
        } else if self.player.on_ground && step_dist > 0.001 {
            self.walk_bob_phase += step_dist * 2.8;
            self.footstep_dist += step_dist;
            let stride = if self.player.sprinting {
                1.65
            } else if self.player.sneaking {
                2.3
            } else {
                1.95
            };
            if self.footstep_dist >= stride {
                self.footstep_dist = 0.0;
                let wet = self.dimension == DimensionId::Overworld
                    && self.sky.weather == WeatherType::Rain
                    && self.sky.weather_blend > 0.25
                    && !self.last_player_sheltered;
                let armored = self.armor.helmet.is_some()
                    || self.armor.chestplate.is_some()
                    || self.armor.leggings.is_some()
                    || self.armor.boots.is_some();
                self.push_audio(EngineAudioEvent::Footstep {
                    material: under_sound,
                    sprinting: self.player.sprinting,
                    sneaking: self.player.sneaking,
                    wet,
                    armored,
                });
                let vib = if self.player.sprinting {
                    VibrationSource::Sprint
                } else {
                    VibrationSource::Step
                };
                self.trigger_acoustic_vibration(self.player.x, self.player.y, self.player.z, vib);
                if self.player.sprinting && under_block != BlockId::AIR && under_block != BlockId::WATER {
                    self.particle_system.emit_footstep_dust(
                        self.player.x as f32,
                        self.player.y as f32,
                        self.player.z as f32,
                        under_block,
                        2,
                    );
                }
            }
        }

        // Survival hunger, natural regen, underwater oxygen, and lava burn
        if self.mode == GameMode::Survival && active_play {
            let diff_cfg = get_difficulty_config(self.difficulty);
            if diff_cfg.hunger_drain_multiplier <= 0.0 {
                self.hunger = self.max_hunger;
                self.hunger_drain_dist = 0.0;
            } else {
                let raw_drain = step_dist * if self.player.sprinting { 1.8 } else { 0.7 };
                self.hunger_drain_dist += scale_hunger_drain(raw_drain, self.difficulty);
                if self.hunger_drain_dist >= 38.0 {
                    self.hunger_drain_dist = 0.0;
                    self.hunger = self.hunger.saturating_sub(1);
                }
            }

            let regen_interval = if diff_cfg.peaceful_regen_interval_sec > 0.0 {
                diff_cfg.peaceful_regen_interval_sec
            } else if self.hunger >= 16 {
                4.0
            } else {
                0.0
            };
            if regen_interval > 0.0 && self.hp < self.max_hp {
                self.regen_timer += dt;
                if self.regen_timer >= regen_interval {
                    self.regen_timer = 0.0;
                    self.hp = (self.hp + 1).min(self.max_hp);
                }
            } else {
                self.regen_timer = 0.0;
            }

            if self.player.head_in_water {
                if has_status_effect(&self.status_effects, StatusEffectId::ConduitPower) {
                    self.oxygen = self.max_oxygen;
                } else {
                    self.oxygen = (self.oxygen - dt * 1.25).max(0.0);
                    if self.oxygen <= 0.0 {
                        self.regen_timer += dt;
                        if self.regen_timer >= 1.2 {
                            self.regen_timer = 0.0;
                            self.damage_player(2, true, false);
                        }
                    }
                }
            } else {
                self.oxygen = (self.oxygen + dt * 3.5).min(self.max_oxygen);
            }

            let lava_res = step_lava_burn_damage(
                &mut self.lava_burn_state,
                self.player.in_lava,
                self.player.in_water,
                has_status_effect(&self.status_effects, StatusEffectId::FireResistance),
                false,
                dt,
            );
            if lava_res.damage > 0 {
                self.damage_player(lava_res.damage, true, false);
            }
            if lava_res.on_fire && (lava_res.damage > 0 || self.rng.next_f64() < dt * 4.0) {
                self.particle_system.emit_burst(
                    self.player.x as f32,
                    (self.player.y + 0.85) as f32,
                    self.player.z as f32,
                    "#ff6b00",
                    if lava_res.damage >= 4 { 8 } else { 4 },
                    false,
                );
            }
        }

        // Active status effects & nearby crops
        if !self.status_effects.is_empty() && active_play {
            tick_status_effects(&mut self.status_effects, dt);
            if has_status_effect(&self.status_effects, StatusEffectId::Regeneration)
                && self.hp < self.max_hp
            {
                self.regen_effect_accum += dt;
                if self.regen_effect_accum >= 1.6 {
                    self.regen_effect_accum = 0.0;
                    self.hp = (self.hp + 1).min(self.max_hp);
                }
            } else {
                self.regen_effect_accum = 0.0;
            }
        }
        if active_play {
            let player_pos = [self.player.x, self.player.y, self.player.z];
            let world_mut = match self.dimension {
                DimensionId::Overworld => &mut self.overworld,
                DimensionId::Nether => &mut self.nether,
                DimensionId::End => &mut self.end,
            };
            let mut bridge = EngineWorldBridge(world_mut);
            let _ = self.world_sim.tick_nearby_crops(dt, &mut bridge, player_pos);
        }

        // Camera feel, 3rd-person wall pull-in, FOV damping & viewmodel bob
        let base_fov = self.photo_fov_override.unwrap_or_else(|| {
            compute_effective_base_fov(self.player_settings.fov, self.camera.aspect)
        });
        let just_landed = !prev_on_ground && self.player.on_ground && !self.player.in_water;
        let cam_feel = step_camera_feel(
            &mut self.camera_feel,
            &CameraFeelInput {
                dt,
                just_landed,
                impact_speed: (-pre_step_vy).max(0.0),
                strafe,
                sprinting: self.player.sprinting,
                gliding: self.player.gliding,
                underwater: self.player.head_in_water,
                spyglass_zooming: self.spyglass_zooming,
                quick_zooming: self.quick_zooming,
                base_fov,
                sneaking: self.player.sneaking,
                step_up_delta: self.player.last_step_up_delta,
                look_angles: Some((self.player.yaw, self.player.pitch)),
            },
        );
        let eff_eye_y = PLAYER_EYE_HEIGHT + cam_feel.eye_dip_offset;
        self.camera.yaw = self.player.yaw;
        self.camera.pitch = self.player.pitch;
        self.camera.roll = if self.camera_view == CameraView::First {
            cam_feel.camera_roll_rad
        } else {
            0.0
        };
        self.camera.recompute_forward();
        let fwd = self.camera.forward;

        if self.camera_view == CameraView::Third {
            let mut pull_dist = 3.8;
            let mut d = 0.5;
            while d <= 3.8 {
                let cx = self.player.x - fwd[0] * d;
                let cy = self.player.y + eff_eye_y - fwd[1] * d + 0.25;
                let cz = self.player.z - fwd[2] * d;
                if is_block_solid(self.active_world().get_block(
                    cx.floor() as i32,
                    cy.floor() as i32,
                    cz.floor() as i32,
                )) {
                    pull_dist = (d - 0.35).max(0.65);
                    break;
                }
                d += 0.25;
            }
            self.camera.position = [
                self.player.x - fwd[0] * pull_dist,
                self.player.y + eff_eye_y - fwd[1] * pull_dist + 0.25,
                self.player.z - fwd[2] * pull_dist,
            ];
            self.viewmodel.visible = false;
        } else {
            self.camera.position = [self.player.x, self.player.y + eff_eye_y, self.player.z];
            self.viewmodel.visible =
                !self.spyglass_zooming && !self.quick_zooming && self.photo_fov_override.is_none();
        }
        let fov_alpha = 1.0 - (-cam_feel.fov_damp_rate * dt).exp();
        self.camera.fov += (cam_feel.target_fov - self.camera.fov) * fov_alpha;

        if self.swing_timer > 0.0 {
            self.swing_timer = (self.swing_timer - dt).max(0.0);
        }
        let swing_angle = ((self.swing_timer / 0.24) * PI).sin() * 0.72;
        self.viewmodel.held_item = self.held_item();
        self.viewmodel.offhand_item = self.offhand_slot.as_ref().map(|s| s.id);
        self.viewmodel.position = [
            self.walk_bob_phase.cos() * 0.022 + cam_feel.viewmodel_sway_x,
            -self.walk_bob_phase.sin().abs() * 0.028
                + cam_feel.viewmodel_equip_y_offset
                + cam_feel.viewmodel_sway_y,
            -swing_angle * 0.18,
        ];
        self.viewmodel.rotation = [
            -swing_angle * 0.85,
            swing_angle * 0.35 + cam_feel.viewmodel_sway_x * 1.4,
            0.0,
        ];
        self.avatar.set_gliding(self.player.gliding);

        // Zero-GC 3D DDA Voxel raycast from player eye line
        let eye_origin = [self.player.x, self.player.y + eff_eye_y, self.player.z];
        let world_ref = match self.dimension {
            DimensionId::Overworld => &self.overworld,
            DimensionId::Nether => &self.nether,
            DimensionId::End => &self.end,
        };
        let hit_found = raycast_voxel_bounded_into(
            &mut self.ray_hit_scratch,
            eye_origin,
            fwd,
            5.5,
            |bx, by, bz| world_ref.get_block(bx, by, bz).0,
            false,
            0,
            64,
        );
        self.current_target = if hit_found {
            Some(self.ray_hit_scratch)
        } else {
            None
        };

        if let Some(hit) = self.current_target
            && active_play
        {
            self.viewmodel.highlight_visible = true;
            self.viewmodel.highlight_pos = [hit.x, hit.y, hit.z];
            self.viewmodel.highlight_interactive = is_interactive_block(BlockId(hit.block_id));
        } else {
            self.viewmodel.highlight_visible = false;
        }

        // Target mob inspector
        if active_play {
            let inspected_idx = self.mobs.hit_test_ray(eye_origin, fwd, 9.0).or_else(|| {
                let id = self.last_hit_mob_id?;
                self.mobs
                    .mobs
                    .iter()
                    .position(|m| m.id == id && !m.dead && m.dying_timer <= 0.0)
            });
            self.target_mob_info = inspected_idx.and_then(|idx| {
                let m = &self.mobs.mobs[idx];
                if m.kind == "wither_boss" || m.kind == "warden" {
                    return None;
                }
                let dist = ((m.x - self.player.x).powi(2)
                    + (m.y - self.player.y).powi(2)
                    + (m.z - self.player.z).powi(2))
                .sqrt();
                Some(InspectedMobHud {
                    id: m.id,
                    kind: m.kind.clone(),
                    name: m.kind.clone(),
                    hp: m.hp.ceil() as u32,
                    max_hp: m.max_hp,
                    hostile: m.hostile && !m.tamed,
                    tamed: m.tamed,
                    is_baby: m.is_baby,
                    distance: (dist * 10.0).round() / 10.0,
                })
            });
        } else {
            self.target_mob_info = None;
        }

        // Mining & Right-Click placement / interaction
        if active_play {
            self.update_mining(dt);
            if self.right_mouse_just_pressed {
                self.right_mouse_just_pressed = false;
                self.handle_right_click_action();
            }
        }

        // Biomes, Neo combat combo decay, Neo Journal & handheld dynamic light
        let current_biome = self
            .active_world()
            .get_biome_at(self.player.x.floor() as i32, self.player.z.floor() as i32);
        let _ = step_neo_combat(&mut self.neo_combat, dt);
        if self.biome_banner_timer > 0.0 {
            self.biome_banner_timer = (self.biome_banner_timer - dt).max(0.0);
            if self.biome_banner_timer == 0.0 {
                self.biome_banner_ru = None;
            }
        }
        if active_play {
            if self.last_visited_biome.is_none() {
                self.last_visited_biome = Some(current_biome);
                self.biomes_visited.insert(current_biome);
            } else if self.last_visited_biome != Some(current_biome) {
                self.last_visited_biome = Some(current_biome);
                if self.biomes_visited.insert(current_biome) {
                    self.biome_banner_ru = Some(biome_label_ru(current_biome).to_string());
                    self.biome_banner_timer = 3.2;
                }
            }
            self.neo_journal_check_accum += dt;
            if self.neo_journal_check_accum >= 1.5 {
                self.neo_journal_check_accum = 0.0;
                self.check_neo_journal_completions();
            }
        }

        let light_spec = compute_handheld_light_spec(
            self.held_item(),
            self.offhand_slot.as_ref().map(|s| s.id),
            self.world_stats.play_time_seconds,
        );
        self.handheld_light_label = if light_spec.active {
            light_spec.label_ru.to_string()
        } else {
            String::new()
        };

        // Sky, TNT, Projectiles, Beacons, Campfires, Jukebox, Sound 2.0 acoustics
        self.sky.update(
            dt,
            self.dimension,
            self.game_rules.do_daylight_cycle,
            self.game_rules.do_weather_cycle,
        );
        self.update_primed_tnts(dt);
        self.update_projectiles(dt);
        self.update_beacons(dt, active_play);
        self.update_campfires_and_jukebox(dt);

        if active_play {
            let roof_y = self.active_world().find_highest_solid_y(
                self.player.x.floor() as i32,
                self.player.z.floor() as i32,
            );
            self.last_player_sheltered =
                self.dimension != DimensionId::Overworld || f64::from(roof_y) > self.player.y + 1.8;
            self.acoustic_probe_accum += dt;
            if self.acoustic_probe_accum >= 0.25 {
                self.acoustic_probe_accum = 0.0;
                let world_ref = match self.dimension {
                    DimensionId::Overworld => &self.overworld,
                    DimensionId::Nether => &self.nether,
                    DimensionId::End => &self.end,
                };
                self.cached_acoustic_profile = probe_voxel_acoustics(
                    self.player.x,
                    self.player.y + PLAYER_EYE_HEIGHT,
                    self.player.z,
                    to_acoustic_dimension(self.dimension),
                    self.player.head_in_water,
                    |bx, by, bz| world_ref.get_block(bx, by, bz).0,
                    |id| is_block_solid(BlockId(id)),
                    14,
                );
                self.cached_world_emitters = scan_nearby_world_emitters(
                    self.player.x,
                    self.player.y + 0.5,
                    self.player.z,
                    |bx, by, bz| world_ref.get_block(bx, by, bz).0,
                    7,
                );
            }
        }

        if self.totem_flash > 0.0 {
            self.totem_flash = (self.totem_flash - dt * 0.72).max(0.0);
        }
        if self.darkness_pulse > 0.0 {
            self.darkness_pulse = (self.darkness_pulse - dt * 0.45).max(0.0);
        }

        // Hopper auto-vacuum into adjacent chests
        if active_play {
            self.step_hopper_vacuum(dt);
        }

        // Mobs, particles, drops, fluids & directional circular chunk streaming
        self.mobs.step(dt);
        self.update_drops(dt);
        self.step_fluids(dt);
        let world_ref = match self.dimension {
            DimensionId::Overworld => &self.overworld,
            DimensionId::Nether => &self.nether,
            DimensionId::End => &self.end,
        };
        let _ = self
            .particle_system
            .update(dt as f32, |x, y, z| is_block_solid(world_ref.get_block(x, y, z)));
        self.stream_chunks();

        // Throttled 10Hz HUD snapshot refresh
        self.hud_sync_accum += dt;
        if self.hud_dirty || self.hud_sync_accum >= 0.1 {
            self.hud_sync_accum = 0.0;
            self.hud_dirty = false;
            self.last_hud_snapshot = Some(self.build_hud_snapshot());
        }
    }
}
