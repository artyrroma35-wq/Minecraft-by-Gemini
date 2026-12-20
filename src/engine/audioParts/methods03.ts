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

export function playEndermanScreamImpl_3_1(this: any): void {
    const out = this.sfxOut();
    if (!out) return;
    const now = out.ctx.currentTime;
    const osc1 = out.ctx.createOscillator();
    const osc2 = out.ctx.createOscillator();
    const filter = out.ctx.createBiquadFilter();
    const gain = out.ctx.createGain();
    osc1.type = 'sawtooth';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(145, now);
    osc1.frequency.exponentialRampToValueAtTime(340, now + 0.22);
    osc1.frequency.exponentialRampToValueAtTime(110, now + 0.62);
    osc2.frequency.setValueAtTime(153, now);
    osc2.frequency.exponentialRampToValueAtTime(358, now + 0.24);
    osc2.frequency.exponentialRampToValueAtTime(104, now + 0.62);
    filter.type = 'bandpass';
    filter.frequency.value = 640;
    filter.Q.value = 2.6;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.66);
    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain).connect(out.bus);
    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 0.68);
    osc2.stop(now + 0.68);
  }

export function playDragonRoarImpl_3_1(this: any): void {
    const out = this.sfxOut();
    if (!out) return;
    const now = out.ctx.currentTime;
    if (this.pinkNoiseBuffer) {
      const src = out.ctx.createBufferSource();
      src.buffer = this.pinkNoiseBuffer;
      const lp = out.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(480, now);
      lp.frequency.exponentialRampToValueAtTime(140, now + 0.95);
      const ng = out.ctx.createGain();
      ng.gain.setValueAtTime(0.001, now);
      ng.gain.linearRampToValueAtTime(0.22, now + 0.08);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 1.05);
      src.connect(lp).connect(ng).connect(out.bus);
      src.start(now);
      src.stop(now + 1.08);
    }
    const osc = out.ctx.createOscillator();
    const sub = out.ctx.createOscillator();
    const filter = out.ctx.createBiquadFilter();
    const gain = out.ctx.createGain();
    osc.type = 'sawtooth';
    sub.type = 'sine';
    osc.frequency.setValueAtTime(112, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.95);
    sub.frequency.setValueAtTime(58, now);
    sub.frequency.exponentialRampToValueAtTime(32, now + 0.95);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, now);
    filter.frequency.exponentialRampToValueAtTime(140, now + 0.95);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.2, now + 0.09);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.05);
    osc.connect(filter);
    sub.connect(filter);
    filter.connect(gain).connect(out.bus);
    osc.start(now);
    sub.start(now);
    osc.stop(now + 1.08);
    sub.stop(now + 1.08);
  }

export function playFireworkLaunchImpl_3_1(this: any): void {
    const out = this.sfxOut();
    if (!out || !this.whiteNoiseBuffer) return;
    const now = out.ctx.currentTime;
    const src = out.ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuffer;
    const filter = out.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(3400, now + 0.42);
    filter.Q.value = 1.6;
    const gain = out.ctx.createGain();
    gain.gain.setValueAtTime(0.01, now);
    gain.gain.linearRampToValueAtTime(0.16, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    src.connect(filter).connect(gain).connect(out.bus);
    src.start(now, Math.random() * 0.3);
    src.stop(now + 0.5);
  }

export function playFireworkBurstImpl_3_1(this: any): void {
    const out = this.sfxOut();
    if (!out || !this.whiteNoiseBuffer) return;
    const now = out.ctx.currentTime;
    const src = out.ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuffer;
    const filter = out.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2400, now);
    filter.frequency.exponentialRampToValueAtTime(280, now + 0.45);
    const gain = out.ctx.createGain();
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    src.connect(filter).connect(gain).connect(out.bus);
    src.start(now, Math.random() * 0.2);
    src.stop(now + 0.5);
  }

export function playEndPortalActivateImpl_3_1(this: any): void {
    const out = this.sfxOut();
    if (!out) return;
    if (this.playFlacOneShot('portal', out.bus, 1.0, 0.03)) return;
    const now = out.ctx.currentTime;
    const notes = [146.83, 220, 293.66, 440];
    notes.forEach((f, idx) => {
      const osc = out.ctx.createOscillator();
      const lpf = out.ctx.createBiquadFilter();
      const gain = out.ctx.createGain();
      osc.type = 'sine';
      const t = now + idx * 0.09;
      osc.frequency.setValueAtTime(f, t);
      lpf.type = 'lowpass';
      lpf.frequency.value = 1200;
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.12, t + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + 0.85);
      osc.connect(lpf).connect(gain).connect(out.bus);
      osc.start(t);
      osc.stop(t + 0.9);
    });
  }

