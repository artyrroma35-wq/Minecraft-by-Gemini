impl<W: EngineWorld> MinecraftEngine<W> {

    pub fn send_chat_or_command(&mut self, raw: &str) -> bool {
        let seed = self.overworld.seed().to_string();
        let actions = self.chat_command_system.execute(raw, &seed);
        if actions.is_empty() {
            return false;
        }
        for action in actions {
            match action {
                ChatCommandAction::BroadcastChat(text) => {
                    let id = format!("chat-{}", self.chat_messages.len() + 1);
                    self.chat_messages.push(ChatMessage {
                        id,
                        sender: self.multiplayer.player_name.clone(),
                        text,
                        kind: ChatKind::Player,
                        ts: self.world_stats.play_time_seconds as u64,
                    });
                }
                ChatCommandAction::SystemNotice(msg) => self.push_system_chat(msg),
                ChatCommandAction::ClearChat => self.chat_messages.clear(),
                ChatCommandAction::HealPlayer => {
                    self.hp = self.max_hp;
                    self.hunger = self.max_hunger;
                    self.oxygen = self.max_oxygen;
                    self.push_audio(EngineAudioEvent::Pickup);
                }
                ChatCommandAction::TeleportSpawn => {
                    if self.dimension != DimensionId::Overworld {
                        self.travel_to_dimension(DimensionId::Overworld);
                    }
                    let spawn = self
                        .custom_spawn
                        .unwrap_or_else(|| self.overworld.find_safe_spawn());
                    self.teleport_to(spawn[0], spawn[1], spawn[2]);
                }
                ChatCommandAction::Teleport { x, y, z } => {
                    self.teleport_to(f64::from(x) + 0.5, f64::from(y), f64::from(z) + 0.5);
                }
                ChatCommandAction::GiveItem { item_id, count } => {
                    add_item_to_inventory(&mut self.inventory, item_id, u32::from(count));
                    self.push_audio(EngineAudioEvent::Pickup);
                }
                ChatCommandAction::SetTime(preset) => self.set_time_of_day(preset),
                ChatCommandAction::SetWeather(w) => self.set_weather(w, true),
                ChatCommandAction::SetGameMode(m) => self.set_game_mode(m),
                ChatCommandAction::SetDifficulty(d) => self.set_difficulty(d, false),
                ChatCommandAction::SetGameRule { rule, value } => {
                    self.set_game_rule(rule, value, true);
                }
                ChatCommandAction::ApplyEffect {
                    effect,
                    duration_sec,
                } => self.apply_status_effect(effect, Some(f64::from(duration_sec))),
                ChatCommandAction::SetShaderMode(mode) => self.set_shader_mode(mode, true),
                ChatCommandAction::SetColorGrade(grade) => self.set_color_grade(grade, true),
                ChatCommandAction::GrantKit(kit) => {
                    let _ = self.grant_starter_kit(kit);
                }
                ChatCommandAction::GrantXp(levels) => self.grant_xp_levels(levels),
                ChatCommandAction::SummonMob(kind) => {
                    let sx = self.player.x + self.camera.forward[0] * 6.0;
                    let sz = self.player.z + self.camera.forward[2] * 6.0;
                    let sy = self.player.y.max(f64::from(
                        self.active_world()
                            .find_highest_solid_y(sx.floor() as i32, sz.floor() as i32)
                            + 1,
                    ));
                    self.mobs.spawn_mob(kind, sx, sy, sz);
                }
                ChatCommandAction::StartRaid => self.start_pillager_raid(),
                ChatCommandAction::TravelDimension(dim) => {
                    self.travel_to_dimension(from_nav_dimension(dim));
                }
                ChatCommandAction::AddWaypoint(name) => {
                    let _ = self.add_waypoint(&name, "#38bdf8");
                }
                ChatCommandAction::UndoLastBuild => {
                    let _ = self.undo_last_build();
                }
            }
        }
        self.hud_dirty = true;
        true
    }

    pub fn apply_status_effect(
        &mut self,
        effect: Option<StatusEffectId>,
        duration_sec: Option<f64>,
    ) {
        let Some(eff) = effect else {
            self.status_effects.clear();
            self.show_toast("Эффекты статуса сняты");
            return;
        };
        let meta = get_status_effect_meta(eff);
        let sec = duration_sec.unwrap_or(f64::from(meta.default_duration_sec));
        upsert_status_effect(&mut self.status_effects, eff, sec);
        self.push_audio(EngineAudioEvent::Pickup);
        self.show_toast(format!("Эффект: {} ({}с)", meta.label_ru, sec.round() as u32));
    }

    pub fn grant_xp_levels(&mut self, levels: u32) {
        let safe = levels.clamp(1, 100);
        self.xp_level = self.xp_level.saturating_add(safe);
        self.push_audio(EngineAudioEvent::Pickup);
        self.show_toast(format!("+{safe} ур. опыта (всего {})", self.xp_level));
    }

    pub(crate) fn add_xp(&mut self, amount: f64) {
        self.xp_progress += amount;
        while self.xp_progress >= 1.0 {
            self.xp_progress -= 1.0;
            self.xp_level = self.xp_level.saturating_add(1);
        }
    }

    pub(crate) fn unlock_advancement(&mut self, id: AdvancementId) {
        if let Some(def) = try_unlock_advancement(&mut self.unlocked_advancements, id) {
            self.advancement_banner = Some(def);
            self.advancement_banner_timer = 3.8;
            self.add_xp(f64::from(def.xp_reward));
            self.push_audio(EngineAudioEvent::Advancement);
            self.hud_dirty = true;
        }
    }

    pub(crate) fn check_neo_journal_completions(&mut self) {
        let summary = evaluate_neo_journal(&NeoJournalInput {
            blocks_mined: self.blocks_mined,
            blocks_placed: self.blocks_placed,
            mobs_defeated: self.mobs_defeated,
            distance_meters: self.world_stats.distance_walked,
            biomes_visited_count: self.biomes_visited.len() as u32,
            structures_built: self.structures_built,
            best_combo_streak: self.neo_combat.best_streak,
            advancements_unlocked: self.unlocked_advancements.len() as u32,
        });
        for ch in summary.challenges {
            if ch.completed && self.completed_neo_challenges.insert(ch.id.to_string()) {
                self.xp_level = self.xp_level.saturating_add(ch.reward_xp_levels);
                self.push_audio(EngineAudioEvent::Advancement);
                self.show_toast(format!(
                    "Испытание Neo: {} (+{} ур. опыта)",
                    ch.title_ru, ch.reward_xp_levels
                ));
            }
        }
    }

    // --- World Snapshot Export ---

    #[must_use]
    pub fn export_world_snapshot(&self) -> SavedWorldData {
        let chests = self
            .chest_storages
            .iter()
            .map(|(k, slots)| (k.clone(), slots.iter().flatten().cloned().collect()))
            .collect();
        let beacons = self
            .beacon_system
            .export_all()
            .into_iter()
            .map(|b| SavedBeaconRef {
                x: b.x,
                y: b.y,
                z: b.z,
                effect: b.effect,
            })
            .collect();
        SavedWorldData {
            seed: self.active_world().seed().to_string(),
            mode: self.mode,
            difficulty: Some(self.difficulty),
            world_preset: Some(self.world_preset),
            color_grade: Some(self.color_grade),
            structures_built: self.structures_built,
            biomes_visited: self
                .biomes_visited
                .iter()
                .map(|b| format!("{b:?}"))
                .collect(),
            best_combo_streak: self.neo_combat.best_streak,
            game_rules: Some(self.game_rules),
            stats: Some(self.world_stats),
            player: SavedPlayerPose {
                x: self.player.x,
                y: self.player.y,
                z: self.player.z,
                yaw: self.player.yaw,
                pitch: self.player.pitch,
            },
            spawn_point: self.custom_spawn,
            weather: Some(self.sky.weather),
            opened_chests: self.opened_chests.iter().cloned().collect(),
            chests,
            advancements: self.unlocked_advancements.iter().copied().collect(),
            hp: self.hp,
            hunger: self.hunger,
            xp_level: self.xp_level,
            xp_progress: self.xp_progress,
            time_of_day: self.sky.time_of_day,
            day_count: self.sky.day_count,
            inventory: self
                .inventory
                .iter()
                .map(|opt| opt.clone().unwrap_or_else(|| InventorySlot::new(BlockId::AIR, 0)))
                .collect(),
            offhand_slot: self.offhand_slot.clone(),
            beacons,
            armor: Some(self.armor),
            selected_slot: self.selected_slot,
            blocks_mined: self.blocks_mined,
            blocks_placed: self.blocks_placed,
            mobs_defeated: self.mobs_defeated,
            modifications: self.active_world().export_modifications(),
        }
    }

    pub fn save_world(&mut self) -> bool {
        let snapshot = self.export_world_snapshot();
        let ok = self.save_store.write_saved_world(snapshot);
        self.show_toast(if ok {
            "Мир сохранён!"
        } else {
            "Не удалось сохранить мир"
        });
        ok
    }
}

