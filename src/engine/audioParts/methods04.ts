import { AUDIO_SETTINGS_KEY, SOUND2_STORAGE_KEY } from '../audio';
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

export function loadSound2EnabledImpl_4_1(this: any): boolean {
    try {
      if (typeof localStorage === 'undefined') return true;
      const raw = localStorage.getItem(SOUND2_STORAGE_KEY);
      if (raw === '0' || raw === 'false') return false;
      return true;
    } catch {
      return true;
    }
  }

export function getAudioQualitySpecImpl_4_1(this: any): AudioQualitySpec {
    const rustKernel = getRustCanaryKernel();
    return resolveAudioEngineCapabilities({
      hardwareSampleRate: this.ctx?.sampleRate ?? null,
      maxChannelCount: this.ctx?.destination?.maxChannelCount ?? null,
      sound2Enabled: this.sound2Enabled,
      rustWasmReady: Boolean(rustKernel),
    });
  }

export function getFlacStatusImpl_4_1(this: any): { enabled: boolean; loaded: number; total: number } {
    return {
      enabled: this.flacEnabled,
      loaded: this.flacBuffers.size,
      total: ULTRA_FLAC_SOUNDS.length,
    };
  }

export function setChannelVolumeImpl_4_1(this: any, channel: AudioChannel, volume: number): void {
    this.settings[channel] = clampVolume(volume);
    if (channel === 'master' && this.settings.master > 0 && this.settings.muted) {
      this.settings.muted = false;
    }
    this.persistSettings();
    this.syncBusGains();
  }

export function updateListenerTransformImpl_4_1(this: any, x: number, y: number, z: number, yaw: number, pitch: number): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const listener = this.ctx.listener;
    if (!listener) return;
    const now = this.ctx.currentTime;

    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    const sy = Math.sin(yaw);
    const cy = Math.cos(yaw);
    const fx = -sy * cp;
    const fy = sp;
    const fz = -cy * cp;
    const ux = sy * sp;
    const uy = cp;
    const uz = cy * sp;

    if (typeof listener.positionX !== 'undefined') {
      listener.positionX.setTargetAtTime(x, now, 0.015);
      listener.positionY.setTargetAtTime(y, now, 0.015);
      listener.positionZ.setTargetAtTime(z, now, 0.015);
      listener.forwardX.setTargetAtTime(fx, now, 0.015);
      listener.forwardY.setTargetAtTime(fy, now, 0.015);
      listener.forwardZ.setTargetAtTime(fz, now, 0.015);
      listener.upX.setTargetAtTime(ux, now, 0.015);
      listener.upY.setTargetAtTime(uy, now, 0.015);
      listener.upZ.setTargetAtTime(uz, now, 0.015);
    } else if (typeof listener.setPosition === 'function' && typeof listener.setOrientation === 'function') {
      listener.setPosition(x, y, z);
      listener.setOrientation(fx, fy, fz, ux, uy, uz);
    }
  }