export function playNoteBlockImpl_3_1(this: any, pitch: number, instrument: 'harp' | 'bass' | 'bell' | 'snare' = 'harp'): void {
    const out = this.sfxOut();
    if (!out) return;
    const now = out.ctx.currentTime;
    const clamped = Math.max(0, Math.min(24, pitch));
    const freq = 185 * Math.pow(2, clamped / 12) * (instrument === 'bass' ? 0.5 : instrument === 'bell' ? 2.0 : 1.0);
    const osc = out.ctx.createOscillator();
    const lpf = out.ctx.createBiquadFilter();
    const gain = out.ctx.createGain();
    osc.type = instrument === 'bell' ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    lpf.type = 'lowpass';
    lpf.frequency.value = instrument === 'bell' ? 3200 : 1800;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.16, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + (instrument === 'bell' ? 0.72 : 0.42));
    osc.connect(lpf).connect(gain).connect(out.bus);
    osc.start(now);
    osc.stop(now + 0.75);
  }

export function playAmethystChimeImpl_3_1(this: any): void {
    const out = this.sfxOut();
    if (!out) return;
    if (this.playFlacOneShot('xp_orb', out.bus, 0.78, 0.08, 0.45, 1.08)) return;
    const now = out.ctx.currentTime;
    const freqs = [880.0, 1174.66, 1567.98];
    freqs.forEach((f, i) => {
      const osc = out.ctx.createOscillator();
      const gain = out.ctx.createGain();
      osc.type = 'sine';
      const t = now + i * 0.045;
      osc.frequency.setValueAtTime(this.jitter(f, 0.03), t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.075, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0004, t + 0.48);
      osc.connect(gain).connect(out.bus);
      osc.start(t);
      osc.stop(t + 0.5);
    });
  }

export function playSculkClickImpl_3_1(this: any): void {
    if (!this.canFireSfx('sculk', 140)) return;
    const out = this.sfxOut();
    if (!out) return;
    const now = out.ctx.currentTime;
    const osc = out.ctx.createOscillator();
    const lpf = out.ctx.createBiquadFilter();
    const gain = out.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.075);
    lpf.type = 'lowpass';
    lpf.frequency.value = 1100;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.09, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.12);
    osc.connect(lpf).connect(gain).connect(out.bus);
    osc.start(now);
    osc.stop(now + 0.14);
  }

export function playWardenSonicBoomImpl_3_1(this: any): void {
    const out = this.sfxOut();
    if (!out) return;
    this.duckMusic(0.42, 2.0);
    const now = out.ctx.currentTime;
    if (this.pinkNoiseBuffer) {
      const src = out.ctx.createBufferSource();
      src.buffer = this.pinkNoiseBuffer;
      const lp = out.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1200, now);
      lp.frequency.exponentialRampToValueAtTime(160, now + 0.65);
      const ng = out.ctx.createGain();
      ng.gain.setValueAtTime(0.24, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.68);
      src.connect(lp).connect(ng).connect(out.bus);
      src.start(now);
      src.stop(now + 0.72);
    }
    const osc = out.ctx.createOscillator();
    const sub = out.ctx.createOscillator();
    const lpf = out.ctx.createBiquadFilter();
    const gain = out.ctx.createGain();
    osc.type = 'triangle';
    sub.type = 'sine';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(58, now + 0.58);
    sub.frequency.setValueAtTime(98, now);
    sub.frequency.exponentialRampToValueAtTime(30, now + 0.65);
    lpf.type = 'lowpass';
    lpf.frequency.value = 620;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.25, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.68);
    osc.connect(lpf);
    sub.connect(lpf);
    lpf.connect(gain).connect(out.bus);
    osc.start(now);
    sub.start(now);
    osc.stop(now + 0.72);
    sub.stop(now + 0.72);
  }

export function playTotemResurrectImpl_3_1(this: any): void {
    const out = this.sfxOut();
    if (!out) return;
    if (this.playFlacOneShot('enchant', out.bus, 1.05, 0.02)) {
      this.playFlacOneShot('level_up', out.bus, 0.65, 0.02);
      return;
    }
    const now = out.ctx.currentTime;
    const notes = [392.0, 493.88, 587.33, 783.99];
    notes.forEach((f, idx) => {
      const osc = out.ctx.createOscillator();
      const lpf = out.ctx.createBiquadFilter();
      const gain = out.ctx.createGain();
      osc.type = 'sine';
      const t = now + idx * 0.06;
      osc.frequency.setValueAtTime(f, t);
      lpf.type = 'lowpass';
      lpf.frequency.value = 2000;
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.14, t + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0006, t + 0.72);
      osc.connect(lpf).connect(gain).connect(out.bus);
      osc.start(t);
      osc.stop(t + 0.76);
    });
  }

