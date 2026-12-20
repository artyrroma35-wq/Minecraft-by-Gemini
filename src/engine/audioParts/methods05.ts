import { BlockId, SoundMaterial } from '../../game/blocks';
import { getMusicDiscInfo, MusicDiscInfo } from '../../game/jukebox';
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
} from '../../game/audioMixer';
import { CooldownLimiter } from '../../game/perfOptimizer';
import {
  computeSpatialAudioParams,
  type SpatialListener,
  type SpatialSource,
} from '../../game/spatialAudio';
import { ULTRA_FLAC_SOUNDS, type UltraFlacTrackSpec } from '../../game/ultraAssets';
import {
  ACOUSTIC_ZONE_LABELS_RU,
  generateTrueStereoIR,
  resolveAudioEngineCapabilities,
  traceSoundOcclusion,
  type AcousticProfile,
  type AudioQualitySpec,
  type NearbyWorldEmitters,
} from '../../game/acoustics';
import { getRustCanaryKernel } from '../../services/rustCanaryWasm';

export function updateAcousticsImpl_5_1(this: any, 
    dt: number,
    profile: AcousticProfile,
    emitters: NearbyWorldEmitters,
    weatherIntensity: number,
    listener?: SpatialListener,
    getBlock?: (x: number, y: number, z: number) => BlockId,
  ): void {
    this.currentAcousticProfile = profile;
    if (this.disposed || !this.ctx || this.ctx.state !== 'running') return;
    if (!this.sound2Enabled) return;

    if (this.ambientLoopsStarted) {
      this.syncSound2EmitterLoops();
    }

    const now = this.ctx.currentTime;

    // 1. Global underwater LPF (smoothly dives to ~420 Hz underwater, crisp 20 kHz on land)
    if (this.masterLpf && Math.abs(profile.masterLpfHz - this.lastMasterLpfHz) > 25) {
      this.lastMasterLpfHz = profile.masterLpfHz;
      this.masterLpf.frequency.setTargetAtTime(profile.masterLpfHz, now, 0.11);
    }

    // 2. Triple True-Stereo Convolution Reverb real-time crossfade
    if (this.outdoorReverbGain && Math.abs(profile.outdoorReverbSend - this.lastOutdoorRev) > 0.01) {
      this.lastOutdoorRev = profile.outdoorReverbSend;
      this.outdoorReverbGain.gain.setTargetAtTime(profile.outdoorReverbSend, now, 0.24);
    }
    if (this.roomReverbGain && Math.abs(profile.roomReverbSend - this.lastRoomRev) > 0.01) {
      this.lastRoomRev = profile.roomReverbSend;
      this.roomReverbGain.gain.setTargetAtTime(profile.roomReverbSend, now, 0.24);
    }
    if (this.caveReverbGain && Math.abs(profile.caveReverbSend - this.lastCaveRev) > 0.01) {
      this.lastCaveRev = profile.caveReverbSend;
      this.caveReverbGain.gain.setTargetAtTime(profile.caveReverbSend, now, 0.24);
    }

    const ambActive = computeBusGain(this.settings.master, this.settings.ambient, this.settings.muted) > 0.003;

    // 3. Subterranean Cave / Dimension Ambience Bed
    if (this.caveAmbienceGainNode) {
      const targetCave = ambActive ? Math.max(0.0001, profile.caveAmbienceGain) : 0.0001;
      if (Math.abs(targetCave - this.lastCaveAmbGain) > 0.006) {
        this.lastCaveAmbGain = targetCave;
        this.caveAmbienceGainNode.gain.setTargetAtTime(targetCave, now, 0.4);
      }
    }

    // 4. Continuous 3D Campfire Crackle Emitter
    if (this.campfireGainNode) {
      const cf = emitters.campfire;
      const targetCf =
        ambActive && cf && profile.zone !== 'underwater'
          ? Math.max(0.0001, Math.min(0.42, (1 - cf.dist / 12) * 0.45))
          : 0.0001;
      if (cf) {
        this.setPannerPosition(this.campfirePanner, cf.x, cf.y, cf.z, now);
      }
      if (Math.abs(targetCf - this.lastCampfireGain) > 0.008) {
        this.lastCampfireGain = targetCf;
        this.campfireGainNode.gain.setTargetAtTime(targetCf, now, 0.18);
      }
    }

    // 5. Continuous 3D River / Shoreline Water Emitter (when on land beside water)
    if (this.riverGainNode) {
      const wt = emitters.water;
      const targetWt =
        ambActive && wt && profile.zone !== 'underwater'
          ? Math.max(0.0001, Math.min(0.22, (1 - wt.dist / 12) * 0.24))
          : 0.0001;
      if (wt) {
        this.setPannerPosition(this.riverPanner, wt.x, wt.y, wt.z, now);
      }
      if (Math.abs(targetWt - this.lastRiverGain) > 0.008) {
        this.lastRiverGain = targetWt;
        this.riverGainNode.gain.setTargetAtTime(targetWt, now, 0.22);
      }
    }

    if (!ambActive || !listener) return;

    // 6. Subterranean 3D echoing water drips in stone caves & deep caverns
    if (profile.zone === 'stone_cave' || profile.zone === 'deep_cavern') {
      this.caveDripTimer -= dt;
      if (this.caveDripTimer <= 0) {
        this.caveDripTimer = 3.2 + Math.random() * 5.8;
        const angle = Math.random() * Math.PI * 2;
        const radius = 3 + Math.random() * 7;
        this.playSpatial(
          listener,
          { x: listener.x + Math.cos(angle) * radius, y: listener.y + (Math.random() - 0.3) * 3, z: listener.z + Math.sin(angle) * radius },
          14,
          () => this.playCaveWaterDrip(),
          getBlock,
        );
      }
    }

    // 7. 3D Lava bubble pops when standing near molten lava
    if (emitters.lava && profile.zone !== 'underwater') {
      this.lavaPopTimer -= dt;
      if (this.lavaPopTimer <= 0) {
        this.lavaPopTimer = 1.4 + Math.random() * 2.4;
        this.playSpatial(listener, emitters.lava, 12, () => this.playLavaBubblePop(), getBlock);
      }
    }

    // 8. Distant rolling storm thunder during intense rainstorms
    if (weatherIntensity > 0.65 && profile.zone !== 'underwater') {
      this.stormThunderTimer -= dt;
      if (this.stormThunderTimer <= 0) {
        this.stormThunderTimer = 14 + Math.random() * 18;
        const angle = Math.random() * Math.PI * 2;
        this.playSpatial(
          listener,
          { x: listener.x + Math.cos(angle) * 26, y: listener.y + 18, z: listener.z + Math.sin(angle) * 26 },
          44,
          () => this.playLightningThunder(),
        );
      }
    }
  }