export function playSpatialImpl_4_1(this: any, 
    listener: SpatialListener,
    source: SpatialSource,
    maxDistance: number,
    playFn: () => void,
    getBlock?: (x: number, y: number, z: number) => BlockId,
  ): boolean {
    if (this.settings.muted || this.settings.sfx <= 0.001) return false;
    const spatial = computeSpatialAudioParams(listener, source, maxDistance);
    if (!spatial.audible) return false;

    const ctx = this.ensureContext();
    const baseSfx = this.sfxGain;
    if (!ctx || !baseSfx) return false;

    const now = ctx.currentTime;
    const occ = this.sound2Enabled
      ? traceSoundOcclusion(listener, source, getBlock, maxDistance)
      : { occlusionFactor: 0, filterHz: 20000, gainMul: 1, barrierWeight: 0 };

    const spatialGain = ctx.createGain();
    let occFilter: BiquadFilterNode | null = null;
    let panner3d: PannerNode | null = null;
    let stereoPanner: StereoPannerNode | null = null;

    if (this.sound2Enabled && typeof ctx.createPanner === 'function') {
      const p = ctx.createPanner();
      panner3d = p;
      p.panningModel = 'HRTF';
      p.distanceModel = 'inverse';
      p.refDistance = 2.6;
      p.maxDistance = Math.max(6, maxDistance);
      p.rolloffFactor = 1.15;
      p.coneInnerAngle = 360;
      p.coneOuterAngle = 360;
      if (typeof p.positionX !== 'undefined') {
        p.positionX.setValueAtTime(source.x, now);
        p.positionY.setValueAtTime(source.y, now);
        p.positionZ.setValueAtTime(source.z, now);
      } else if (typeof p.setPosition === 'function') {
        p.setPosition(source.x, source.y, source.z);
      }

      const f = ctx.createBiquadFilter();
      occFilter = f;
      f.type = 'lowpass';
      f.frequency.setValueAtTime(occ.filterHz, now);
      f.Q.setValueAtTime(0.65, now);

      spatialGain.gain.setValueAtTime(occ.gainMul, now);
      spatialGain.connect(f);
      f.connect(p);
      p.connect(baseSfx);
    } else if (typeof ctx.createStereoPanner === 'function') {
      spatialGain.gain.setValueAtTime(spatial.gainScale * occ.gainMul, now);
      const sp = ctx.createStereoPanner();
      stereoPanner = sp;
      sp.pan.setValueAtTime(spatial.pan, now);
      spatialGain.connect(sp);
      sp.connect(baseSfx);
    } else {
      spatialGain.gain.setValueAtTime(spatial.gainScale * occ.gainMul, now);
      spatialGain.connect(baseSfx);
    }

    this.sfxGain = spatialGain;
    try {
      playFn();
    } finally {
      this.sfxGain = baseSfx;
      window.setTimeout(() => {
        try {
          spatialGain.disconnect();
          occFilter?.disconnect();
          panner3d?.disconnect();
          stereoPanner?.disconnect();
        } catch {
          // ignore already-disconnected nodes
        }
      }, 2800);
    }
    return true;
  }

export function loadStoredSettingsImpl_4_1(this: any): AudioSettings {
    try {
      if (typeof localStorage === 'undefined') return { ...DEFAULT_AUDIO_SETTINGS };
      return parseAudioSettings(localStorage.getItem(AUDIO_SETTINGS_KEY));
    } catch {
      return { ...DEFAULT_AUDIO_SETTINGS };
    }
  }

export function persistSettingsImpl_4_1(this: any): void {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(AUDIO_SETTINGS_KEY, serializeAudioSettings(this.settings));
      }
    } catch {
      // ignore storage quota / privacy restrictions
    }
  }

export function createWhiteNoiseBufferImpl_4_1(this: any, ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

export function createPinkNoiseBufferImpl_4_1(this: any, ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11));
      b6 = white * 0.115926;
    }
    return buffer;
  }

export function getSfxBusImpl_4_1(this: any): { ctx: AudioContext; bus: GainNode } | null {
    if (computeBusGain(this.settings.master, this.settings.sfx, this.settings.muted) <= 0.001) return null;
    const ctx = this.ensureContext();
    if (!ctx || !this.sfxGain) return null;
    return { ctx, bus: this.sfxGain };
  }

export function silenceAmbientImpl_4_1(this: any): void {
    if (!this.ctx || !this.ambientLoopsStarted) return;
    const now = this.ctx.currentTime;
    this.rainGainNode?.gain.setTargetAtTime(0.0001, now, 0.12);
    this.windGainNode?.gain.setTargetAtTime(0.0001, now, 0.12);
    this.waterGainNode?.gain.setTargetAtTime(0.0001, now, 0.12);
    this.lastRainGain = 0.0001;
    this.lastWindGain = 0.0001;
    this.lastWaterGain = 0.0001;
    this.silenceSound2Emitters();
  }