impl MinecraftEngine<SparseVoxelWorld> {
    pub fn import_world_snapshot(&mut self, data: &SavedWorldData, toast_label: Option<&str>) -> bool {
        if !data.is_valid() {
            return false;
        }
        let preset = data.world_preset.unwrap_or(WorldPresetId::Default);
        self.reset_world_with_seed(&data.seed, data.mode, preset);
        self.active_world_mut().import_modifications(&data.modifications);
        self.player.x = data.player.x;
        self.player.y = data.player.y;
        self.player.z = data.player.z;
        self.player.yaw = data.player.yaw;
        self.player.pitch = data.player.pitch;
        self.custom_spawn = data.spawn_point;
        self.opened_chests = data.opened_chests.iter().cloned().collect();
        self.unlocked_advancements = data.advancements.iter().copied().collect();
        if let Some(w) = data.weather {
            self.sky.set_weather(w, true);
        }
        if let Some(diff) = data.difficulty {
            self.set_difficulty(diff, false);
        }
        self.hp = data.hp.min(self.max_hp);
        self.hunger = data.hunger.min(self.max_hunger);
        self.xp_level = data.xp_level;
        self.xp_progress = data.xp_progress;
        self.sky.time_of_day = data.time_of_day;
        self.sky.day_count = data.day_count;
        if data.inventory.len() == self.inventory.len() {
            self.inventory = data
                .inventory
                .iter()
                .map(|slot| {
                    if slot.id == BlockId::AIR || slot.count == 0 {
                        None
                    } else {
                        Some(slot.clone())
                    }
                })
                .collect();
        }
        self.offhand_slot = data.offhand_slot.clone();
        let raw_armor = data.armor.unwrap_or_default();
        self.armor = ArmorLoadout {
            helmet: raw_armor
                .helmet
                .filter(|&id| get_armor_spec(id).is_some_and(|s| s.slot == ArmorSlot::Helmet)),
            chestplate: raw_armor.chestplate.filter(|&id| {
                id == BlockId::ELYTRA
                    || get_armor_spec(id).is_some_and(|s| s.slot == ArmorSlot::Chestplate)
            }),
            leggings: raw_armor
                .leggings
                .filter(|&id| get_armor_spec(id).is_some_and(|s| s.slot == ArmorSlot::Leggings)),
            boots: raw_armor
                .boots
                .filter(|&id| get_armor_spec(id).is_some_and(|s| s.slot == ArmorSlot::Boots)),
        };
        self.avatar.update_armor(&self.armor);
        self.selected_slot = data.selected_slot.min(HOTBAR_SIZE - 1);
        self.blocks_mined = data.blocks_mined;
        self.blocks_placed = data.blocks_placed;
        self.mobs_defeated = data.mobs_defeated;
        self.structures_built = data.structures_built;
        if let Some(grade) = data.color_grade {
            self.color_grade = grade;
        }
        self.neo_combat = NeoCombatState {
            best_streak: data.best_combo_streak,
            ..NeoCombatState::default()
        };
        if let Some(rules) = data.game_rules {
            self.game_rules = rules;
        }
        if let Some(stats) = data.stats {
            self.world_stats = stats;
        }
        for b in &data.beacons {
            self.sync_beacon_at(b.x, b.y, b.z, Some(b.effect));
        }
        self.start_game(Some(self.mode), None);
        if let Some(label) = toast_label {
            self.show_toast(format!("Загружен мир из Google Диска: «{label}»!"));
        } else {
            self.show_toast("Сохранённый мир загружен!");
        }
        true
    }

    pub fn load_saved_world(&mut self) -> bool {
        let Some(data) = self.save_store.read_saved_world().cloned() else {
            return false;
        };
        self.import_world_snapshot(&data, None)
    }
}

/// Ensures `ItemMeta` is available for external callers constructing custom items.
#[must_use]
pub fn with_custom_name(mut slot: InventorySlot, name: String) -> InventorySlot {
    let mut meta = slot.meta.unwrap_or_else(ItemMeta::default);
    meta.custom_name = Some(name);
    slot.meta = Some(meta);
    slot
}
