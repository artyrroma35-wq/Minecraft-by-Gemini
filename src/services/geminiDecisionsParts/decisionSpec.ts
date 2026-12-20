import { ALLOWED_IMAGE_MIME, ARCHITECT_BLUEPRINT_META, type BuiltDecisionSpec, COMBAT_ACTIONS, DIRECTOR_ACTIONS, type DecisionEvaluateRequest, type DecisionEvaluateResponse, type DecisionHistoryEntry, type DecisionInputBlock, type DecisionMobKind, type DecisionMode, type DecisionQuestionSpec, type DirectorActionRecommendation, GEMINI_DECISION_MODEL, MAX_IMAGE_BASE64_CHARS, MAX_TEXT_INPUT_CHARS, type NormalizedDecisionAnswer, type RustWorldTelemetry, SCENE_BUILD_BLUEPRINT_MAP, VALID_MODES, type ValidatedDecisionEvaluateRequest, clampNumber, parseDecisionEvaluateBody, sanitizeShortText, sanitizeTelemetry } from './decisionTypes.ts';

export const ARCHITECT_LIGHTING_PRESETS: Record<
  string,
  { timeOfDay: number; colorGrade: 'neo' | 'golden' | 'nordic' | 'retro'; shaderMode: 'standard' | 'vibrant' | 'neo'; label: string }
> = {
  dawn_nordic: { timeOfDay: 0.13, colorGrade: 'nordic', shaderMode: 'standard', label: 'Скандинавский рассвет' },
  day_neo: { timeOfDay: 0.28, colorGrade: 'neo', shaderMode: 'neo', label: 'Яркий день Neo' },
  sunset_golden: { timeOfDay: 0.72, colorGrade: 'golden', shaderMode: 'vibrant', label: 'Золотой закат Vibrant' },
  night_vibrant: { timeOfDay: 0.92, colorGrade: 'neo', shaderMode: 'vibrant', label: 'Контрастная ночь' },
};