export function playTridentThrowImpl_3_1(this: any): void {
    const out = this.sfxOut();
    if (!out) return;
    const now = out.ctx.currentTime;
    if (this.whiteNoiseBuffer) {
      const src = out.ctx.createBufferSource();
      src.buffer = this.whiteNoiseBuffer;
      const bp = out.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1400, now);
      bp.frequency.exponentialRampToValueAtTime(520, now + 0.2);
      bp.Q.value = 1.6;
      const ng = out.ctx.createGain();
      ng.gain.setValueAtTime(0.12, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      src.connect(bp).connect(ng).connect(out.bus);
      src.start(now, Math.random() * 0.3);
      src.stop(now + 0.24);
    }
    const osc = out.ctx.createOscillator();
    const gain = out.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(480, now);
    osc.frequency.exponentialRampToValueAtTime(175, now + 0.2);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain).connect(out.bus);
    osc.start(now);
    osc.stop(now + 0.24);
  }

export function playLightningThunderImpl_3_1(this: any): void {
    const out = this.sfxOut();
    if (!out || !this.whiteNoiseBuffer) return;
    this.duckMusic(0.55, 2.2);
    if (this.playFlacOneShot('thunder_boom', out.bus, 1.0, 0.08)) return;
    const now = out.ctx.currentTime;
    const src = out.ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuffer;
    const filter = out.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(980, now);
    filter.frequency.exponentialRampToValueAtTime(95, now + 0.9);
    const gain = out.ctx.createGain();
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
    src.connect(filter).connect(gain).connect(out.bus);
    src.start(now);
    src.stop(now + 1.0);
  }

export function playRaidHornImpl_3_1(this: any): void {
    const out = this.sfxOut();
    if (!out) return;
    const now = out.ctx.currentTime;
    const osc = out.ctx.createOscillator();
    const osc2 = out.ctx.createOscillator();
    const filter = out.ctx.createBiquadFilter();
    const gain = out.ctx.createGain();
    osc.type = 'sawtooth';
    osc2.type = 'triangle';
    osc.frequency.setValueAtTime(146.83, now);
    osc.frequency.linearRampToValueAtTime(196.0, now + 0.28);
    osc.frequency.linearRampToValueAtTime(146.83, now + 1.05);
    osc2.frequency.setValueAtTime(220.0, now);
    osc2.frequency.linearRampToValueAtTime(293.66, now + 0.28);
    osc2.frequency.linearRampToValueAtTime(220.0, now + 1.05);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(480, now);
    filter.Q.value = 1.4;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.14);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.25);
    osc.connect(filter);
    osc2.connect(filter);
    filter.connect(gain).connect(out.bus);
    osc.start(now);
    osc2.start(now);
    osc.stop(now + 1.3);
    osc2.stop(now + 1.3);
  }

export function syncSound2DspBypassImpl_3_1(this: any): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.lfeSubShelf?.gain.setTargetAtTime(this.sound2Enabled ? 2.4 : 0, now, 0.08);
    this.masterLowShelf?.gain.setTargetAtTime(this.sound2Enabled ? 2.2 : 0, now, 0.08);
    this.masterPresence?.gain.setTargetAtTime(this.sound2Enabled ? 1.4 : 0, now, 0.08);
    this.masterAir?.gain.setTargetAtTime(this.sound2Enabled ? 1.2 : 0, now, 0.08);
    this.musicReverbSend?.gain.setTargetAtTime(this.sound2Enabled ? 0.14 : 0, now, 0.1);
    if (!this.sound2Enabled) {
      this.masterLpf?.frequency.setTargetAtTime(20000, now, 0.12);
      this.outdoorReverbGain?.gain.setTargetAtTime(0, now, 0.12);
      this.roomReverbGain?.gain.setTargetAtTime(0, now, 0.12);
      this.caveReverbGain?.gain.setTargetAtTime(0, now, 0.12);
      this.lastMasterLpfHz = 20000;
      this.lastOutdoorRev = 0;
      this.lastRoomRev = 0;
      this.lastCaveRev = 0;
    }
  }

