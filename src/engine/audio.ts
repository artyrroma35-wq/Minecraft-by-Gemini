import { BlockId, SoundMaterial } from '../game/blocks';
import { getMusicDiscInfo, MusicDiscInfo } from '../game/jukebox';
import {
  AmbientEnvironmentState,
  AudioChannel,
  AudioSettings,
  clampVolume,
  computeAmbientMix,
  computeBusGain,
  DEFAULT_AUDIO_SETTINGS,
  parseAudioSettings,
  serializeAudioSettings,
} from '../game/audioMixer';
import { CooldownLimiter } from '../game/perfOptimizer';
import {
  computeSpatialAudioParams,
  type SpatialListener,
  type SpatialSource,
} from '../game/spatialAudio';
import { ULTRA_FLAC_SOUNDS, type UltraFlacTrackSpec } from '../game/ultraAssets';
import {
  ACOUSTIC_ZONE_LABELS_RU,
  generateTrueStereoIR,
  resolveAudioEngineCapabilities,
  traceSoundOcclusion,
  type AcousticProfile,
  type AudioQualitySpec,
  type NearbyWorldEmitters,
} from '../game/acoustics';
import { getRustCanaryKernel } from '../services/rustCanaryWasm';

export const AUDIO_SETTINGS_KEY = 'blockcraft_audio_settings_v1';
export const SOUND2_STORAGE_KEY = 'blockcraft_sound2_v1';

/**
 * 100% procedural Web Audio API AudioManager for BlockCraft (zero external audio files).
 * Features dedicated Master / SFX / Ambient / Music gain buses, material-specific
 * block mining & placement foley, player locomotion SFX, and continuous layered
 * environmental soundscapes (rain, wind, underwater drone, birdsong, crickets, and piano).
 */
import { setSound2EnabledImpl_1_1, setFlacEnabledImpl_1_1, preloadFlacPackImpl_1_1, playFlacOneShotImpl_1_1, syncFlacAmbientLoopsImpl_1_1, stopFlacLoopsImpl_1_1, ensureContextImpl_1_1, syncBusGainsImpl_1_1, startAmbientLoopsImpl_1_1, playFootstepImpl_1_1, playJumpImpl_1_1, playLandImpl_1_1, playWaterSplashImpl_1_1, playSwimStrokeImpl_1_1 } from './audioParts/methods01';
import { playMineTickImpl_2_1, playBlockBreakImpl_2_1, playBlockPlaceImpl_2_1, playPickupImpl_2_1, playSwingImpl_2_1, playHurtImpl_2_1, playEatImpl_2_1, playExplosionImpl_2_1, playCreeperHissImpl_2_1, playBowShootImpl_2_1, playDoorToggleImpl_2_1, playChestOpenImpl_2_1, updateEnvironmentImpl_2_1, playBirdChirpImpl_2_1, playCricketChirpImpl_2_1, playUnderwaterBubbleImpl_2_1, stepAmbientMusicImpl_2_1, stepJukeboxImpl_2_1, playEndermanTeleportImpl_2_1 } from './audioParts/methods02';
import { playEndermanScreamImpl_3_1, playDragonRoarImpl_3_1, playFireworkLaunchImpl_3_1, playFireworkBurstImpl_3_1, playEndPortalActivateImpl_3_1, playNoteBlockImpl_3_1, playAmethystChimeImpl_3_1, playSculkClickImpl_3_1, playWardenSonicBoomImpl_3_1, playTotemResurrectImpl_3_1, playTridentThrowImpl_3_1, playLightningThunderImpl_3_1, playRaidHornImpl_3_1, syncSound2DspBypassImpl_3_1, syncSound2EmitterLoopsImpl_3_1, stopSound2EmitterLoopsImpl_3_1, playCaveWaterDripImpl_3_1, playLavaBubblePopImpl_3_1, disposeImpl_3_1 } from './audioParts/methods03';