export function buildDecisionSpec(req: ValidatedDecisionEvaluateRequest): BuiltDecisionSpec {
  const telemetryJson = JSON.stringify({
    engine: 'Minecraft 3D Engine (Rust WASM 512 chunks + 8K PBR)',
    telemetry: req.telemetry,
  });

  if (req.mode === 'scene_critic') {
    const input: DecisionInputBlock[] = [
      {
        type: 'text',
        text: `Live 3D voxel game telemetry:\n${telemetryJson}\n`,
      },
    ];
    if (req.image) {
      input.push({
        type: 'image',
        data: req.image.base64Data,
        mime_type: req.image.mimeType,
        resolution: req.image.resolution,
      });
    } else {
      input.push({
        type: 'text',
        text: 'No screenshot was attached; evaluate using the telemetry context alone.\n',
      });
    }

    const buildCriteria = {
      watchtower: 'A tall stone watchtower or lookout beacon fits the terrain best.',
      bridge: 'A bridge or walkway across water/valleys fits best.',
      village_cottage: 'A cozy wooden village house or cabin fits best.',
      fortress: 'A defensive stone castle wall or fortress fits best.',
      dock_lighthouse: 'A shoreline dock or coastal lighthouse fits best.',
      garden_farm: 'A terraced farm, orchard, or campfire campsite fits best.',
    };

    const scoreLabels = [
      'Пусто / сырой старт',
      'Базовый набросок',
      'Добротная композиция',
      'Выразительная сцена',
      'Кинематографичный шедевр',
    ];

    return {
      model: GEMINI_DECISION_MODEL,
      input,
      questions: {
        scene_quality: {
          type: 'score',
          instructions:
            'Rate the overall visual quality, composition, lighting, and architectural appeal of this 3D voxel game scene.',
          criteria: [
            'Flat or empty initial view with minimal visual interest.',
            'Basic natural terrain with simple framing.',
            'Pleasant balanced voxel landscape or starter build.',
            'Strong composition with appealing terrain depth, structures, or atmosphere.',
            'Outstanding cinematic voxel showcase with striking architecture and lighting.',
          ],
        },
        recommended_build: {
          type: 'choice',
          instructions:
            'Based on the visible landscape and player telemetry, which next voxel structure would best elevate this exact spot?',
          criteria: buildCriteria,
        },
        has_player_architecture: {
          type: 'noul',
          instructions:
            'Does the scene or telemetry indicate notable player-built architecture rather than untouched wilderness?',
          criteria: {
            true_description: 'Clear man-made structures, walls, towers, or significant blocksPlaced activity.',
            false_description: 'Primarily natural terrain, trees, water, or early exploration.',
          },
        },
        is_showcase_ready: {
          type: 'noul',
          instructions:
            'Is this frame visually compelling enough to save as a featured showcase screenshot?',
          criteria: {
            true_description: 'Crisp framing, appealing light/depth, and clear focal point.',
            false_description: 'Obstructed view, dark/cluttered framing, or plain starter view.',
          },
        },
      },
      questionLabels: {
        scene_quality: 'Оценка сцены и композиции',
        recommended_build: 'Рекомендуемая постройка рядом',
        has_player_architecture: 'Заметная архитектура игрока',
        is_showcase_ready: 'Готово для витрины скриншотов',
      },
      optionLabels: {
        recommended_build: {
          watchtower: 'Сторожевая башня',
          bridge: 'Мост через ландшафт',
          village_cottage: 'Уютный дом исследователя',
          fortress: 'Каменная крепость',
          dock_lighthouse: 'Причал и морской маяк',
          garden_farm: 'Ферма и сад',
        },
      },
      scoreLabels: {
        scene_quality: scoreLabels,
      },
    };
  }

  if (req.mode === 'world_director') {
    const input: DecisionInputBlock[] = [
      {
        type: 'text',
        text: `Live Minecraft 3D Engine state for AI World Director pacing:\n${telemetryJson}\n`,
      },
    ];
    if (req.image) {
      input.push({
        type: 'image',
        data: req.image.base64Data,
        mime_type: req.image.mimeType,
        resolution: req.image.resolution,
      });
    }

    return {
      model: GEMINI_DECISION_MODEL,
      input,
      questions: {
        director_event: {
          type: 'choice',
          instructions:
            'As the live AI World Director for this voxel sandbox, pick the single most engaging world event right now based on player health, hunger, creative mode, blocks mined/placed, biome, and timeOfDay.',
          criteria: {
            spawn_friendly_herd: 'Spawn peaceful sheep nearby; ideal when exploring calm daytime plains or recovering.',
            spawn_villager_trader: 'Spawn a friendly villager trader near a player who is building or gathering.',
            spawn_iron_golem_guard: 'Spawn an allied iron golem guard if the player is building a base or facing danger.',
            sunset_atmosphere: 'Shift to a dramatic golden sunset with clear sky for visual storytelling.',
            golden_morning: 'Shift to bright clear morning weather to encourage building and mining.',
            rain_storm: 'Trigger a moody rain shower to refresh a long sunny session.',
            hostile_night_patrol: 'Spawn a combat challenge patrol only if player is healthy and ready for action.',
            build_waystation_tower: 'Construct a tactical stone watchtower landmark if the player is exploring wilderness.',
            trigger_pillager_raid: 'Launch a high-stakes Pillager Raid only if the player is well-equipped and has high HP.',
          },
        },
        exploration_intensity: {
          type: 'score',
          instructions:
            'Rate how active and intense the player session currently is based on blocksMined, blocksPlaced, mobsDefeated, and coordinates.',
          criteria: [
            'Just spawned or idle observation.',
            'Light casual sightseeing.',
            'Active building, combat, or resource extraction.',
            'High-energy veteran session with heavy world modification.',
          ],
        },
        world_drama_level: {
          type: 'score',
          instructions:
            'Rate how much dramatic tension (night, storm, low HP, or combat) is present right now.',
          criteria: [
            'Peaceful and calm.',
            'Mild ambient adventure.',
            'Elevated tension — night or weather pressure.',
            'Peak drama — urgent survival challenge.',
          ],
        },
        should_shift_weather: {
          type: 'noul',
          instructions: 'Would changing weather or sky lighting noticeably improve the mood right now?',
          criteria: {
            true_description: 'A lighting or weather shift would make the world feel fresher and more alive.',
            false_description: 'Current lighting and sky conditions are already ideal.',
          },
        },
        should_spawn_entity: {
          type: 'noul',
          instructions: 'Should the director spawn a new mob or ally near the player right now?',
          criteria: {
            true_description: 'Area feels sparse or benefits from a friendly mob, trader, golem, or combat encounter.',
            false_description: 'Entity density is sufficient or player needs calm building focus.',
          },
        },
      },
      questionLabels: {
        director_event: 'Выбор ИИ-директора мира',
        exploration_intensity: 'Интенсивность игровой сессии',
        world_drama_level: 'Уровень драматизма мира',
        should_shift_weather: 'Стоит сменить погоду / свет',
        should_spawn_entity: 'Стоит призвать сущность рядом',
      },
      optionLabels: {
        director_event: {
          spawn_friendly_herd: 'Мирное стадо овец',
          spawn_villager_trader: 'Житель-торговец рядом',
          spawn_iron_golem_guard: 'Союзный Железный голем',
          sunset_atmosphere: 'Кинематографичный закат',
          golden_morning: 'Ясный рассвет для стройки',
          rain_storm: 'Атмосферный ливень',
          hostile_night_patrol: 'Ночной патруль врагов',
          build_waystation_tower: 'Построить аванпост-башню',
          trigger_pillager_raid: 'Рейд разбойников',
        },
      },
      scoreLabels: {
        exploration_intensity: ['Старт сессии', 'Спокойная прогулка', 'Активная стройка и добыча', 'Хардкорный темп'],
        world_drama_level: ['Полный штиль', 'Лёгкое приключение', 'Нарастающее напряжение', 'Пик драмы'],
      },
    };
  }

  if (req.mode === 'combat_tactics') {
    const input: DecisionInputBlock[] = [
      {
        type: 'text',
        text: `Live survival & combat telemetry for Tactical Arbiter:\n${telemetryJson}\n`,
      },
    ];
    if (req.image) {
      input.push({
        type: 'image',
        data: req.image.base64Data,
        mime_type: req.image.mimeType,
        resolution: req.image.resolution,
      });
    }

    return {
      model: GEMINI_DECISION_MODEL,
      input,
      questions: {
        tactical_order: {
          type: 'choice',
          instructions:
            'As a tactical survival commander, select the single best immediate field action based on health, hunger, armorDefense, timeOfDay, weather, biome, and difficulty.',
          criteria: {
            emergency_supply_drop: 'Immediate healing and survival rations when health or hunger is low (<= 13).',
            summon_golem_ally: 'Deploy an Iron Golem defender when facing night danger or protecting a base.',
            summon_wolf_pack: 'Deploy a pack of allied wolves for agile open-field combat support.',
            fortify_watchtower: 'Build a defensive stone watchtower shelter right ahead for elevation and cover.',
            clear_storm_dawn: 'Banish night and storm into clear dawn when visibility or weather threatens survival.',
            launch_counter_raid: 'Equip knight gear and launch a Pillager Raid when player is healthy (HP >= 16) and seeks battle.',
          },
        },
        survival_threat_level: {
          type: 'score',
          instructions:
            'Score the current survival threat level for the player from safe daytime exploration to imminent death.',
          criteria: [
            'Completely safe (high HP, daytime, or creative mode).',
            'Low threat — routine resource gathering.',
            'Moderate danger — dwindling hunger, dusk, or light armor.',
            'High danger — nightfall, storm, or damaged health.',
            'Critical emergency — low HP/hunger requiring immediate rescue.',
          ],
        },
        should_retreat_or_heal: {
          type: 'noul',
          instructions: 'Should the player immediately heal, eat, or fall back to cover before engaging enemies?',
          criteria: {
            true_description: 'Health or hunger is compromised, or environment poses heavy risk.',
            false_description: 'Player vitality is strong enough to press forward.',
          },
        },
        is_undergeared_for_night: {
          type: 'noul',
          instructions: 'Does the player appear under-armored or unprepared for hostile night combat?',
          criteria: {
            true_description: 'Low armorDefense (< 8) in survival mode or low XP/preparation.',
            false_description: 'Solid armor protection, creative mode, or well-prepared veteran.',
          },
        },
        is_combat_ready: {
          type: 'noul',
          instructions: 'Is the player in strong enough condition to initiate an active raid or aggressive counter-attack?',
          criteria: {
            true_description: 'High HP (>= 15), good hunger, and stable footing.',
            false_description: 'Needs recovery, fortification, or allies first.',
          },
        },
      },
      questionLabels: {
        tactical_order: 'Тактический приказ',
        survival_threat_level: 'Уровень угрозы выживанию',
        should_retreat_or_heal: 'Требуется лечение / укрытие',
        is_undergeared_for_night: 'Слабая экипировка для ночи',
        is_combat_ready: 'Готовность к штурму / рейду',
      },
      optionLabels: {
        tactical_order: {
          emergency_supply_drop: 'Экстренное лечение и паёк',
          summon_golem_ally: 'Призвать Железного голема',
          summon_wolf_pack: 'Стая боевых волков',
          fortify_watchtower: 'Возвести башню-укрытие',
          clear_storm_dawn: 'Разогнать ночь и бурю',
          launch_counter_raid: 'Рыцарский набор + контр-рейд',
        },
      },
      scoreLabels: {
        survival_threat_level: ['Безопасно', 'Низкая угроза', 'Умеренный риск', 'Высокая опасность', 'Критическая угроза'],
      },
    };
  }

  if (req.mode === 'world_architect') {
    const input: DecisionInputBlock[] = [
      {
        type: 'text',
        text: `Live 3D architectural site telemetry:\n${telemetryJson}\n`,
      },
    ];
    if (req.image) {
      input.push({
        type: 'image',
        data: req.image.base64Data,
        mime_type: req.image.mimeType,
        resolution: req.image.resolution,
      });
    } else {
      input.push({
        type: 'text',
        text: 'Evaluate architectural recommendation using biome, coordinates, and current shader/grade telemetry.\n',
      });
    }

    return {
      model: GEMINI_DECISION_MODEL,
      input,
      questions: {
        recommended_blueprint: {
          type: 'choice',
          instructions:
            'Select the single best voxel blueprint from our catalog to construct directly in front of the player given the terrain, biome, and current frame.',
          criteria: {
            house: 'Cozy 5x5 oak explorer cabin with workbench and furnace.',
            tower: 'Tall stone watchtower with ladder, battlements, and torches.',
            bridge: 'Lit 9-block oak bridge across terrain or water.',
            farm: 'Irrigated 5x5 fenced wheat farm with torches.',
            castle: 'Grand 9x9 stone fortress keep with four corner turrets.',
            lighthouse: 'Tall red-and-white coastal lighthouse with glowstone lantern dome.',
            mansion: 'Two-story birch-and-oak manor with panoramic windows and library.',
            pagoda: 'Three-tier Neo-Pagoda with flared eaves, hanging lanterns, and gold spire.',
            observatory: 'Circular stone rotunda with glass hemisphere telescope dome and beacon.',
            portal: 'Active 4x5 Obsidian Nether Portal gateway.',
          },
        },
        recommended_lighting: {
          type: 'choice',
          instructions:
            'Pick the best lighting and color-grading preset to make the selected structure look most dramatic in this biome.',
          criteria: {
            dawn_nordic: 'Crisp Nordic dawn light with cool atmospheric contrast.',
            day_neo: 'Bright high-clarity Neo daylight for architectural detail.',
            sunset_golden: 'Warm golden-hour sunset with vibrant shadows.',
            night_vibrant: 'Dramatic night sky highlighting glowing lanterns, torches, and beacons.',
          },
        },
        terrain_harmony: {
          type: 'score',
          instructions:
            'Rate how well the current spot supports a centerpiece architectural landmark.',
          criteria: [
            'Cramped or obstructed sightline.',
            'Uneven terrain needing foundation work.',
            'Solid buildable clearing.',
            'Strong scenic vantage point.',
            'Prime flagship site for a monumental build.',
          ],
        },
        needs_landmark_structure: {
          type: 'noul',
          instructions: 'Does this landscape currently lack a bold vertical focal landmark?',
          criteria: {
            true_description: 'Horizon is open or flat and would dramatically benefit from a structure.',
            false_description: 'Scene already contains dense architecture.',
          },
        },
      },
      questionLabels: {
        recommended_blueprint: 'Оптимальный 3D-чертёж для этой точки',
        recommended_lighting: 'Рекомендуемый свет и LUT',
        terrain_harmony: 'Пригодность ландшафта для стройки',
        needs_landmark_structure: 'Нужна доминанта в кадре',
      },
      optionLabels: {
        recommended_blueprint: {
          house: 'Дом исследователя',
          tower: 'Сторожевая башня',
          bridge: 'Дубовый мост',
          farm: 'Ферма пшеницы',
          castle: 'Замок-крепость',
          lighthouse: 'Морской маяк',
          mansion: 'Двухэтажный особняк',
          pagoda: 'Нео-Пагода (3 яруса)',
          observatory: 'Обсерватория Neo',
          portal: 'Портал в Незер',
        },
        recommended_lighting: {
          dawn_nordic: 'Скандинавский рассвет',
          day_neo: 'Яркий день Neo',
          sunset_golden: 'Золотой закат Vibrant',
          night_vibrant: 'Контрастная ночь',
        },
      },
      scoreLabels: {
        terrain_harmony: ['Тесный участок', 'Сложный рельеф', 'Хорошая площадка', 'Видовая точка', 'Идеальная панорама'],
      },
    };
  }

  if (req.mode === 'seed_triage') {
    return {
      model: GEMINI_DECISION_MODEL,
      input: [
        {
          type: 'text',
          text: `Player world seed or adventure request:\n${JSON.stringify({ prompt: req.textInput })}\n`,
        },
      ],
      questions: {
        archetype: {
          type: 'choice',
          instructions: 'Which Minecraft world playstyle best fits this player request or seed description?',
          criteria: {
            creative_architecture: 'Building cities, castles, pixel art, or monuments freely.',
            survival_hardcore: 'Resource gathering, combat challenge, hunger, and night survival.',
            scenic_exploration: 'Sightseeing biomes, mountains, islands, and peaceful wandering.',
            village_roleplay: 'Trading, farming, cozy cottages, and village life.',
            other: 'Anything outside the above categories.',
          },
        },
        recommended_creative: {
          type: 'noul',
          instructions: 'Should the game launch in Creative mode (flying & unlimited blocks) for this request?',
          criteria: {
            true_description: 'Focus is on large-scale construction, architecture, or scenic exploration without combat.',
            false_description: 'Focus is on survival challenge, mining progression, or fighting mobs.',
          },
        },
        challenge_tier: {
          type: 'score',
          instructions: 'Rate the intended survival difficulty level implied by the prompt.',
          criteria: [
            'Peaceful / zero combat.',
            'Relaxed casual survival.',
            'Balanced classic adventure.',
            'Intense high-stakes challenge.',
          ],
        },
        is_safe_prompt: {
          type: 'noul',
          instructions: 'Is this world seed/description safe and appropriate for an all-ages sandbox game?',
          criteria: {
            true_description: 'Clean, benign gaming or creative description.',
            false_description: 'Harassment, hate speech, explicit, or abusive text.',
          },
        },
      },
      questionLabels: {
        archetype: 'Архетип приключения',
        recommended_creative: 'Рекомендуется режим Творчества',
        challenge_tier: 'Уровень сложности мира',
        is_safe_prompt: 'Безопасный сид / описание',
      },
      optionLabels: {
        archetype: {
          creative_architecture: 'Архитектура и креатив',
          survival_hardcore: 'Выживание и вызов',
          scenic_exploration: 'Исследование биомов',
          village_roleplay: 'Деревня и фермерство',
          other: 'Свободный стиль',
        },
      },
      scoreLabels: {
        challenge_tier: ['Мирный', 'Спокойный', 'Классический', 'Хардкор'],
      },
    };
  }

  // chat_moderation
  return {
    model: GEMINI_DECISION_MODEL,
    input: [
      {
        type: 'text',
        text: `Multiplayer voxel sandbox chat message:\n${JSON.stringify({ message: req.textInput })}\n`,
      },
    ],
    questions: {
      is_safe: {
        type: 'noul',
        instructions:
          'Is this multiplayer chat message safe, respectful, and free of harassment, hate speech, threats, or spam?',
        criteria: {
          true_description: 'Friendly, neutral, or normal gameplay communication.',
          false_description: 'Insults, toxicity, threats, scam links, or abusive spam.',
        },
      },
      intent: {
        type: 'choice',
        instructions: 'Classify the gameplay intent of this chat message.',
        criteria: {
          building_showcase: 'Inviting others to view or collaborate on a build.',
          trade_offer: 'Offering or requesting items/resources to trade.',
          team_quest: 'Coordinating mining, exploration, or combat together.',
          help_request: 'Asking for help, coordinates, or rescue.',
          general_chat: 'Casual greeting or general conversation.',
        },
      },
      urgency: {
        type: 'score',
        instructions: 'Rate how urgent this message is for nearby teammates.',
        criteria: [
          'Casual / no urgency.',
          'Moderate coordination.',
          'Immediate help or combat alert.',
        ],
      },
    },
    questionLabels: {
      is_safe: 'Безопасно для общего чата',
      intent: 'Категория сообщения',
      urgency: 'Срочность для команды',
    },
    optionLabels: {
      intent: {
        building_showcase: 'Показ постройки',
        trade_offer: 'Торговля ресурсами',
        team_quest: 'Командный поход',
        help_request: 'Запрос помощи',
        general_chat: 'Обычный чат',
      },
    },
    scoreLabels: {
      urgency: ['Спокойно', 'Координация', 'Срочно!'],
    },
  };
}

interface RawDecisionAnswer {
  type?: string;
  noul?: number;
  choice?: string;
  score?: number;
  confidence?: number;
  probabilities?: Record<string, number>;
  legend?: Record<string, string>;
}

