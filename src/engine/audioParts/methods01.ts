import { SOUND2_STORAGE_KEY } from '../audio';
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
import { resolveAssetUrl, ULTRA_FLAC_SOUNDS, type UltraFlacTrackSpec } from '../../game/ultraAssets';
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

export function setSound2EnabledImpl_1_1(this: any, enabled: boolean): void {
    this.sound2Enabled = enabled;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(SOUND2_STORAGE_KEY, enabled ? '1' : '0');
      }
    } catch {
      // ignore storage restrictions
    }
    this.syncSound2DspBypass();
    if (!enabled) {
      this.silenceSound2Emitters();
    } else if (this.ctx && this.ambientLoopsStarted) {
      this.syncSound2EmitterLoops();
    }
    this.onFlacStatusChange?.();
  }

export function setFlacEnabledImpl_1_1(this: any, enabled: boolean): void {
    this.flacEnabled = enabled;
    if (!enabled) {
      this.stopFlacLoops();
      try {
        this.flacMusicSource?.stop();
        this.flacMusicSource?.disconnect();
      } catch {
        // ignore
      }
      this.flacMusicSource = null;
      this.flacMusicBusyUntil = 0;
    } else {
      this.preloadFlacPack();
      if (this.ctx) {
        this.syncFlacAmbientLoops();
      }
    }
    this.onFlacStatusChange?.();
  }