import { loadSound2EnabledImpl_4_1, getAudioQualitySpecImpl_4_1, getFlacStatusImpl_4_1, setChannelVolumeImpl_4_1, updateListenerTransformImpl_4_1, playSpatialImpl_4_1, loadStoredSettingsImpl_4_1, persistSettingsImpl_4_1, createWhiteNoiseBufferImpl_4_1, createPinkNoiseBufferImpl_4_1, getSfxBusImpl_4_1, silenceAmbientImpl_4_1, playAdvancementImpl_4_1, playItemDropImpl_4_1, playAnvilClangImpl_4_1, playBeaconActivateImpl_4_1, playSpyglassClickImpl_4_1, playHorseNeighImpl_4_1, playCampfireSizzleImpl_4_1, playMinecartClickImpl_4_1, playPistonImpl_4_1, playRedstoneClickImpl_4_1, playSteamHissImpl_4_1, startJukeboxTrackImpl_4_1, sfxOutImpl_4_1, duckMusicImpl_4_1, createEmitterPannerImpl_4_1, setPannerPositionImpl_4_1, silenceSound2EmittersImpl_4_1 } from './audioParts/methods04';
import { updateAcousticsImpl_5_1 } from './audioParts/methods05';
export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;
  private musicGain: GainNode | null = null;

  private whiteNoiseBuffer: AudioBuffer | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;

  // Continuous looping environmental beds
  private ambientLoopsStarted = false;
  private rainSource: AudioBufferSourceNode | null = null;
  private rainFilter: BiquadFilterNode | null = null;
  private rainGainNode: GainNode | null = null;

  private windSource: AudioBufferSourceNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGainNode: GainNode | null = null;

  private waterSource: AudioBufferSourceNode | null = null;
  private waterFilter: BiquadFilterNode | null = null;
  private waterGainNode: GainNode | null = null;

  // Periodic environmental & music schedulers
  private wildlifeTimer = 4.0;
  private bubbleTimer = 1.6;
  private musicTimer = 3.5;
  private musicStep = 0;

  // Jukebox music disc sequencer state
  private jukeboxDisc: MusicDiscInfo | null = null;
  private jukeboxStep = 0;
  private jukeboxTimer = 0;

  private settings: AudioSettings;
  private disposed = false;

  // Per-SFX cooldown rate limiter (prevents WebAudio node overload during TNT chains / waterfalls / rapid mining)
  private readonly sfxLimiter = new CooldownLimiter();
  private ambientParamAccum = 0;
  private lastRainGain = -1;
  private lastRainHz = -1;
  private lastWindGain = -1;
  private lastWindHz = -1;
  private lastWaterGain = -1;

  // Lossless FLAC audio pack bank (decoded asynchronously via AudioContext.decodeAudioData)
  private flacEnabled = true;
  private flacLoadStarted = false;
  private readonly flacBuffers = new Map<UltraFlacTrackSpec['id'], AudioBuffer>();
  private flacRainLoop: AudioBufferSourceNode | null = null;
  private flacWindLoop: AudioBufferSourceNode | null = null;
  private flacWaterLoop: AudioBufferSourceNode | null = null;
  private flacMusicSource: AudioBufferSourceNode | null = null;
  private flacMusicBusyUntil = 0;
  private onFlacStatusChange?: () => void;

  // --- Sound 2.0 v1 Beta DSP: 24-bit/192 kHz Mastering Rack, 7.1 LFE Sub-Bass, Triple 192 kHz Convolution Reverb & 3D World Emitters ---
  private sound2Enabled = true;
  private masterLpf: BiquadFilterNode | null = null;
  private lfeSubShelf: BiquadFilterNode | null = null;
  private masterLowShelf: BiquadFilterNode | null = null;
  private masterPresence: BiquadFilterNode | null = null;
  private masterAir: BiquadFilterNode | null = null;
  private masterCompressor: DynamicsCompressorNode | null = null;
  private masterLimiter: DynamicsCompressorNode | null = null;
  private musicDuckGain: GainNode | null = null;
  private musicReverbSend: GainNode | null = null;

  private reverbInput: GainNode | null = null;
  private outdoorConvolver: ConvolverNode | null = null;
  private roomConvolver: ConvolverNode | null = null;
  private caveConvolver: ConvolverNode | null = null;
  private outdoorReverbGain: GainNode | null = null;
  private roomReverbGain: GainNode | null = null;
  private caveReverbGain: GainNode | null = null;

  // Continuous 3D HRTF World Emitters (Campfire Crackle, River Shore, Subterranean Cave Bed)
  private caveAmbienceSource: AudioBufferSourceNode | null = null;
  private caveAmbienceGainNode: GainNode | null = null;
  private caveAmbienceUsingFlac = false;

  private campfireSource: AudioBufferSourceNode | null = null;
  private campfireGainNode: GainNode | null = null;
  private campfirePanner: PannerNode | null = null;

  private riverSource: AudioBufferSourceNode | null = null;
  private riverGainNode: GainNode | null = null;
  private riverPanner: PannerNode | null = null;

  private currentAcousticProfile: AcousticProfile = {
    zone: 'outdoor',
    labelRu: ACOUSTIC_ZONE_LABELS_RU.outdoor,
    enclosure: 0,
    avgReflectDist: 14,
    stoneRatio: 0,
    woodRatio: 0,
    foliageRatio: 0,
    outdoorReverbSend: 0.14,
    roomReverbSend: 0.03,
    caveReverbSend: 0.02,
    masterLpfHz: 20000,
    caveAmbienceGain: 0,
    dimensionDroneGain: 0,
  };
  private lastMasterLpfHz = 20000;
  private lastOutdoorRev = -1;
  private lastRoomRev = -1;
  private lastCaveRev = -1;
  private lastCaveAmbGain = -1;
  private lastCampfireGain = -1;
  private lastRiverGain = -1;
  private caveDripTimer = 4.2;
  private lavaPopTimer = 1.8;
  private stormThunderTimer = 11.0;

  constructor() {
    this.settings = this.loadStoredSettings();
    this.sound2Enabled = this.loadSound2Enabled();
  }

  private loadSound2Enabled(): boolean {
    return loadSound2EnabledImpl_4_1.apply(this, arguments as any);
  }

  isSound2Enabled(): boolean {
    return this.sound2Enabled;
  }

  setSound2Enabled(enabled: boolean): void {
    return setSound2EnabledImpl_1_1.apply(this, arguments as any);
  }

  getAcousticProfile(): AcousticProfile {
    return this.currentAcousticProfile;
  }

  getAudioQualitySpec(): AudioQualitySpec {
    return getAudioQualitySpecImpl_4_1.apply(this, arguments as any);
  }

  setFlacStatusListener(cb: () => void): void {
    this.onFlacStatusChange = cb;
  }

  getFlacStatus(): { enabled: boolean; loaded: number; total: number } {
    return getFlacStatusImpl_4_1.apply(this, arguments as any);
  }

  setFlacEnabled(enabled: boolean): void {
    return setFlacEnabledImpl_1_1.apply(this, arguments as any);
  }

  preloadFlacPack(): void {
    return preloadFlacPackImpl_1_1.apply(this, arguments as any);
  }

  private playFlacOneShot(
    id: UltraFlacTrackSpec['id'],
    bus: GainNode,
    gainScale = 1.0,
    rateJitter = 0.08,
    maxDurationSec?: number,
    baseRate = 1.0,
  ): boolean {
    return playFlacOneShotImpl_1_1.apply(this, arguments as any);
  }

  private syncFlacAmbientLoops(): void {
    return syncFlacAmbientLoopsImpl_1_1.apply(this, arguments as any);
  }

  private stopFlacLoops(): void {
    return stopFlacLoopsImpl_1_1.apply(this, arguments as any);
  }

  get muted(): boolean {
    return this.settings.muted;
  }

  set muted(val: boolean) {
    this.settings.muted = val;
    this.persistSettings();
    this.syncBusGains();
  }

  getSettings(): AudioSettings {
    return { ...this.settings };
  }

  setChannelVolume(channel: AudioChannel, volume: number): void {
    return setChannelVolumeImpl_4_1.apply(this, arguments as any);
  }

  toggleMute(): boolean {
    this.muted = !this.settings.muted;
    return this.settings.muted;
  }

  /** Safely initializes or resumes AudioContext on the first user gesture */
  unlock(): void {
    if (this.disposed) return;
    this.ensureContext();
  }

  /**
   * Synchronizes the WebAudio 3D HRTF AudioListener with the player's camera head position & orientation.
   * Call once per rendered frame for pinpoint binaural left/right/front/back/above/below localization.
   */
  updateListenerTransform(x: number, y: number, z: number, yaw: number, pitch: number): void {
    return updateListenerTransformImpl_4_1.apply(this, arguments as any);
  }

  /**
   * Executes an SFX callback routed through Sound 2.0 3D Binaural HRTF PannerNode +
   * real-time voxel wall occlusion & distance air-absorption low-pass filter (with StereoPanner fallback).
   * Sounds beyond maxDistance are skipped completely to save WebAudio voices.
   */
  playSpatial(
    listener: SpatialListener,
    source: SpatialSource,
    maxDistance: number,
    playFn: () => void,
    getBlock?: (x: number, y: number, z: number) => BlockId,
  ): boolean {
    return playSpatialImpl_4_1.apply(this, arguments as any);
  }

  private loadStoredSettings(): AudioSettings {
    return loadStoredSettingsImpl_4_1.apply(this, arguments as any);
  }

  private persistSettings(): void {
    return persistSettingsImpl_4_1.apply(this, arguments as any);
  }

  private ensureContext(): AudioContext | null {
    return ensureContextImpl_1_1.apply(this, arguments as any);
  }

  private syncBusGains(immediate = false): void {
    return syncBusGainsImpl_1_1.apply(this, arguments as any);
  }

  private createWhiteNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    return createWhiteNoiseBufferImpl_4_1.apply(this, arguments as any);
  }

  /** Paul Kellet's filtered pink noise for natural rain, wind, and underwater ambience */
  private createPinkNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    return createPinkNoiseBufferImpl_4_1.apply(this, arguments as any);
  }

  private startAmbientLoops(): void {
    return startAmbientLoopsImpl_1_1.apply(this, arguments as any);
  }

  private getSfxBus(): { ctx: AudioContext; bus: GainNode } | null {
    return getSfxBusImpl_4_1.apply(this, arguments as any);
  }

  private jitter(base: number, amount = 0.08): number {
    return base * (1 + (Math.random() * 2 - 1) * amount);
  }

  private canFireSfx(key: string, minIntervalMs: number): boolean {
    const nowMs = this.ctx ? this.ctx.currentTime * 1000 : performance.now();
    return this.sfxLimiter.canTrigger(key, nowMs, minIntervalMs);
  }

  // --- Player Movement SFX ---

  playFootstep(
    material: SoundMaterial,
    sprinting = false,
    sneaking = false,
    wet = false,
    armored = false,
  ): void {
    return playFootstepImpl_1_1.apply(this, arguments as any);
  }

  playJump(material: SoundMaterial): void {
    return playJumpImpl_1_1.apply(this, arguments as any);
  }

  playLand(material: SoundMaterial, heavy: boolean): void {
    return playLandImpl_1_1.apply(this, arguments as any);
  }

  playWaterSplash(entering: boolean): void {
    return playWaterSplashImpl_1_1.apply(this, arguments as any);
  }

  playSwimStroke(): void {
    return playSwimStrokeImpl_1_1.apply(this, arguments as any);
  }

  // --- Block Mining & Placement SFX ---

  playMineTick(material: SoundMaterial, progress = 0): void {
    return playMineTickImpl_2_1.apply(this, arguments as any);
  }

  playBlockBreak(material: SoundMaterial): void {
    return playBlockBreakImpl_2_1.apply(this, arguments as any);
  }

  playBlockPlace(material: SoundMaterial): void {
    return playBlockPlaceImpl_2_1.apply(this, arguments as any);
  }

  // --- Interaction, Combat & World SFX ---

  playPickup(): void {
    return playPickupImpl_2_1.apply(this, arguments as any);
  }

  playSwing(): void {
    return playSwingImpl_2_1.apply(this, arguments as any);
  }

  playHurt(): void {
    return playHurtImpl_2_1.apply(this, arguments as any);
  }

  playEat(): void {
    return playEatImpl_2_1.apply(this, arguments as any);
  }

  playExplosion(): void {
    return playExplosionImpl_2_1.apply(this, arguments as any);
  }

  playCreeperHiss(): void {
    return playCreeperHissImpl_2_1.apply(this, arguments as any);
  }

  playBowShoot(): void {
    return playBowShootImpl_2_1.apply(this, arguments as any);
  }

  playDoorToggle(opening: boolean): void {
    return playDoorToggleImpl_2_1.apply(this, arguments as any);
  }

  playChestOpen(): void {
    return playChestOpenImpl_2_1.apply(this, arguments as any);
  }

  // --- Environmental Ambient Soundscape & Procedural Piano Music ---

  /** Quiet continuous ambient loops smoothly (e.g., on pause or title screen) */
  silenceAmbient(): void {
    return silenceAmbientImpl_4_1.apply(this, arguments as any);
  }

  updateEnvironment(dt: number, env: AmbientEnvironmentState): void {
    return updateEnvironmentImpl_2_1.apply(this, arguments as any);
  }

  private playBirdChirp(): void {
    return playBirdChirpImpl_2_1.apply(this, arguments as any);
  }

  private playCricketChirp(): void {
    return playCricketChirpImpl_2_1.apply(this, arguments as any);
  }

  private playUnderwaterBubble(): void {
    return playUnderwaterBubbleImpl_2_1.apply(this, arguments as any);
  }

  stepAmbientMusic(dt: number, isNight: boolean): void {
    return stepAmbientMusicImpl_2_1.apply(this, arguments as any);
  }

  /** Warm acoustic wooden-harp / marimba advancement toast chime (matches serious Minecraft tone) */
  playAdvancement(): void {
    return playAdvancementImpl_4_1.apply(this, arguments as any);
  }

  /** Soft cloth/wooden toss foley when dropping an item with Q */
  playItemDrop(): void {
    return playItemDropImpl_4_1.apply(this, arguments as any);
  }

  /** Metallic forged iron ring when repairing/renaming on an Anvil */
  playAnvilClang(): void {
    return playAnvilClangImpl_4_1.apply(this, arguments as any);
  }

  /** Warm harmonic resonance when activating a Beacon beam or buff */
  playBeaconActivate(): void {
    return playBeaconActivateImpl_4_1.apply(this, arguments as any);
  }

  /** Crisp mechanical brass slide click when extending/retracting the Spyglass */
  playSpyglassClick(zoomIn: boolean): void {
    return playSpyglassClickImpl_4_1.apply(this, arguments as any);
  }

  /** Natural warm horse whinny when mounting or jumping */
  playHorseNeigh(): void {
    return playHorseNeighImpl_4_1.apply(this, arguments as any);
  }

  /** Warm sizzle pop when placing/finishing meat on a Campfire */
  playCampfireSizzle(): void {
    return playCampfireSizzleImpl_4_1.apply(this, arguments as any);
  }

  /** Damped iron-rail wheel clack while rolling in a minecart */
  playMinecartClick(): void {
    return playMinecartClickImpl_4_1.apply(this, arguments as any);
  }

  /** Heavy mechanical stone-and-wood piston thrust / retract thump */
  playPiston(extending: boolean): void {
    return playPistonImpl_4_1.apply(this, arguments as any);
  }

  /** Crisp stone button / wooden lever redstone click */
  playRedstoneClick(high = true): void {
    return playRedstoneClickImpl_4_1.apply(this, arguments as any);
  }

  /** Hissing steam burst when flowing Water meets Lava to forge Cobblestone / Obsidian */
  playSteamHiss(): void {
    return playSteamHissImpl_4_1.apply(this, arguments as any);
  }

  // --- Procedural Jukebox Music Disc Sequencer ---

  startJukeboxTrack(discId: BlockId): boolean {
    return startJukeboxTrackImpl_4_1.apply(this, arguments as any);
  }

  stopJukebox(): void {
    this.jukeboxDisc = null;
    this.jukeboxStep = 0;
    this.jukeboxTimer = 0;
  }

  getActiveJukeboxDisc(): MusicDiscInfo | null {
    return this.jukeboxDisc;
  }

  stepJukebox(dt: number): void {
    return stepJukeboxImpl_2_1.apply(this, arguments as any);
  }

  // --- Pack 2: The End, Ender Dragon, Enderman & Firework Rocket SFX ---

  private sfxOut(): { ctx: AudioContext; bus: GainNode } | null {
    return sfxOutImpl_4_1.apply(this, arguments as any);
  }

  playEndermanTeleport(): void {
    return playEndermanTeleportImpl_2_1.apply(this, arguments as any);
  }

  playEndermanScream(): void {
    return playEndermanScreamImpl_3_1.apply(this, arguments as any);
  }

  playDragonRoar(): void {
    return playDragonRoarImpl_3_1.apply(this, arguments as any);
  }

  playFireworkLaunch(): void {
    return playFireworkLaunchImpl_3_1.apply(this, arguments as any);
  }

  playFireworkBurst(): void {
    return playFireworkBurstImpl_3_1.apply(this, arguments as any);
  }

  playEndPortalActivate(): void {
    return playEndPortalActivateImpl_3_1.apply(this, arguments as any);
  }

  // --- Expansion Audio Synthesizers (Note Block, Amethyst, Sculk, Warden, Totem, Trident, Thunder, Raid Horn) ---

  playNoteBlock(pitch: number, instrument: 'harp' | 'bass' | 'bell' | 'snare' = 'harp'): void {
    return playNoteBlockImpl_3_1.apply(this, arguments as any);
  }

  playAmethystChime(): void {
    return playAmethystChimeImpl_3_1.apply(this, arguments as any);
  }

  playSculkClick(): void {
    return playSculkClickImpl_3_1.apply(this, arguments as any);
  }

  playWardenSonicBoom(): void {
    return playWardenSonicBoomImpl_3_1.apply(this, arguments as any);
  }

  playTotemResurrect(): void {
    return playTotemResurrectImpl_3_1.apply(this, arguments as any);
  }

  playTridentThrow(): void {
    return playTridentThrowImpl_3_1.apply(this, arguments as any);
  }

  playLightningThunder(): void {
    return playLightningThunderImpl_3_1.apply(this, arguments as any);
  }

  playRaidHorn(): void {
    return playRaidHornImpl_3_1.apply(this, arguments as any);
  }

  // --- Sound 2.0: Dynamic Ducking, Real-Time Acoustics, 3D World Emitters & Living Mob Voices ---

  private syncSound2DspBypass(): void {
    return syncSound2DspBypassImpl_3_1.apply(this, arguments as any);
  }

  /** Smoothly ducks background music on dramatic SFX (explosions, thunder, boss roars, advancements) */
  duckMusic(depth = 0.56, holdSec = 1.6): void {
    return duckMusicImpl_4_1.apply(this, arguments as any);
  }

  private createEmitterPanner(ctx: AudioContext, refDist: number, maxDist: number): PannerNode | null {
    return createEmitterPannerImpl_4_1.apply(this, arguments as any);
  }

  private setPannerPosition(panner: PannerNode | null, x: number, y: number, z: number, now: number): void {
    return setPannerPositionImpl_4_1.apply(this, arguments as any);
  }

  private syncSound2EmitterLoops(): void {
    return syncSound2EmitterLoopsImpl_3_1.apply(this, arguments as any);
  }

  private silenceSound2Emitters(): void {
    return silenceSound2EmittersImpl_4_1.apply(this, arguments as any);
  }

  private stopSound2EmitterLoops(): void {
    return stopSound2EmitterLoopsImpl_3_1.apply(this, arguments as any);
  }

  /**
   * Drives Sound 2.0 real-time acoustics, triple convolution reverb crossfading,
   * underwater global muffling, 3D campfire/river/cave beds, and atmospheric micro-events.
   */
  updateAcoustics(
    dt: number,
    profile: AcousticProfile,
    emitters: NearbyWorldEmitters,
    weatherIntensity: number,
    listener?: SpatialListener,
    getBlock?: (x: number, y: number, z: number) => BlockId,
  ): void {
    return updateAcousticsImpl_5_1.apply(this, arguments as any);
  }

  private playCaveWaterDrip(): void {
    return playCaveWaterDripImpl_3_1.apply(this, arguments as any);
  }

  private playLavaBubblePop(): void {
    return playLavaBubblePopImpl_3_1.apply(this, arguments as any);
  }

  /**
   * 3D Living Minecraft Mob Voices — designed to be invoked inside `playSpatial(..., getBlock)`
   * so every pig oink, sheep baa, cow moo, villager hrmm, zombie groan, skeleton rattle, and wolf pant
   * inherits pinpoint HRTF direction, wall occlusion, and live cave/room/outdoor convolution reverb.
   */
  playMobVoice(kind: string): void {
    if (!this.canFireSfx(`mob_voice_${kind}`, 900)) return;
    const out = this.getSfxBus();
    if (!out) return;
    const { ctx, bus } = out;
    const now = ctx.currentTime;

    const formantTone = (
      type: OscillatorType,
      fStart: number,
      fEnd: number,
      dur: number,
      bandHz: number,
      q: number,
      peakGain: number,
      delay = 0,
    ): void => {
      const t = now + delay;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(this.jitter(fStart, 0.08), t);
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, this.jitter(fEnd, 0.08)), t + dur);
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(bandHz, t);
      filter.Q.setValueAtTime(q, t);
      gain.gain.setValueAtTime(0.0008, t);
      gain.gain.linearRampToValueAtTime(peakGain, t + Math.min(0.04, dur * 0.25));
      gain.gain.exponentialRampToValueAtTime(0.0006, t + dur);
      osc.connect(filter).connect(gain).connect(bus);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    };

    switch (kind) {
      case 'pig':
        // Double snort/oink
        formantTone('sawtooth', 165, 118, 0.13, 620, 2.8, 0.11, 0);
        formantTone('sawtooth', 180, 128, 0.11, 720, 3.0, 0.085, 0.15);
        break;
      case 'sheep':
        // Warm vibrato baa
        formantTone('sawtooth', 265, 228, 0.34, 980, 3.2, 0.095, 0);
        formantTone('triangle', 530, 456, 0.32, 1450, 2.2, 0.04, 0.01);
        break;
      case 'cow':
        // Deep resonant moo
        formantTone('sawtooth', 124, 96, 0.56, 440, 2.4, 0.125, 0);
        formantTone('triangle', 248, 192, 0.5, 760, 2.0, 0.045, 0.02);
        break;
      case 'chicken':
        // Crisp cluck-cluck
        formantTone('triangle', 740, 520, 0.07, 1650, 3.6, 0.08, 0);
        formantTone('triangle', 820, 610, 0.06, 1850, 3.6, 0.065, 0.095);
        break;
      case 'wolf':
        // Friendly wolf bark/woof
        formantTone('sawtooth', 290, 175, 0.14, 780, 2.1, 0.1, 0);
        break;
      case 'horse':
        // Soft whinny breath
        formantTone('sawtooth', 390, 260, 0.26, 1180, 2.5, 0.085, 0);
        break;
      case 'villager':
        // Classic nasal "hrmmm"
        formantTone('sawtooth', 188, 172, 0.28, 860, 4.2, 0.105, 0);
        break;
      case 'zombie':
      case 'drowned':
      case 'husk':
        // Low guttural undead groan
        formantTone('sawtooth', 108, 76, 0.52, 410, 3.0, 0.11, 0);
        break;
      case 'skeleton':
        // Dry bone clatter
        if (this.whiteNoiseBuffer) {
          for (let i = 0; i < 2; i++) {
            const t = now + i * 0.085;
            const src = ctx.createBufferSource();
            src.buffer = this.whiteNoiseBuffer;
            const flt = ctx.createBiquadFilter();
            flt.type = 'bandpass';
            flt.frequency.setValueAtTime(this.jitter(2200, 0.18), t);
            flt.Q.setValueAtTime(4.5, t);
            const g = ctx.createGain();
            g.gain.setValueAtTime(0.085, t);
            g.gain.exponentialRampToValueAtTime(0.0008, t + 0.055);
            src.connect(flt).connect(g).connect(bus);
            src.start(t, Math.random() * 0.3);
            src.stop(t + 0.065);
          }
        }
        break;
      case 'spider':
        // Chittering hiss
        formantTone('square', 680, 440, 0.09, 2600, 3.2, 0.055, 0);
        formantTone('square', 740, 490, 0.08, 2900, 3.2, 0.045, 0.1);
        break;
      case 'enderman':
        // Eerie warped vwoop whisper
        formantTone('sine', 160, 340, 0.32, 680, 2.2, 0.09, 0);
        formantTone('triangle', 95, 58, 0.38, 320, 1.8, 0.08, 0.04);
        break;
      case 'blaze':
        // Fiery metallic breathe
        formantTone('sawtooth', 142, 195, 0.24, 1100, 2.5, 0.085, 0);
        break;
      default:
        break;
    }
  }

  dispose(): void {
    return disposeImpl_3_1.apply(this, arguments as any);
  }
}

export { AudioManager as SoundEngine };