export function syncSound2EmitterLoopsImpl_3_1(this: any): void {
    if (!this.sound2Enabled || !this.ctx || !this.ambientGain || !this.ambientLoopsStarted) return;
    const now = this.ctx.currentTime;

    // 1. Subterranean Cave / Dimension Ambience Bed (24-bit FLAC cave_ambience.flac)
    const caveBuf = this.flacEnabled ? this.flacBuffers.get('cave_ambience') : undefined;
    if (!this.caveAmbienceGainNode) {
      this.caveAmbienceGainNode = this.ctx.createGain();
      this.caveAmbienceGainNode.gain.setValueAtTime(0.0001, now);
      this.caveAmbienceGainNode.connect(this.ambientGain);
    }
    if (caveBuf && !this.caveAmbienceUsingFlac) {
      try {
        this.caveAmbienceSource?.stop();
        this.caveAmbienceSource?.disconnect();
      } catch {
        // ignore
      }
      const src = this.ctx.createBufferSource();
      src.buffer = caveBuf;
      src.loop = true;
      src.connect(this.caveAmbienceGainNode);
      src.start(now);
      this.caveAmbienceSource = src;
      this.caveAmbienceUsingFlac = true;
    }

    // 2. 3D HRTF Campfire Crackle Emitter (campfire_crackle.flac)
    const campfireBuf = this.flacEnabled ? this.flacBuffers.get('campfire_crackle') : undefined;
    if (campfireBuf && !this.campfireSource) {
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      const panner = this.createEmitterPanner(this.ctx, 1.8, 12);
      const src = this.ctx.createBufferSource();
      src.buffer = campfireBuf;
      src.loop = true;
      if (panner) {
        src.connect(gain).connect(panner).connect(this.ambientGain);
      } else {
        src.connect(gain).connect(this.ambientGain);
      }
      src.start(now);
      this.campfireSource = src;
      this.campfireGainNode = gain;
      this.campfirePanner = panner;
    }

    // 3. 3D HRTF River / Shoreline Water Emitter (river_water.flac)
    const riverBuf = this.flacEnabled ? this.flacBuffers.get('river_water') : undefined;
    if (riverBuf && !this.riverSource) {
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      const panner = this.createEmitterPanner(this.ctx, 2.2, 13);
      const src = this.ctx.createBufferSource();
      src.buffer = riverBuf;
      src.loop = true;
      if (panner) {
        src.connect(gain).connect(panner).connect(this.ambientGain);
      } else {
        src.connect(gain).connect(this.ambientGain);
      }
      src.start(now, 1.3);
      this.riverSource = src;
      this.riverGainNode = gain;
      this.riverPanner = panner;
    }
  }

export function stopSound2EmitterLoopsImpl_3_1(this: any): void {
    for (const node of [this.caveAmbienceSource, this.campfireSource, this.riverSource]) {
      try {
        node?.stop();
        node?.disconnect();
      } catch {
        // ignore
      }
    }
    this.caveAmbienceSource = null;
    this.caveAmbienceUsingFlac = false;
    this.campfireSource = null;
    this.riverSource = null;
  }

export function playCaveWaterDripImpl_3_1(this: any): void {
    const out = this.getSfxBus();
    if (!out) return;
    const now = out.ctx.currentTime;
    const osc = out.ctx.createOscillator();
    const gain = out.ctx.createGain();
    const baseFreq = this.jitter(1180, 0.25);
    osc.type = 'sine';
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.85, now + 0.055);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.055, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0004, now + 0.075);
    osc.connect(gain).connect(out.bus);
    osc.start(now);
    osc.stop(now + 0.085);
  }

export function playLavaBubblePopImpl_3_1(this: any): void {
    const out = this.getSfxBus();
    if (!out) return;
    const now = out.ctx.currentTime;
    const osc = out.ctx.createOscillator();
    const filter = out.ctx.createBiquadFilter();
    const gain = out.ctx.createGain();
    osc.type = 'triangle';
    const startFreq = this.jitter(95, 0.22);
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(startFreq * 2.9, now + 0.09);
    filter.type = 'lowpass';
    filter.frequency.value = 520;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.095, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.12);
    osc.connect(filter).connect(gain).connect(out.bus);
    osc.start(now);
    osc.stop(now + 0.13);
  }

export function disposeImpl_3_1(this: any): void {
    this.disposed = true;
    this.stopFlacLoops();
    this.stopSound2EmitterLoops();
    try {
      this.flacMusicSource?.stop();
      this.flacMusicSource?.disconnect();
    } catch {
      // ignore
    }
    try {
      this.rainSource?.stop();
      this.windSource?.stop();
      this.waterSource?.stop();
    } catch {
      // ignore if already stopped
    }
    this.rainSource?.disconnect();
    this.windSource?.disconnect();
    this.waterSource?.disconnect();
    this.ctx?.close().catch(() => {});
    this.ctx = null;
  }