export function playAdvancementImpl_4_1(this: any): void {
    const out = this.getSfxBus();
    if (!out) return;
    if (this.playFlacOneShot('level_up', out.bus, 0.88, 0.015)) return;
    const now = out.ctx.currentTime;
    const notes: Array<[number, number, number]> = [
      [0.0, 392.0, 0.11],
      [0.0, 196.0, 0.06],
      [0.09, 493.88, 0.10],
      [0.18, 587.33, 0.11],
      [0.27, 783.99, 0.12],
    ];
    notes.forEach(([delay, freq, peak]) => {
      const t = now + delay;
      const osc = out.ctx.createOscillator();
      const overtone = out.ctx.createOscillator();
      const lpf = out.ctx.createBiquadFilter();
      const gain = out.ctx.createGain();
      osc.type = 'sine';
      overtone.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      overtone.frequency.setValueAtTime(freq * 2.0, t);
      lpf.type = 'lowpass';
      lpf.frequency.setValueAtTime(2100, t);
      lpf.frequency.exponentialRampToValueAtTime(900, t + 0.55);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(peak, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0004, t + 0.62);
      const ovGain = out.ctx.createGain();
      ovGain.gain.setValueAtTime(0.18, t);
      osc.connect(lpf);
      overtone.connect(ovGain).connect(lpf);
      lpf.connect(gain).connect(out.bus);
      osc.start(t);
      overtone.start(t);
      osc.stop(t + 0.65);
      overtone.stop(t + 0.65);
    });
  }

export function playItemDropImpl_4_1(this: any): void {
    const out = this.getSfxBus();
    if (!out) return;
    const now = out.ctx.currentTime;
    if (this.whiteNoiseBuffer) {
      const src = out.ctx.createBufferSource();
      src.buffer = this.whiteNoiseBuffer;
      const bp = out.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(this.jitter(1150, 0.12), now);
      bp.Q.value = 1.4;
      const ng = out.ctx.createGain();
      ng.gain.setValueAtTime(0.001, now);
      ng.gain.linearRampToValueAtTime(0.065, now + 0.012);
      ng.gain.exponentialRampToValueAtTime(0.0008, now + 0.085);
      src.connect(bp).connect(ng).connect(out.bus);
      src.start(now, Math.random() * 0.4);
      src.stop(now + 0.095);
    }
    const osc = out.ctx.createOscillator();
    const gain = out.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(this.jitter(250, 0.08), now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.075);
    gain.gain.setValueAtTime(0.065, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.085);
    osc.connect(gain).connect(out.bus);
    osc.start(now);
    osc.stop(now + 0.095);
  }

export function playAnvilClangImpl_4_1(this: any): void {
    const out = this.getSfxBus();
    if (!out) return;
    if (this.playFlacOneShot('anvil_clang', out.bus, 1.0, 0.05)) return;
    const now = out.ctx.currentTime;
    const partials = [462, 895, 1340, 2110];
    partials.forEach((f, idx) => {
      const osc = out.ctx.createOscillator();
      const gain = out.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(this.jitter(f, 0.03), now);
      gain.gain.setValueAtTime(0.14 / (idx + 1), now);
      gain.gain.exponentialRampToValueAtTime(0.0006, now + (idx === 0 ? 0.58 : 0.34));
      osc.connect(gain).connect(out.bus);
      osc.start(now);
      osc.stop(now + 0.62);
    });
  }

export function playBeaconActivateImpl_4_1(this: any): void {
    const out = this.getSfxBus();
    if (!out) return;
    if (this.playFlacOneShot('enchant', out.bus, 0.95, 0.03)) return;
    const now = out.ctx.currentTime;
    const chord = [220.0, 329.63, 440.0, 659.25];
    chord.forEach((f, idx) => {
      const t = now + idx * 0.055;
      const osc = out.ctx.createOscillator();
      const lpf = out.ctx.createBiquadFilter();
      const gain = out.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      lpf.type = 'lowpass';
      lpf.frequency.value = 1800;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.08, t + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.0005, t + 0.85);
      osc.connect(lpf).connect(gain).connect(out.bus);
      osc.start(t);
      osc.stop(t + 0.9);
    });
  }

export function playSpyglassClickImpl_4_1(this: any, zoomIn: boolean): void {
    const out = this.getSfxBus();
    if (!out) return;
    const now = out.ctx.currentTime;
    if (this.whiteNoiseBuffer) {
      const src = out.ctx.createBufferSource();
      src.buffer = this.whiteNoiseBuffer;
      const bp = out.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(zoomIn ? 1800 : 1400, now);
      bp.frequency.exponentialRampToValueAtTime(zoomIn ? 2600 : 950, now + 0.055);
      bp.Q.value = 3.2;
      const ng = out.ctx.createGain();
      ng.gain.setValueAtTime(0.075, now);
      ng.gain.exponentialRampToValueAtTime(0.0008, now + 0.06);
      src.connect(bp).connect(ng).connect(out.bus);
      src.start(now, Math.random() * 0.4);
      src.stop(now + 0.065);
    }
    const osc = out.ctx.createOscillator();
    const gain = out.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(zoomIn ? 480 : 620, now);
    osc.frequency.exponentialRampToValueAtTime(zoomIn ? 660 : 390, now + 0.045);
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.055);
    osc.connect(gain).connect(out.bus);
    osc.start(now);
    osc.stop(now + 0.06);
  }