export function preloadFlacPackImpl_1_1(this: any): void {
    if (this.disposed || this.flacLoadStarted || typeof window === 'undefined') return;

    const OfflineCtx =
      window.OfflineAudioContext ||
      (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
        .webkitOfflineAudioContext;
    let decoder: BaseAudioContext | null = null;
    if (OfflineCtx) {
      try {
        decoder = new OfflineCtx(2, 1, 44100);
      } catch {
        decoder = null;
      }
    }
    if (!decoder) {
      decoder = this.ensureContext();
    }
    if (!decoder) return;

    this.flacLoadStarted = true;
    const decodeTarget = decoder;
    const queue = [...ULTRA_FLAC_SOUNDS];
    const concurrency = 6;
    let completedCount = 0;

    const runWorker = async (): Promise<void> => {
      while (queue.length > 0 && !this.disposed) {
        const track = queue.shift();
        if (!track) break;
        try {
          const res = await fetch(resolveAssetUrl(track.url));
          if (!res.ok) continue;
          const buf = await res.arrayBuffer();
          const decoded = await decodeTarget.decodeAudioData(buf);
          if (this.disposed) return;
          this.flacBuffers.set(track.id, decoded);
          if (this.flacEnabled && this.ambientLoopsStarted) {
            this.syncFlacAmbientLoops();
          }
          completedCount++;
          if (completedCount % 4 === 0 || this.flacBuffers.size === ULTRA_FLAC_SOUNDS.length) {
            this.onFlacStatusChange?.();
          }
        } catch {
          // Graceful fallback if an individual track fails to decode
        }
      }
    };

    void Promise.all(Array.from({ length: concurrency }, () => runWorker())).then(() => {
      if (!this.disposed) {
        this.onFlacStatusChange?.();
      }
    });
  }

export function playFlacOneShotImpl_1_1(this: any, 
    id: UltraFlacTrackSpec['id'],
    bus: GainNode,
    gainScale = 1.0,
    rateJitter = 0.08,
    maxDurationSec?: number,
    baseRate = 1.0,
  ): boolean {
    if (!this.flacEnabled || !this.ctx) return false;
    const buffer = this.flacBuffers.get(id);
    if (!buffer) return false;
    const spec = ULTRA_FLAC_SOUNDS.find((t) => t.id === id);
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const rate = rateJitter > 0 ? this.jitter(baseRate, rateJitter) : baseRate;
    src.playbackRate.setValueAtTime(Math.max(0.45, Math.min(2.2, rate)), now);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime((spec?.gainScale ?? 0.45) * gainScale, now);
    src.connect(g).connect(bus);
    src.start(now);
    if (maxDurationSec && maxDurationSec > 0 && maxDurationSec < buffer.duration) {
      g.gain.setTargetAtTime(0.0005, now + Math.max(0.05, maxDurationSec - 0.16), 0.08);
      src.stop(now + maxDurationSec);
    }
    return true;
  }

export function syncFlacAmbientLoopsImpl_1_1(this: any): void {
    if (!this.flacEnabled || !this.ctx || !this.ambientLoopsStarted) return;
    const now = this.ctx.currentTime;

    const attachLoop = (
      id: UltraFlacTrackSpec['id'],
      current: AudioBufferSourceNode | null,
      targetFilter: BiquadFilterNode | null,
    ): AudioBufferSourceNode | null => {
      if (current || !targetFilter || !this.ctx) return current;
      const buf = this.flacBuffers.get(id);
      if (!buf) return null;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(targetFilter);
      src.start(now);
      return src;
    };

    const rainLoop = attachLoop('rain_storm', this.flacRainLoop, this.rainFilter);
    if (rainLoop && !this.flacRainLoop) {
      this.flacRainLoop = rainLoop;
      try {
        this.rainSource?.stop();
        this.rainSource?.disconnect();
      } catch {
        // ignore
      }
      this.rainSource = null;
    }

    const windLoop = attachLoop('wind_breeze', this.flacWindLoop, this.windFilter);
    if (windLoop && !this.flacWindLoop) {
      this.flacWindLoop = windLoop;
      try {
        this.windSource?.stop();
        this.windSource?.disconnect();
      } catch {
        // ignore
      }
      this.windSource = null;
    }

    const waterLoop = attachLoop('river_water', this.flacWaterLoop, this.waterFilter);
    if (waterLoop && !this.flacWaterLoop) {
      this.flacWaterLoop = waterLoop;
      try {
        this.waterSource?.stop();
        this.waterSource?.disconnect();
      } catch {
        // ignore
      }
      this.waterSource = null;
    }

    this.syncSound2EmitterLoops();
  }

export function stopFlacLoopsImpl_1_1(this: any): void {
    for (const node of [this.flacRainLoop, this.flacWindLoop, this.flacWaterLoop]) {
      try {
        node?.stop();
        node?.disconnect();
      } catch {
        // ignore
      }
    }
    this.flacRainLoop = null;
    this.flacWindLoop = null;
    this.flacWaterLoop = null;
    this.stopSound2EmitterLoops();
  }

export function ensureContextImpl_1_1(this: any): AudioContext | null {
    if (this.disposed || typeof window === 'undefined') return null;

    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;

      // v1 Beta Studio Hi-Res Audio: prefer true 192 kHz -> 96 kHz -> native hardware rate
      const tryCreateContext = (): AudioContext | null => {
        for (const opts of [
          { sampleRate: 192000, latencyHint: 'interactive' as const },
          { sampleRate: 96000, latencyHint: 'interactive' as const },
          undefined,
        ]) {
          try {
            return opts ? new AudioCtx(opts) : new AudioCtx();
          } catch {
            // Platform DAC rejected requested rate; try next fallback
          }
        }
        return null;
      };

      this.ctx = tryCreateContext();
      if (!this.ctx) return null;

      // Enable discrete 8-channel 7.1 Surround output automatically on 7.1-capable hardware DACs
      if (this.ctx.destination && this.ctx.destination.maxChannelCount >= 8) {
        try {
          this.ctx.destination.channelCount = 8;
          this.ctx.destination.channelCountMode = 'explicit';
          this.ctx.destination.channelInterpretation = 'discrete';
        } catch {
          // Graceful fallback to 7.1 HRTF binaural stereo output
        }
      }

      // Warm up Rust WASM 32-bit float / 655.35 kHz 7.1 DSP core if loaded
      try {
        getRustCanaryKernel()?.audioRender71(64);
      } catch {
        // Non-fatal if WASM module is still loading asynchronously
      }

      this.masterGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      this.ambientGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();

      // --- Sound 2.0 v1 Beta Studio Mastering Chain ---
      // 1. Global Underwater Submersion Low-Pass Filter (20kHz open air -> ~420Hz underwater)
      this.masterLpf = this.ctx.createBiquadFilter();
      this.masterLpf.type = 'lowpass';
      this.masterLpf.frequency.value = 20000;
      this.masterLpf.Q.value = 0.72;

      // 1b. Dedicated 7.1 LFE Sub-Bass Crossover Shelf (58 Hz deep cinematic weight for thunder/TNT/Warden)
      this.lfeSubShelf = this.ctx.createBiquadFilter();
      this.lfeSubShelf.type = 'lowshelf';
      this.lfeSubShelf.frequency.value = 58;
      this.lfeSubShelf.gain.value = this.sound2Enabled ? 2.4 : 0;

      // 2. Warm Studio Mastering 3-Band EQ (sub-punch, crisp wood/stone presence, silky air)
      this.masterLowShelf = this.ctx.createBiquadFilter();
      this.masterLowShelf.type = 'lowshelf';
      this.masterLowShelf.frequency.value = 85;
      this.masterLowShelf.gain.value = this.sound2Enabled ? 2.2 : 0;

      this.masterPresence = this.ctx.createBiquadFilter();
      this.masterPresence.type = 'peaking';
      this.masterPresence.frequency.value = 3200;
      this.masterPresence.Q.value = 0.9;
      this.masterPresence.gain.value = this.sound2Enabled ? 1.4 : 0;

      this.masterAir = this.ctx.createBiquadFilter();
      this.masterAir.type = 'highshelf';
      this.masterAir.frequency.value = 10500;
      this.masterAir.gain.value = this.sound2Enabled ? 1.2 : 0;

      // 3. Mastering Bus Glue Compressor + Brickwall Safety Limiter (zero clipping!)
      this.masterCompressor = this.ctx.createDynamicsCompressor();
      this.masterCompressor.threshold.value = -14;
      this.masterCompressor.knee.value = 18;
      this.masterCompressor.ratio.value = 3.5;
      this.masterCompressor.attack.value = 0.008;
      this.masterCompressor.release.value = 0.18;

      this.masterLimiter = this.ctx.createDynamicsCompressor();
      this.masterLimiter.threshold.value = -1.5;
      this.masterLimiter.knee.value = 3;
      this.masterLimiter.ratio.value = 20;
      this.masterLimiter.attack.value = 0.002;
      this.masterLimiter.release.value = 0.06;

      // 4. Dynamic Music Ducking Gain (ducks piano gracefully on TNT/thunder/boss roars)
      this.musicDuckGain = this.ctx.createGain();
      this.musicDuckGain.gain.value = 1.0;

      // 5. Triple True-Stereo Convolution Reverb Send Bus (Outdoor / Wooden Room / Stone Cave)
      this.reverbInput = this.ctx.createGain();
      this.reverbInput.gain.value = 1.0;
      this.outdoorReverbGain = this.ctx.createGain();
      this.roomReverbGain = this.ctx.createGain();
      this.caveReverbGain = this.ctx.createGain();
      this.outdoorReverbGain.gain.value = this.sound2Enabled ? 0.12 : 0;
      this.roomReverbGain.gain.value = 0;
      this.caveReverbGain.gain.value = 0;

      const buildConvolver = (preset: 'outdoor' | 'room' | 'cave'): ConvolverNode | null => {
        if (!this.ctx || typeof this.ctx.createConvolver !== 'function') return null;
        try {
          const irData = generateTrueStereoIR(this.ctx.sampleRate, preset);
          const buf = this.ctx.createBuffer(2, irData.length, this.ctx.sampleRate);
          buf.getChannelData(0).set(irData.left);
          buf.getChannelData(1).set(irData.right);
          const conv = this.ctx.createConvolver();
          conv.normalize = true;
          conv.buffer = buf;
          return conv;
        } catch {
          return null;
        }
      };

      this.outdoorConvolver = buildConvolver('outdoor');
      this.roomConvolver = buildConvolver('room');
      this.caveConvolver = buildConvolver('cave');

      if (this.outdoorConvolver) {
        this.reverbInput.connect(this.outdoorConvolver);
        this.outdoorConvolver.connect(this.outdoorReverbGain);
        this.outdoorReverbGain.connect(this.masterLpf);
      }
      if (this.roomConvolver) {
        this.reverbInput.connect(this.roomConvolver);
        this.roomConvolver.connect(this.roomReverbGain);
        this.roomReverbGain.connect(this.masterLpf);
      }
      if (this.caveConvolver) {
        this.reverbInput.connect(this.caveConvolver);
        this.caveConvolver.connect(this.caveReverbGain);
        this.caveReverbGain.connect(this.masterLpf);
      }

      this.musicReverbSend = this.ctx.createGain();
      this.musicReverbSend.gain.value = this.sound2Enabled ? 0.14 : 0;

      // Wire signal routing:
      this.sfxGain.connect(this.masterLpf);
      this.sfxGain.connect(this.reverbInput);
      this.ambientGain.connect(this.masterLpf);
      this.musicGain.connect(this.musicDuckGain);
      this.musicDuckGain.connect(this.masterLpf);
      this.musicDuckGain.connect(this.musicReverbSend);
      this.musicReverbSend.connect(this.reverbInput);

      this.masterLpf
        .connect(this.lfeSubShelf)
        .connect(this.masterLowShelf)
        .connect(this.masterPresence)
        .connect(this.masterAir)
        .connect(this.masterCompressor)
        .connect(this.masterLimiter)
        .connect(this.masterGain)
        .connect(this.ctx.destination);

      this.whiteNoiseBuffer = this.createWhiteNoiseBuffer(this.ctx, 1.5);
      this.pinkNoiseBuffer = this.createPinkNoiseBuffer(this.ctx, 3.0);
      this.syncBusGains(true);
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    if (!this.ambientLoopsStarted && this.ctx.state === 'running') {
      this.startAmbientLoops();
    }

    if (this.flacEnabled && !this.flacLoadStarted) {
      this.preloadFlacPack();
    }

    return this.ctx;
  }

export function syncBusGainsImpl_1_1(this: any, immediate = false): void {
    if (!this.ctx || !this.masterGain || !this.sfxGain || !this.ambientGain || !this.musicGain) return;
    const now = this.ctx.currentTime;
    const masterVal = this.settings.muted ? 0 : this.settings.master;

    if (immediate) {
      this.masterGain.gain.setValueAtTime(masterVal, now);
      this.sfxGain.gain.setValueAtTime(this.settings.sfx, now);
      this.ambientGain.gain.setValueAtTime(this.settings.ambient, now);
      this.musicGain.gain.setValueAtTime(this.settings.music, now);
    } else {
      this.masterGain.gain.setTargetAtTime(masterVal, now, 0.03);
      this.sfxGain.gain.setTargetAtTime(this.settings.sfx, now, 0.03);
      this.ambientGain.gain.setTargetAtTime(this.settings.ambient, now, 0.05);
      this.musicGain.gain.setTargetAtTime(this.settings.music, now, 0.05);
    }
  }

export function startAmbientLoopsImpl_1_1(this: any): void {
    if (this.ambientLoopsStarted || !this.ctx || !this.ambientGain || !this.pinkNoiseBuffer) return;
    this.ambientLoopsStarted = true;
    const now = this.ctx.currentTime;

    // 1. Continuous rain noise bed
    const rainSrc = this.ctx.createBufferSource();
    rainSrc.buffer = this.pinkNoiseBuffer;
    rainSrc.loop = true;
    const rainFilter = this.ctx.createBiquadFilter();
    rainFilter.type = 'bandpass';
    rainFilter.frequency.setValueAtTime(1600, now);
    rainFilter.Q.setValueAtTime(0.65, now);
    const rainGain = this.ctx.createGain();
    rainGain.gain.setValueAtTime(0.0001, now);
    rainSrc.connect(rainFilter).connect(rainGain).connect(this.ambientGain);
    rainSrc.start(now);
    this.rainSource = rainSrc;
    this.rainFilter = rainFilter;
    this.rainGainNode = rainGain;

    // 2. Continuous wind breeze / snowstorm howl bed
    const windSrc = this.ctx.createBufferSource();
    windSrc.buffer = this.pinkNoiseBuffer;
    windSrc.loop = true;
    const windFilter = this.ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.setValueAtTime(480, now);
    windFilter.Q.setValueAtTime(1.8, now);
    const windGain = this.ctx.createGain();
    windGain.gain.setValueAtTime(0.0001, now);
    windSrc.connect(windFilter).connect(windGain).connect(this.ambientGain);
    windSrc.start(now, 0.9);
    this.windSource = windSrc;
    this.windFilter = windFilter;
    this.windGainNode = windGain;

    // 3. Continuous underwater muffled sub-drone
    const waterSrc = this.ctx.createBufferSource();
    waterSrc.buffer = this.pinkNoiseBuffer;
    waterSrc.loop = true;
    const waterFilter = this.ctx.createBiquadFilter();
    waterFilter.type = 'lowpass';
    waterFilter.frequency.setValueAtTime(220, now);
    waterFilter.Q.setValueAtTime(1.2, now);
    const waterGain = this.ctx.createGain();
    waterGain.gain.setValueAtTime(0.0001, now);
    waterSrc.connect(waterFilter).connect(waterGain).connect(this.ambientGain);
    waterSrc.start(now, 1.8);
    this.waterSource = waterSrc;
    this.waterFilter = waterFilter;
    this.waterGainNode = waterGain;

    if (this.flacEnabled) {
      this.syncFlacAmbientLoops();
    }
  }

export function playFootstepImpl_1_1(this: any, 
    material: SoundMaterial,
    sprinting = false,
    sneaking = false,
    wet = false,
    armored = false,
  ): void {
    if (!this.canFireSfx('step', 55)) return;
    const out = this.getSfxBus();
    if (!out || !this.whiteNoiseBuffer) return;
    const { ctx, bus } = out;
    const now = ctx.currentTime;
    const volScale = sneaking ? 0.42 : sprinting ? 1.24 : 1.0;

    // Sound 2.0 Presence Footsteps: rain-wet surface splash + subtle stride gear weight
    if (this.sound2Enabled && !sneaking) {
      if (wet && material !== 'water') {
        this.playFlacOneShot('step_water', bus, sprinting ? 0.28 : 0.18, 0.15, 0.22, 1.24);
      }
      if (armored) {
        const gearSrc = ctx.createBufferSource();
        gearSrc.buffer = this.whiteNoiseBuffer;
        const gearFilter = ctx.createBiquadFilter();
        gearFilter.type = 'bandpass';
        gearFilter.frequency.setValueAtTime(this.jitter(2900, 0.16), now);
        gearFilter.Q.setValueAtTime(5.2, now);
        const gearGain = ctx.createGain();
        gearGain.gain.setValueAtTime(sprinting ? 0.026 : 0.015, now);
        gearGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.045);
        gearSrc.connect(gearFilter).connect(gearGain).connect(bus);
        gearSrc.start(now, Math.random() * 0.4);
        gearSrc.stop(now + 0.055);
      }
    }

    const flacStepId: UltraFlacTrackSpec['id'] =
      material === 'stone'
        ? 'step_stone'
        : material === 'wood'
          ? 'step_wood'
          : material === 'water'
            ? 'step_water'
            : material === 'snow'
              ? 'step_snow'
              : material === 'sand'
                ? 'step_sand'
                : material === 'glass'
                  ? 'step_glass'
                  : material === 'leaves'
                    ? 'dig_leaves'
                    : 'step_dirt';
    if (
      this.playFlacOneShot(
        flacStepId,
        bus,
        (material === 'leaves' ? 0.55 : 0.92) * volScale,
        0.11,
        0.4,
        sprinting ? 1.08 : 1.0,
      )
    ) {
      return;
    }

    const src = ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuffer;
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    if (material === 'stone') {
      filter.type = 'bandpass';
      filter.frequency.value = this.jitter(sprinting ? 1020 : 880, 0.14);
      filter.Q.value = 2.6;
      gain.gain.setValueAtTime(0.085 * volScale, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    } else if (material === 'wood') {
      filter.type = 'bandpass';
      filter.frequency.value = this.jitter(410, 0.12);
      filter.Q.value = 3.2;
      gain.gain.setValueAtTime(0.095 * volScale, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.072);
    } else if (material === 'water') {
      filter.type = 'lowpass';
      filter.frequency.value = this.jitter(720, 0.2);
      gain.gain.setValueAtTime(0.115 * volScale, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    } else if (material === 'leaves') {
      filter.type = 'highpass';
      filter.frequency.value = this.jitter(1900, 0.16);
      gain.gain.setValueAtTime(0.055 * volScale, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    } else if (material === 'snow') {
      filter.type = 'bandpass';
      filter.frequency.value = this.jitter(1950, 0.14);
      filter.Q.value = 1.1;
      gain.gain.setValueAtTime(0.07 * volScale, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    } else if (material === 'sand') {
      filter.type = 'bandpass';
      filter.frequency.value = this.jitter(1550, 0.15);
      filter.Q.value = 1.0;
      gain.gain.setValueAtTime(0.065 * volScale, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    } else {
      // grass / dirt
      filter.type = 'bandpass';
      filter.frequency.value = this.jitter(1080, 0.15);
      filter.Q.value = 1.3;
      gain.gain.setValueAtTime(0.068 * volScale, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.072);
    }

    src.connect(filter).connect(gain).connect(bus);
    src.start(now, Math.random() * 0.4);
    src.stop(now + 0.16);
  }

export function playJumpImpl_1_1(this: any, material: SoundMaterial): void {
    const out = this.getSfxBus();
    if (!out || !this.whiteNoiseBuffer) return;
    const { ctx, bus } = out;
    if (this.playFlacOneShot(material === 'stone' ? 'step_stone' : 'step_dirt', bus, 0.52, 0.1, 0.25, 1.18)) {
      return;
    }
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(material === 'stone' ? 680 : 480, now);
    filter.frequency.exponentialRampToValueAtTime(980, now + 0.075);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.042, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    src.connect(filter).connect(gain).connect(bus);
    src.start(now, Math.random() * 0.3);
    src.stop(now + 0.085);
  }

export function playLandImpl_1_1(this: any, material: SoundMaterial, heavy: boolean): void {
    const out = this.getSfxBus();
    if (!out || !this.whiteNoiseBuffer) return;
    const { ctx, bus } = out;
    if (this.playFlacOneShot('fall_land', bus, heavy ? 1.15 : 0.7, 0.1, 0.45, heavy ? 0.92 : 1.08)) {
      return;
    }
    const now = ctx.currentTime;

    // Surface crunch/thud
    const src = ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = material === 'stone' ? 950 : material === 'snow' ? 1400 : 720;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(heavy ? 0.19 : 0.095, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.14 : 0.085));
    src.connect(filter).connect(nGain).connect(bus);
    src.start(now, Math.random() * 0.3);
    src.stop(now + 0.15);

    // Low impact body thump
    const osc = ctx.createOscillator();
    const oGain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(heavy ? 115 : 140, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + (heavy ? 0.13 : 0.08));
    oGain.gain.setValueAtTime(heavy ? 0.18 : 0.08, now);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.14 : 0.09));
    osc.connect(oGain).connect(bus);
    osc.start(now);
    osc.stop(now + 0.15);
  }

export function playWaterSplashImpl_1_1(this: any, entering: boolean): void {
    if (!this.canFireSfx('splash', 90)) return;
    const out = this.getSfxBus();
    if (!out || !this.whiteNoiseBuffer) return;
    const { ctx, bus } = out;
    if (this.playFlacOneShot('splash', bus, entering ? 1.05 : 0.72, 0.1, 0.9, entering ? 0.96 : 1.12)) {
      return;
    }
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(entering ? 1200 : 750, now);
    filter.frequency.exponentialRampToValueAtTime(entering ? 320 : 1350, now + 0.24);
    filter.Q.value = 1.1;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(entering ? 0.18 : 0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);

    src.connect(filter).connect(gain).connect(bus);
    src.start(now, Math.random() * 0.4);
    src.stop(now + 0.28);
  }

export function playSwimStrokeImpl_1_1(this: any): void {
    const out = this.getSfxBus();
    if (!out || !this.pinkNoiseBuffer) return;
    const { ctx, bus } = out;
    if (this.playFlacOneShot('step_water', bus, 0.78, 0.12, 0.42, 0.88)) {
      return;
    }
    const now = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.pinkNoiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, now);
    filter.frequency.exponentialRampToValueAtTime(260, now + 0.18);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    src.connect(filter).connect(gain).connect(bus);
    src.start(now, Math.random() * 1.2);
    src.stop(now + 0.22);
  }

