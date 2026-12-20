impl<W: EngineWorld> MinecraftEngine<W> {

    pub fn build_structure(&mut self, blueprint: BlueprintId) -> u32 {
        let cx = self.player.x.floor() as i32 + 4;
        let cy = self.player.y.floor() as i32;
        let cz = self.player.z.floor() as i32;
        let mut edits = Vec::new();
        match blueprint {
            BlueprintId::OakCabin => {
                for dx in -2..=2 {
                    for dz in -2..=2 {
                        edits.push(VoxelEdit { x: cx + dx, y: cy - 1, z: cz + dz, block_id: BlockId::COBBLESTONE });
                        edits.push(VoxelEdit { x: cx + dx, y: cy + 3, z: cz + dz, block_id: BlockId::OAK_PLANKS });
                        let edge = dx.abs() == 2 || dz.abs() == 2;
                        if edge {
                            for dy in 0..=2 {
                                if dx == 0 && dz == -2 && dy <= 1 {
                                    continue;
                                }
                                let id = if dx.abs() == 2 && dz.abs() == 2 {
                                    BlockId::OAK_LOG
                                } else if dy == 1 && (dx == 0 || dz == 0) {
                                    BlockId::GLASS
                                } else {
                                    BlockId::OAK_PLANKS
                                };
                                edits.push(VoxelEdit { x: cx + dx, y: cy + dy, z: cz + dz, block_id: id });
                            }
                        }
                    }
                }
                edits.push(VoxelEdit { x: cx, y: cy + 2, z: cz, block_id: BlockId::GLOWSTONE });
            }
            BlueprintId::WatchTower => {
                for dy in 0..=7 {
                    for dx in -1..=1 {
                        for dz in -1..=1 {
                            if dx == 0 && dz == 0 && dy < 7 {
                                continue;
                            }
                            edits.push(VoxelEdit {
                                x: cx + dx,
                                y: cy + dy,
                                z: cz + dz,
                                block_id: if dy == 7 { BlockId::BRICKS } else { BlockId::COBBLESTONE },
                            });
                        }
                    }
                }
            }
            BlueprintId::StoneBridge => {
                for dx in 0..=8 {
                    for dz in -1..=1 {
                        edits.push(VoxelEdit { x: cx + dx, y: cy, z: cz + dz, block_id: BlockId::BRICKS });
                    }
                }
            }
            BlueprintId::NetherShrine => {
                for dx in -2..=2 {
                    for dz in -2..=2 {
                        edits.push(VoxelEdit { x: cx + dx, y: cy - 1, z: cz + dz, block_id: BlockId::OBSIDIAN });
                    }
                }
                edits.push(VoxelEdit { x: cx, y: cy, z: cz, block_id: BlockId::GLOWSTONE });
            }
        }
        let label = format!("Построено: {}", blueprint.label_ru());
        let placed = self.apply_batch_voxel_edits(&edits, &label);
        if placed > 0 {
            self.structures_built = self.structures_built.saturating_add(1);
            self.check_neo_journal_completions();
        }
        placed
    }

    pub fn fill_region(&mut self, block_id: BlockId, radius: i32) -> u32 {
        let r = radius.clamp(1, 12);
        let cx = self.player.x.floor() as i32;
        let cy = self.player.y.floor() as i32 - 1;
        let cz = self.player.z.floor() as i32;
        let mut edits = Vec::with_capacity(((r * 2 + 1) * (r * 2 + 1)) as usize);
        for dz in -r..=r {
            for dx in -r..=r {
                edits.push(VoxelEdit { x: cx + dx, y: cy, z: cz + dz, block_id });
            }
        }
        let label = if block_id == BlockId::AIR {
            format!("Расчистка R={r}")
        } else {
            format!("Площадка R={r}")
        };
        self.apply_batch_voxel_edits(&edits, &label)
    }

    pub fn build_sphere(&mut self, block_id: BlockId, radius: i32, hollow: bool) -> u32 {
        let r = radius.clamp(2, 10);
        let cx = self.player.x.floor() as i32;
        let cy = self.player.y.floor() as i32 + 1;
        let cz = self.player.z.floor() as i32;
        let r_sq = r * r;
        let inner_sq = (r - 1) * (r - 1);
        let mut edits = Vec::new();
        for dy in -r..=r {
            for dz in -r..=r {
                for dx in -r..=r {
                    let d2 = dx * dx + dy * dy + dz * dz;
                    if d2 <= r_sq && (!hollow || d2 >= inner_sq) {
                        edits.push(VoxelEdit { x: cx + dx, y: cy + dy, z: cz + dz, block_id });
                    }
                }
            }
        }
        let label = if hollow {
            format!("Купол R={r}")
        } else {
            format!("Сфера R={r}")
        };
        let placed = self.apply_batch_voxel_edits(&edits, &label);
        if placed > 0 {
            self.structures_built = self.structures_built.saturating_add(1);
            self.check_neo_journal_completions();
        }
        placed
    }

    pub fn build_pyramid(&mut self, block_id: BlockId, radius: i32, hollow: bool) -> u32 {
        let r = radius.clamp(2, 12);
        let cx = self.player.x.floor() as i32;
        let cy = self.player.y.floor() as i32;
        let cz = self.player.z.floor() as i32;
        let mut edits = Vec::new();
        for layer in 0..=r {
            let span = r - layer;
            for dz in -span..=span {
                for dx in -span..=span {
                    if hollow && layer < r && dx.abs() < span && dz.abs() < span {
                        continue;
                    }
                    edits.push(VoxelEdit { x: cx + dx, y: cy + layer, z: cz + dz, block_id });
                }
            }
        }
        let label = if hollow {
            format!("Полая пирамида R={r}")
        } else {
            format!("Пирамида R={r}")
        };
        let placed = self.apply_batch_voxel_edits(&edits, &label);
        if placed > 0 {
            self.structures_built = self.structures_built.saturating_add(1);
            self.check_neo_journal_completions();
        }
        placed
    }

    pub fn undo_last_build(&mut self) -> Option<(String, u32)> {
        let batch = self.build_undo_history.pop()?;
        if batch.dimension != self.dimension {
            self.build_undo_history.push(batch);
            self.show_toast("Последняя постройка находится в другом измерении");
            return None;
        }
        let mut restored = 0u32;
        for prev in batch.previous_blocks.iter().rev() {
            if self
                .active_world_mut()
                .set_block(prev.x, prev.y, prev.z, prev.block_id)
            {
                restored += 1;
            }
        }
        self.push_audio(EngineAudioEvent::BlockBreak(SoundMaterial::Wood));
        self.show_toast(format!("Отменено: {} ({restored} блоков)", batch.label));
        Some((batch.label, restored))
    }

    pub fn pick_target_block(&mut self) -> bool {
        let Some(hit) = self.current_target else {
            return false;
        };
        let picked = BlockId(hit.block_id);
        if picked == BlockId::AIR {
            return false;
        }
        for i in 0..HOTBAR_SIZE {
            if self.inventory[i].as_ref().is_some_and(|s| s.id == picked) {
                self.select_hotbar_slot(i);
                self.push_audio(EngineAudioEvent::Pickup);
                return true;
            }
        }
        for i in HOTBAR_SIZE..self.inventory.len() {
            if self.inventory[i].as_ref().is_some_and(|s| s.id == picked) {
                self.inventory.swap(self.selected_slot, i);
                self.push_audio(EngineAudioEvent::Pickup);
                self.show_toast(format!("Выбран блок: {}", item_label(picked)));
                return true;
            }
        }
        if self.mode == GameMode::Creative {
            self.inventory[self.selected_slot] = Some(InventorySlot::new(picked, 64));
            self.push_audio(EngineAudioEvent::Pickup);
            self.show_toast(format!("Выдан блок: {}", item_label(picked)));
            return true;
        }
        false
    }

    pub fn grant_starter_kit(&mut self, kit_id: StarterKitId) -> usize {
        let kit = get_starter_kit(kit_id);
        for item in kit.items {
            add_item_to_inventory(&mut self.inventory, item.id, item.count);
        }
        self.push_audio(EngineAudioEvent::Pickup);
        self.show_toast(format!("Выдан: {}", kit.label_ru));
        kit.items.len()
    }

    #[must_use]
    pub fn world_info_summary(&self) -> String {
        let preset_cfg = get_world_preset_config(self.world_preset);
        let diff_cfg = get_difficulty_config(self.difficulty);
        let dim_label = match self.dimension {
            DimensionId::Nether => "Незер",
            DimensionId::End => "Край",
            DimensionId::Overworld => "Обычный мир",
        };
        format!(
            "Мир «{}» · Тип: {} · Измерение: {} · Сложность: {} · Отмены /undo: {}",
            self.active_world().seed(),
            preset_cfg.label_ru,
            dim_label,
            diff_cfg.label_ru,
            self.build_undo_history.len()
        )
    }

    // --- Modes, Shaders, Weather, Camera, Settings, Audio, Inventory ---

    pub fn set_game_mode(&mut self, mode: GameMode) {
        self.mode = mode;
        if mode == GameMode::Creative {
            self.hp = self.max_hp;
            self.hunger = self.max_hunger;
            self.oxygen = self.max_oxygen;
        } else {
            self.player.flying = false;
        }
        self.show_toast(format!(
            "Режим: {}",
            if mode == GameMode::Creative {
                "Творческий"
            } else {
                "Выживание"
            }
        ));
    }

    pub fn set_time_of_day(&mut self, preset: TimeOfDayPreset) {
        self.sky.set_preset(preset);
        let ru = match preset {
            TimeOfDayPreset::Dawn => "Рассвет",
            TimeOfDayPreset::Day => "День",
            TimeOfDayPreset::Sunset => "Закат",
            TimeOfDayPreset::Night => "Ночь",
        };
        self.show_toast(format!("Время: {ru}"));
    }

    pub fn set_normalized_time_of_day(&mut self, time_of_day: f64) {
        self.sky.time_of_day = normalize_photo_time(time_of_day);
        self.hud_dirty = true;
    }

    pub fn set_photo_fov_override(&mut self, fov: Option<f64>) {
        self.photo_fov_override = fov.map(|v| f64::from(clamp_photo_fov(v)));
        if let Some(f) = self.photo_fov_override {
            self.camera.fov = f;
        }
        self.hud_dirty = true;
    }

    pub fn set_shader_mode(&mut self, mode: ShaderMode, notify: bool) {
        self.shader_mode = mode;
        let enabled = mode != ShaderMode::Off;
        self.shader_pack_enabled = enabled;
        self.post_pipeline.set_enabled(enabled);
        if notify {
            let label = match mode {
                ShaderMode::V2 => "Графика V2 (4K POM + WebGPU) ВКЛ",
                ShaderMode::Neo => "Шейдеры Neo 2.0 ВКЛ",
                ShaderMode::Vibrant => "Шейдеры+: Vibrant Visuals ВКЛ",
                ShaderMode::Standard => "Шейдеры: BSL ВКЛ",
                ShaderMode::Off => "Шейдеры: ВЫКЛ",
            };
            self.show_toast(label);
        } else {
            self.hud_dirty = true;
        }
    }

    pub fn toggle_shader_pack(&mut self) {
        self.set_shader_mode(cycle_shader_mode(self.shader_mode), true);
    }

    pub fn set_color_grade(&mut self, grade: ColorGradeId, notify: bool) {
        self.color_grade = grade;
        let cfg = get_color_grade_config(grade);
        if notify {
            self.show_toast(format!("Цветокоррекция: {}", cfg.label_ru));
        } else {
            self.hud_dirty = true;
        }
    }

    pub fn face_sun(&mut self) {
        let angle = self.sky.time_of_day * TAU;
        let sx = angle.cos() * 115.0;
        let sy = angle.sin() * 115.0;
        let sz = -28.0;
        let horiz = sx.hypot(sz).max(1.0);
        self.player.yaw = (-sx).atan2(-sz);
        self.player.pitch = sy.atan2(horiz).clamp(-0.45, 0.55);
        self.camera.yaw = self.player.yaw;
        self.camera.pitch = self.player.pitch;
        self.camera.recompute_forward();
    }

    pub fn set_weather(&mut self, weather: WeatherType, immediate: bool) {
        self.sky.set_weather(weather, immediate);
        if weather == WeatherType::Clear && immediate {
            self.weather_system.clear();
        }
        let label = match weather {
            WeatherType::Rain => "Дождь",
            WeatherType::Snow => "Снег",
            WeatherType::Clear => "Ясно",
        };
        self.show_toast(format!("Погода: {label}"));
    }

    pub fn cycle_weather(&mut self) {
        let next = match self.sky.weather {
            WeatherType::Clear => WeatherType::Rain,
            WeatherType::Rain => WeatherType::Snow,
            WeatherType::Snow => WeatherType::Clear,
        };
        self.set_weather(next, false);
    }

    pub fn toggle_camera_view(&mut self) {
        self.camera_view = match self.camera_view {
            CameraView::First => CameraView::Third,
            CameraView::Third => CameraView::First,
        };
        self.show_toast(if self.camera_view == CameraView::Third {
            "Вид от 3-го лица"
        } else {
            "Вид от 1-го лица"
        });
    }

    /// Adjusts render distance from `MIN_RENDER_DISTANCE` up to Canary's 512-chunk horizon!
    pub fn set_render_distance(&mut self, chunks: i32) {
        self.render_distance = chunks.clamp(MIN_RENDER_DISTANCE, CANARY_MAX_RENDER_DISTANCE);
        self.chunks_fully_streamed = false;
        self.last_stream_chunk_x = i32::MAX;
        self.hud_dirty = true;
    }

    pub fn set_graphics_quality(&mut self, quality: GraphicsQuality) {
        self.graphics_quality = quality;
        let cfg = get_graphics_preset_config(quality);
        self.render_distance = cfg.render_distance as i32;
        self.last_stream_chunk_x = i32::MAX;
        self.chunks_fully_streamed = false;
        if cfg.disable_shaders {
            self.set_shader_mode(ShaderMode::Off, false);
        }
        let scale = self
            .perf_controller
            .budgets()
            .particle_scale
            .min(f64::from(cfg.particle_density_cap)) as f32;
        self.particle_system.set_density_scale(scale);
        self.weather_system.set_density_scale(scale);
        self.atmosphere_particles
            .set_density_scale(if cfg.disable_atmosphere_particles { 0.0 } else { scale });
        let label = match quality {
            GraphicsQuality::UltraLite => "Ультра лайт",
            GraphicsQuality::Low => "Низкое",
            GraphicsQuality::Medium => "Среднее",
            GraphicsQuality::High => "Высокое",
            GraphicsQuality::Ultra => "Ультра",
        };
        self.show_toast(format!("Качество графики: {label}"));
    }

    pub fn set_player_settings(&mut self, next: PlayerSettings) {
        self.player_settings = sanitize_player_settings(Some(PartialPlayerSettings {
            fov: Some(next.fov),
            mouse_sensitivity: Some(next.mouse_sensitivity),
            invert_y: Some(next.invert_y),
            auto_jump: Some(next.auto_jump),
        }));
        if !self.spyglass_zooming && !self.quick_zooming {
            self.camera.fov =
                compute_effective_base_fov(self.player_settings.fov, self.camera.aspect);
        }
        self.hud_dirty = true;
    }

    pub fn toggle_mute(&mut self) {
        self.muted = !self.muted;
        self.audio_settings.muted = self.muted;
        if self.muted {
            self.audio_events.push(EngineAudioEvent::SilenceAmbient);
        }
        self.hud_dirty = true;
    }

    pub fn set_audio_volume(&mut self, channel: AudioChannel, value: f64) {
        let clamped = value.clamp(0.0, 1.0);
        match channel {
            AudioChannel::Master => self.audio_settings.master = clamped,
            AudioChannel::Music => self.audio_settings.music = clamped,
            AudioChannel::Ambient => self.audio_settings.ambient = clamped,
            AudioChannel::Sfx => self.audio_settings.sfx = clamped,
        }
        self.hud_dirty = true;
    }

    pub fn set_sound2_enabled(&mut self, enabled: bool) {
        self.sound2_enabled = enabled;
        self.hud_dirty = true;
    }

    pub fn select_hotbar_slot(&mut self, index: usize) {
        if index < HOTBAR_SIZE && index != self.selected_slot {
            self.selected_slot = index;
            trigger_equip_dip(&mut self.camera_feel);
            self.viewmodel.held_item = self.held_item();
            self.hud_dirty = true;
        }
    }

    pub fn set_inventory(&mut self, next: Vec<Option<InventorySlot>>) {
        self.inventory = next;
        self.viewmodel.held_item = self.held_item();
        self.hud_dirty = true;
    }

    pub fn set_armor(&mut self, next: ArmorLoadout) {
        self.armor = next;
        self.avatar.update_armor(&self.armor);
        self.hud_dirty = true;
    }

    pub fn set_offhand_slot(&mut self, slot: Option<InventorySlot>) {
        self.offhand_slot = slot;
        self.avatar
            .update_offhand(self.offhand_slot.as_ref().map(|s| s.id));
        self.viewmodel.offhand_item = self.offhand_slot.as_ref().map(|s| s.id);
        self.hud_dirty = true;
    }

    pub fn swap_offhand(&mut self) {
        let current = self.inventory[self.selected_slot].take();
        self.inventory[self.selected_slot] = self.offhand_slot.take();
        self.offhand_slot = current;
        self.avatar
            .update_offhand(self.offhand_slot.as_ref().map(|s| s.id));
        self.viewmodel.held_item = self.held_item();
        self.viewmodel.offhand_item = self.offhand_slot.as_ref().map(|s| s.id);
        trigger_equip_dip(&mut self.camera_feel);
        self.push_audio(EngineAudioEvent::Pickup);
        self.hud_dirty = true;
    }

    pub fn give_creative_item(&mut self, id: BlockId) {
        add_item_to_inventory(&mut self.inventory, id, 64);
        self.push_audio(EngineAudioEvent::Pickup);
        self.hud_dirty = true;
    }

    // --- Dimensions, Waypoints, Chat, Raids, Status Effects & XP ---

    pub fn travel_to_dimension(&mut self, target: DimensionId) {
        if target != self.dimension {
            self.switch_dimension(target);
        }
    }

    pub(crate) fn switch_dimension(&mut self, target: DimensionId) {
        self.clear_world_entities();
        self.rendered_chunks.clear();
        self.portal_timer = 0.0;
        self.portal_overlay = 0.0;
        self.portal_cooldown = 3.5;
        self.dimension = target;

        match target {
            DimensionId::Nether => {
                self.end_boss.sync_dragon(&self.end_dragon, false);
                let landing = if self.nether_arrival_built {
                    [4.0, 27.1, 6.2]
                } else {
                    self.nether_arrival_built = true;
                    let mut bridge = EngineWorldBridge(&mut self.nether);
                    build_arrival_portal(&mut bridge, 4.0, 26.0, 4.0)
                };
                self.player.x = landing[0];
                self.player.y = landing[1];
                self.player.z = landing[2];
                self.player.yaw = -PI * 0.46;
                self.player.pitch = -0.06;
                self.player.vx = 0.0;
                self.player.vy = 0.0;
                self.player.vz = 0.0;
                self.player.gliding = false;
                self.unlock_advancement(AdvancementId::EnterNether);
                self.show_toast("Вы вошли в Незер · Ищите Крепость Незера на востоке!");
            }
            DimensionId::End => {
                self.player.x = 0.5;
                self.player.y = f64::from(END_ISLAND_BASE_Y) + 1.15;
                self.player.z = f64::from(END_ARRIVAL_Z) + 0.5;
                self.player.yaw = 0.0;
                self.player.pitch = 0.12;
                self.player.vx = 0.0;
                self.player.vy = 0.0;
                self.player.vz = 0.0;
                self.player.gliding = false;
                self.end_boss.sync_dragon(&self.end_dragon, true);
                if self.end_dragon.phase != EnderDragonPhase::Dead {
                    self.active_boss = Some(ActiveBossHud {
                        name: "Дракон Края".to_string(),
                        hp: self.end_dragon.hp.ceil() as u32,
                        max_hp: self.end_dragon.max_hp as u32,
                    });
                }
                self.unlock_advancement(AdvancementId::EnterEnd);
                self.push_audio(EngineAudioEvent::DragonRoar);
                self.show_toast("Вы вошли в Край · Уничтожьте Кристаллы Края и победите Дракона!");
            }
            DimensionId::Overworld => {
                self.end_boss.sync_dragon(&self.end_dragon, false);
                let spawn = self
                    .custom_spawn
                    .unwrap_or_else(|| self.overworld.find_safe_spawn());
                self.player.x = spawn[0];
                self.player.y = spawn[1];
                self.player.z = spawn[2];
                self.player.vx = 0.0;
                self.player.vy = 0.0;
                self.player.vz = 0.0;
                self.player.gliding = false;
                self.show_toast("Возвращение в Обычный мир!");
            }
        }

        self.geo_markers.set_visible(target == DimensionId::Overworld);
        self.ultra_models
            .set_dimension_active(target == DimensionId::Overworld);
        self.last_stream_chunk_x = i32::MAX;
        self.chunks_fully_streamed = false;
        self.push_audio(EngineAudioEvent::Advancement);
        self.particle_system.emit_burst(
            self.player.x as f32,
            (self.player.y + 1.1) as f32,
            self.player.z as f32,
            "#c084fc",
            24,
            false,
        );
        self.hud_dirty = true;
    }

    pub fn set_chat_open(&mut self, open: bool) {
        self.chat_open = open;
        if open {
            self.clear_all_inputs();
        }
        self.hud_dirty = true;
    }

    pub fn push_system_chat(&mut self, text: impl Into<String>) {
        let id = format!("sys-{}", self.chat_messages.len() + 1);
        self.chat_messages.push(ChatMessage {
            id,
            sender: "Система".to_string(),
            text: text.into(),
            kind: ChatKind::System,
            ts: self.world_stats.play_time_seconds as u64,
        });
        if self.chat_messages.len() > 40 {
            let drain = self.chat_messages.len() - 40;
            self.chat_messages.drain(0..drain);
        }
        self.hud_dirty = true;
    }

    pub fn add_waypoint(&mut self, name: &str, color: &str) -> WorldWaypoint {
        let wp = WorldWaypoint {
            id: format!("wp-{}", self.waypoints.len() + 1),
            name: name.trim().to_string(),
            x: self.player.x.round() as i32,
            y: self.player.y.round() as i32,
            z: self.player.z.round() as i32,
            dimension: to_nav_dimension(self.dimension),
            color: color.to_string(),
            created_at_ms: (self.world_stats.play_time_seconds * 1000.0) as u64,
        };
        self.waypoints.push(wp.clone());
        self.show_toast(format!(
            "Метка «{}» (X:{} Y:{} Z:{})",
            wp.name, wp.x, wp.y, wp.z
        ));
        wp
    }

    pub fn remove_waypoint(&mut self, id: &str) {
        self.waypoints.retain(|w| w.id != id);
        self.hud_dirty = true;
    }

    pub fn teleport_to(&mut self, x: f64, y: f64, z: f64) {
        self.player.x = x;
        self.player.y = y;
        self.player.z = z;
        self.player.vx = 0.0;
        self.player.vy = 0.0;
        self.player.vz = 0.0;
        self.air_peak_y = y;
        self.last_stream_chunk_x = i32::MAX;
        self.chunks_fully_streamed = false;
        self.hud_dirty = true;
    }

    pub fn start_pillager_raid(&mut self) {
        if self.raid.active {
            return;
        }
        self.raid = super::types::RaidHudState {
            active: true,
            wave: 1,
            max_waves: 3,
            remaining_mobs: 4,
        };
        self.spawn_raid_wave(1);
        self.push_audio(EngineAudioEvent::RaidHorn);
        self.push_system_chat("⚔ Начался рейд разбойников! Волна 1 / 3!");
        self.show_toast("⚔ Рейд разбойников! Волна 1 / 3");
    }

    pub(crate) fn spawn_raid_wave(&mut self, wave: u8) {
        let kinds: &[&str] = match wave {
            1 => &["pillager", "pillager", "pillager", "pillager"],
            2 => &["pillager", "pillager", "evoker", "pillager"],
            _ => &["pillager", "evoker", "ravager", "pillager", "evoker"],
        };
        self.raid.remaining_mobs = kinds.len() as u32;
        for (idx, kind) in kinds.iter().enumerate() {
            let ang = (idx as f64 / kinds.len() as f64) * TAU;
            let sx = self.player.x + ang.cos() * 14.0;
            let sz = self.player.z + ang.sin() * 14.0;
            let sy = f64::from(
                self.active_world()
                    .find_highest_solid_y(sx.floor() as i32, sz.floor() as i32)
                    + 1,
            )
            .max(20.0);
            self.mobs.spawn_mob(kind, sx, sy, sz);
        }
    }
}