export function playHorseNeighImpl_4_1(this: any): void {
    const out = this.getSfxBus();
    if (!out) return;
    const now = out.ctx.currentTime;
    const osc = out.ctx.createOscillator();
    const gain = out.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(540, now + 0.11);
    osc.frequency.exponentialRampToValueAtTime(245, now + 0.34);
    const filter = out.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 760;
    filter.Q.value = 2.8;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.085, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    osc.connect(filter).connect(gain).connect(out.bus);
    osc.start(now);
    osc.stop(now + 0.38);
  }

export function playCampfireSizzleImpl_4_1(this: any): void {
    const out = this.getSfxBus();
    if (!out || !this.whiteNoiseBuffer) return;
    if (this.playFlacOneShot('campfire_crackle', out.bus, 0.65, 0.08, 1.4)) return;
    const now = out.ctx.currentTime;
    const src = out.ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuffer;
    const filter = out.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 2800;
    const gain = out.ctx.createGain();
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    src.connect(filter).connect(gain).connect(out.bus);
    src.start(now, Math.random() * 0.4);
    src.stop(now + 0.26);
  }

export function playMinecartClickImpl_4_1(this: any): void {
    const out = this.getSfxBus();
    if (!out) return;
    const now = out.ctx.currentTime;
    if (this.whiteNoiseBuffer) {
      const src = out.ctx.createBufferSource();
      src.buffer = this.whiteNoiseBuffer;
      const bp = out.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = this.jitter(1180, 0.14);
      bp.Q.value = 2.6;
      const ng = out.ctx.createGain();
      ng.gain.setValueAtTime(0.055, now);
      ng.gain.exponentialRampToValueAtTime(0.0008, now + 0.042);
      src.connect(bp).connect(ng).connect(out.bus);
      src.start(now, Math.random() * 0.4);
      src.stop(now + 0.048);
    }
    const osc = out.ctx.createOscillator();
    const lpf = out.ctx.createBiquadFilter();
    const gain = out.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(this.jitter(220, 0.08), now);
    osc.frequency.exponentialRampToValueAtTime(115, now + 0.035);
    lpf.type = 'lowpass';
    lpf.frequency.value = 540;
    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.042);
    osc.connect(lpf).connect(gain).connect(out.bus);
    osc.start(now);
    osc.stop(now + 0.048);
  }

export function playPistonImpl_4_1(this: any, extending: boolean): void {
    if (!this.canFireSfx('piston', 65)) return;
    const out = this.getSfxBus();
    if (!out) return;
    const now = out.ctx.currentTime;
    if (this.whiteNoiseBuffer) {
      const src = out.ctx.createBufferSource();
      src.buffer = this.whiteNoiseBuffer;
      const bp = out.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(extending ? 420 : 620, now);
      bp.frequency.exponentialRampToValueAtTime(extending ? 760 : 320, now + 0.13);
      bp.Q.value = 1.6;
      const ng = out.ctx.createGain();
      ng.gain.setValueAtTime(0.12, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      src.connect(bp).connect(ng).connect(out.bus);
      src.start(now, Math.random() * 0.3);
      src.stop(now + 0.16);
    }
    const osc = out.ctx.createOscillator();
    const lpf = out.ctx.createBiquadFilter();
    const gain = out.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(extending ? 110 : 155, now);
    osc.frequency.exponentialRampToValueAtTime(extending ? 155 : 78, now + 0.12);
    lpf.type = 'lowpass';
    lpf.frequency.value = 380;
    gain.gain.setValueAtTime(0.13, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(lpf).connect(gain).connect(out.bus);
    osc.start(now);
    osc.stop(now + 0.16);
  }

export function playRedstoneClickImpl_4_1(this: any, high = true): void {
    if (!this.canFireSfx('redstone', 55)) return;
    const out = this.getSfxBus();
    if (!out) return;
    const now = out.ctx.currentTime;
    if (this.whiteNoiseBuffer) {
      const src = out.ctx.createBufferSource();
      src.buffer = this.whiteNoiseBuffer;
      const bp = out.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = high ? 1750 : 1280;
      bp.Q.value = 3.5;
      const ng = out.ctx.createGain();
      ng.gain.setValueAtTime(0.09, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
      src.connect(bp).connect(ng).connect(out.bus);
      src.start(now, Math.random() * 0.3);
      src.stop(now + 0.036);
    }
    const osc = out.ctx.createOscillator();
    const gain = out.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(high ? 460 : 340, now);
    osc.frequency.exponentialRampToValueAtTime(high ? 240 : 190, now + 0.028);
    gain.gain.setValueAtTime(0.075, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.034);
    osc.connect(gain).connect(out.bus);
    osc.start(now);
    osc.stop(now + 0.04);
  }

export function playSteamHissImpl_4_1(this: any): void {
    if (!this.canFireSfx('steam', 110)) return;
    const out = this.getSfxBus();
    if (!out || !this.whiteNoiseBuffer) return;
    const now = out.ctx.currentTime;
    const src = out.ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuffer;
    const filter = out.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 3400;
    filter.Q.value = 1.2;
    const gain = out.ctx.createGain();
    gain.gain.setValueAtTime(0.13, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    src.connect(filter).connect(gain).connect(out.bus);
    src.start(now, Math.random() * 0.4);
    src.stop(now + 0.38);
  }

export function startJukeboxTrackImpl_4_1(this: any, discId: BlockId): boolean {
    const info = getMusicDiscInfo(discId);
    if (!info) return false;
    this.ensureContext();
    this.jukeboxDisc = info;
    this.jukeboxStep = 0;
    this.jukeboxTimer = 0.05;
    return true;
  }

export function sfxOutImpl_4_1(this: any): { ctx: AudioContext; bus: GainNode } | null {
    if (this.muted || !this.ctx || !this.sfxGain) return null;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return { ctx: this.ctx, bus: this.sfxGain };
  }

export function duckMusicImpl_4_1(this: any, depth = 0.56, holdSec = 1.6): void {
    if (!this.sound2Enabled || !this.ctx || !this.musicDuckGain) return;
    const now = this.ctx.currentTime;
    const target = Math.max(0.22, Math.min(1, depth));
    this.musicDuckGain.gain.cancelScheduledValues(now);
    this.musicDuckGain.gain.setTargetAtTime(target, now, 0.045);
    this.musicDuckGain.gain.setTargetAtTime(1.0, now + holdSec, 0.55);
  }

export function createEmitterPannerImpl_4_1(this: any, ctx: AudioContext, refDist: number, maxDist: number): PannerNode | null {
    if (typeof ctx.createPanner !== 'function') return null;
    const panner = ctx.createPanner();
    panner.panningModel = 'HRTF';
    panner.distanceModel = 'inverse';
    panner.refDistance = refDist;
    panner.maxDistance = maxDist;
    panner.rolloffFactor = 1.2;
    return panner;
  }

export function setPannerPositionImpl_4_1(this: any, panner: PannerNode | null, x: number, y: number, z: number, now: number): void {
    if (!panner) return;
    if (typeof panner.positionX !== 'undefined') {
      panner.positionX.setTargetAtTime(x, now, 0.08);
      panner.positionY.setTargetAtTime(y, now, 0.08);
      panner.positionZ.setTargetAtTime(z, now, 0.08);
    } else if (typeof panner.setPosition === 'function') {
      panner.setPosition(x, y, z);
    }
  }

export function silenceSound2EmittersImpl_4_1(this: any): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.caveAmbienceGainNode?.gain.setTargetAtTime(0.0001, now, 0.14);
    this.campfireGainNode?.gain.setTargetAtTime(0.0001, now, 0.14);
    this.riverGainNode?.gain.setTargetAtTime(0.0001, now, 0.14);
    this.lastCaveAmbGain = 0.0001;
    this.lastCampfireGain = 0.0001;
    this.lastRiverGain = 0.0001;
  }

