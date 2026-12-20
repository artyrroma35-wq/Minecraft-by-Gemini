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

export function playMineTickImpl_2_1(this: any, material: SoundMaterial, progress = 0): void {
    if (!this.canFireSfx('mine', 45)) return;
    const out = this.getSfxBus();
    if (!out || !this.whiteNoiseBuffer) return;
    const { ctx, bus } = out;
    const pitchRise = 1 + Math.max(0, Math.min(1, progress)) * 0.22;

    const flacDigId: UltraFlacTrackSpec['id'] =
      material === 'stone' || material === 'glass'
        ? 'dig_stone'
        : material === 'wood'
          ? 'dig_wood'
          : material === 'leaves'
            ? 'dig_leaves'
            : material === 'sand' || material === 'snow'
              ? 'dig_gravel'
              : 'dig_dirt';
    if (this.playFlacOneShot(flacDigId, bus, 0.72, 0.08, 0.24, pitchRise)) {
      return;
    }

    const now = ctx.currentTime;
    // Tonal strike
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = material === 'stone' || material === 'glass' ? 'triangle' : 'square';
    const baseFreq =
      material === 'glass'
        ? 860
        : material === 'stone'
          ? 340
          : material === 'wood'
            ? 205
            : material === 'snow' || material === 'sand'
              ? 165
              : 145;
    osc.frequency.setValueAtTime(this.jitter(baseFreq * pitchRise, 0.1), now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.52 * pitchRise, now + 0.048);
    gain.gain.setValueAtTime(material === 'leaves' ? 0.025 : 0.058, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.054);
    osc.connect(gain).connect(bus);
    osc.start(now);
    osc.stop(now + 0.06);

    // Subtle grit/surface scrape
    const src = ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = this.jitter(
      material === 'leaves' || material === 'snow' ? 2100 : material === 'stone' ? 1250 : 840,
      0.14,
    );
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(material === 'leaves' ? 0.065 : 0.04, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    src.connect(filter).connect(nGain).connect(bus);
    src.start(now, Math.random() * 0.4);
    src.stop(now + 0.06);
  }

export function playBlockBreakImpl_2_1(this: any, material: SoundMaterial): void {
    if (!this.canFireSfx('break', 35)) return;
    const out = this.getSfxBus();
    if (!out || !this.whiteNoiseBuffer) return;
    const { ctx, bus } = out;
    const flacBreakId: UltraFlacTrackSpec['id'] =
      material === 'glass'
        ? 'break_glass'
        : material === 'stone'
          ? 'dig_stone'
          : material === 'wood'
            ? 'dig_wood'
            : material === 'leaves'
              ? 'dig_leaves'
              : material === 'sand' || material === 'snow'
                ? 'dig_gravel'
                : 'break_node';
    if (this.playFlacOneShot(flacBreakId, bus, 1.05, 0.1, 0.55, 0.94)) {
      return;
    }

    const now = ctx.currentTime;
    // Textured shatter / crunch noise burst
    const src = ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = material === 'leaves' ? 'highpass' : 'bandpass';
    filter.frequency.value = this.jitter(
      material === 'glass'
        ? 3100
        : material === 'snow' || material === 'sand'
          ? 1750
          : material === 'stone'
            ? 740
            : material === 'wood'
              ? 460
              : 1020,
      0.12,
    );
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.165, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    src.connect(filter).connect(nGain).connect(bus);
    src.start(now, Math.random() * 0.4);
    src.stop(now + 0.15);

    if (material === 'glass') {
      // Sparkling crystalline glass shards
      const freqs = [1820, 2340, 2890];
      freqs.forEach((f, idx) => {
        const t = now + idx * 0.025;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(this.jitter(f, 0.1), t);
        g.gain.setValueAtTime(0.075, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
        osc.connect(g).connect(bus);
        osc.start(t);
        osc.stop(t + 0.12);
      });
      return;
    }

    // Tactile low-mid break pop
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(this.jitter(material === 'stone' ? 225 : material === 'wood' ? 195 : 155, 0.1), now);
    osc.frequency.exponentialRampToValueAtTime(62, now + 0.11);
    gain.gain.setValueAtTime(0.125, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain).connect(bus);
    osc.start(now);
    osc.stop(now + 0.13);
  }

export function playBlockPlaceImpl_2_1(this: any, material: SoundMaterial): void {
    const out = this.getSfxBus();
    if (!out || !this.whiteNoiseBuffer) return;
    const { ctx, bus } = out;
    const flacPlaceId: UltraFlacTrackSpec['id'] =
      material === 'stone' || material === 'glass'
        ? 'place_stone'
        : 'place_block';
    if (this.playFlacOneShot(flacPlaceId, bus, 0.96, 0.09, 0.38, material === 'wood' ? 1.06 : 0.98)) {
      return;
    }

    const now = ctx.currentTime;
    // Grounded tonal thump
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = material === 'wood' ? 'triangle' : 'sine';
    const f =
      material === 'glass'
        ? 540
        : material === 'stone'
          ? 255
          : material === 'wood'
            ? 195
            : material === 'snow' || material === 'sand'
              ? 135
              : 155;
    osc.frequency.setValueAtTime(this.jitter(f, 0.08), now);
    osc.frequency.exponentialRampToValueAtTime(f * 0.54, now + 0.085);
    gain.gain.setValueAtTime(0.145, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    osc.connect(gain).connect(bus);
    osc.start(now);
    osc.stop(now + 0.1);

    // Subtle material contact snap
    const src = ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = material === 'stone' ? 1150 : material === 'wood' ? 680 : 1450;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.055, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    src.connect(filter).connect(nGain).connect(bus);
    src.start(now, Math.random() * 0.3);
    src.stop(now + 0.06);
  }

export function playPickupImpl_2_1(this: any): void {
    if (!this.canFireSfx('pickup', 40)) return;
    const out = this.getSfxBus();
    if (!out) return;
    const { ctx, bus } = out;
    if (this.playFlacOneShot('pickup', bus, 0.95, 0.12, 0.35)) {
      return;
    }
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(this.jitter(520, 0.08), now);
    osc.frequency.exponentialRampToValueAtTime(1040, now + 0.085);
    gain.gain.setValueAtTime(0.085, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(gain).connect(bus);
    osc.start(now);
    osc.stop(now + 0.11);
  }

export function playSwingImpl_2_1(this: any): void {
    const out = this.getSfxBus();
    if (!out || !this.whiteNoiseBuffer) return;
    const { ctx, bus } = out;
    if (this.playFlacOneShot('bow_shoot', bus, 0.4, 0.12, 0.2, 1.35)) {
      return;
    }
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(320, now + 0.07);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.05, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    src.connect(filter).connect(gain).connect(bus);
    src.start(now, Math.random() * 0.3);
    src.stop(now + 0.085);
  }

export function playHurtImpl_2_1(this: any): void {
    const out = this.getSfxBus();
    if (!out) return;
    const { ctx, bus } = out;
    if (this.playFlacOneShot('hurt', bus, 1.0, 0.1, 0.45)) {
      return;
    }
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(175, now);
    osc.frequency.exponentialRampToValueAtTime(78, now + 0.16);
    gain.gain.setValueAtTime(0.15, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(gain).connect(bus);
    osc.start(now);
    osc.stop(now + 0.19);
  }

export function playEatImpl_2_1(this: any): void {
    const out = this.getSfxBus();
    if (!out || !this.whiteNoiseBuffer) return;
    const { ctx, bus } = out;
    if (this.playFlacOneShot('eat', bus, 1.0, 0.1, 0.65)) {
      return;
    }
    const now = ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const t = now + i * 0.08;
      const src = ctx.createBufferSource();
      src.buffer = this.whiteNoiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = this.jitter(1400, 0.2);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.09, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
      src.connect(filter).connect(gain).connect(bus);
      src.start(t, Math.random() * 0.3);
      src.stop(t + 0.065);
    }
  }

export function playExplosionImpl_2_1(this: any): void {
    if (!this.canFireSfx('explosion', 75)) return;
    const out = this.getSfxBus();
    if (!out || !this.whiteNoiseBuffer) return;
    this.duckMusic(0.45, 2.2);
    const { ctx, bus } = out;
    const playedBlast = this.playFlacOneShot('tnt_explode', bus, 1.05, 0.08, 2.0);
    if (playedBlast) {
      this.playFlacOneShot('thunder_boom', bus, 0.45, 0.12, 2.2);
      return;
    }
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, now);
    filter.frequency.exponentialRampToValueAtTime(60, now + 0.45);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    src.connect(filter).connect(gain).connect(bus);
    src.start(now);
    src.stop(now + 0.5);
  }

export function playCreeperHissImpl_2_1(this: any): void {
    const out = this.getSfxBus();
    if (!out || !this.whiteNoiseBuffer) return;
    const { ctx, bus } = out;
    if (this.playFlacOneShot('tnt_ignite', bus, 0.95, 0.06, 0.95)) {
      return;
    }
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 2400;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.01, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.35);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
    src.connect(filter).connect(gain).connect(bus);
    src.start(now);
    src.stop(now + 0.52);
  }

export function playBowShootImpl_2_1(this: any): void {
    const out = this.getSfxBus();
    if (!out) return;
    const { ctx, bus } = out;
    if (this.playFlacOneShot('bow_shoot', bus, 1.0, 0.08, 0.55)) {
      return;
    }
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(this.jitter(380, 0.08), now);
    osc.frequency.exponentialRampToValueAtTime(120, now + 0.14);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain).connect(bus);
    osc.start(now);
    osc.stop(now + 0.17);
  }

export function playDoorToggleImpl_2_1(this: any, opening: boolean): void {
    const out = this.getSfxBus();
    if (!out) return;
    const { ctx, bus } = out;
    if (this.playFlacOneShot(opening ? 'door_open' : 'door_close', bus, 1.0, 0.06, 0.5)) {
      return;
    }
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(opening ? 145 : 210, now);
    osc.frequency.exponentialRampToValueAtTime(opening ? 230 : 120, now + 0.11);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain).connect(bus);
    osc.start(now);
    osc.stop(now + 0.13);
  }

export function playChestOpenImpl_2_1(this: any): void {
    const out = this.getSfxBus();
    if (!out) return;
    const { ctx, bus } = out;
    if (this.playFlacOneShot('chest_open', bus, 1.0, 0.05, 0.75)) {
      return;
    }
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.065;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.09, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(gain).connect(bus);
      osc.start(t);
      osc.stop(t + 0.25);
    });
  }

export function updateEnvironmentImpl_2_1(this: any, dt: number, env: AmbientEnvironmentState): void {
    if (this.disposed || !this.ctx || this.ctx.state !== 'running') return;
    if (!this.ambientLoopsStarted) {
      this.startAmbientLoops();
    }

    const mix = computeAmbientMix(env);
    const now = this.ctx.currentTime;

    // Throttle continuous AudioParam automation to ~10Hz + epsilon-guard to eliminate redundant scheduling
    this.ambientParamAccum += dt;
    if (this.ambientParamAccum >= 0.1) {
      this.ambientParamAccum = 0;
      const ambBusActive = computeBusGain(this.settings.master, this.settings.ambient, this.settings.muted) > 0.002;
      if (ambBusActive) {
        if (this.rainGainNode && this.rainFilter) {
          const targetGain = Math.max(0.0001, mix.rainGain);
          if (Math.abs(targetGain - this.lastRainGain) > 0.004) {
            this.lastRainGain = targetGain;
            this.rainGainNode.gain.setTargetAtTime(targetGain, now, 0.22);
          }
          if (Math.abs(mix.rainFilterHz - this.lastRainHz) > 15) {
            this.lastRainHz = mix.rainFilterHz;
            this.rainFilter.frequency.setTargetAtTime(mix.rainFilterHz, now, 0.2);
          }
        }
        if (this.windGainNode && this.windFilter) {
          const swell = 0.85 + Math.sin(now * 0.42) * 0.2;
          const targetWindGain = Math.max(0.0001, mix.windGain * swell);
          const targetWindHz = mix.windFilterHz * (0.92 + Math.sin(now * 0.28) * 0.12);
          if (Math.abs(targetWindGain - this.lastWindGain) > 0.004) {
            this.lastWindGain = targetWindGain;
            this.windGainNode.gain.setTargetAtTime(targetWindGain, now, 0.28);
          }
          if (Math.abs(targetWindHz - this.lastWindHz) > 12) {
            this.lastWindHz = targetWindHz;
            this.windFilter.frequency.setTargetAtTime(targetWindHz, now, 0.25);
          }
        }
        if (this.waterGainNode) {
          const targetWater = Math.max(0.0001, mix.underwaterGain);
          if (Math.abs(targetWater - this.lastWaterGain) > 0.004) {
            this.lastWaterGain = targetWater;
            this.waterGainNode.gain.setTargetAtTime(targetWater, now, 0.14);
          }
        }
      }
    }

    // Periodic underwater bubbles
    if (env.underwater && computeBusGain(this.settings.master, this.settings.ambient, this.settings.muted) > 0.01) {
      this.bubbleTimer -= dt;
      if (this.bubbleTimer <= 0) {
        this.bubbleTimer = 1.2 + Math.random() * 1.8;
        this.playUnderwaterBubble();
      }
    }

    // Periodic biome wildlife (daytime birdsong or nighttime crickets)
    if (
      mix.wildlifeMode !== 'none' &&
      computeBusGain(this.settings.master, this.settings.ambient, this.settings.muted) > 0.01
    ) {
      this.wildlifeTimer -= dt;
      if (this.wildlifeTimer <= 0) {
        if (mix.wildlifeMode === 'birds') {
          this.wildlifeTimer = 4.5 + Math.random() * 6.5;
          this.playBirdChirp();
        } else {
          this.wildlifeTimer = 2.6 + Math.random() * 3.8;
          this.playCricketChirp();
        }
      }
    }

    // Play active Jukebox music disc or calm procedural exploration piano music
    if (this.jukeboxDisc) {
      this.stepJukebox(dt);
    } else {
      this.stepAmbientMusic(dt, env.isNight);
    }
  }

export function playBirdChirpImpl_2_1(this: any): void {
    if (!this.ctx || !this.ambientGain) return;
    if (this.playFlacOneShot('forest_birds', this.ambientGain, 0.78, 0.05, 5.2)) {
      this.wildlifeTimer = 11.5 + Math.random() * 8.0;
      return;
    }
    const now = this.ctx.currentTime;
    const base = 2400 + Math.random() * 950;
    const notes = Math.random() > 0.45 ? [base, base * 1.18, base * 1.06] : [base, base * 1.24];
    notes.forEach((freq, i) => {
      if (!this.ctx || !this.ambientGain) return;
      const t = now + i * 0.11;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.12, t + 0.08);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.022, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0002, t + 0.095);
      osc.connect(gain).connect(this.ambientGain);
      osc.start(t);
      osc.stop(t + 0.1);
    });
  }

export function playCricketChirpImpl_2_1(this: any): void {
    if (!this.ctx || !this.ambientGain) return;
    const now = this.ctx.currentTime;
    const freq = 4150 + Math.random() * 280;
    for (let i = 0; i < 3; i++) {
      const t = now + i * 0.055;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.011, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0002, t + 0.042);
      osc.connect(gain).connect(this.ambientGain);
      osc.start(t);
      osc.stop(t + 0.048);
    }
  }

export function playUnderwaterBubbleImpl_2_1(this: any): void {
    if (!this.ctx || !this.ambientGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    const startF = 240 + Math.random() * 180;
    osc.frequency.setValueAtTime(startF, now);
    osc.frequency.exponentialRampToValueAtTime(startF * 2.1, now + 0.12);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.032, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0002, now + 0.13);
    osc.connect(gain).connect(this.ambientGain);
    osc.start(now);
    osc.stop(now + 0.14);
  }

export function stepAmbientMusicImpl_2_1(this: any, dt: number, isNight: boolean): void {
    if (
      computeBusGain(this.settings.master, this.settings.music, this.settings.muted) <= 0.005 ||
      !this.ctx ||
      !this.musicGain ||
      this.ctx.state !== 'running'
    ) {
      return;
    }
    this.musicTimer -= dt;
    if (this.musicTimer > 0) return;

    // Prefer lossless 24-bit FLAC calm piano soundtrack (alternating calm_cube & ambient_piano)
    const musicCandidates: UltraFlacTrackSpec['id'][] =
      this.musicStep % 2 === 0 ? ['calm_cube', 'ambient_piano'] : ['ambient_piano', 'calm_cube'];
    const chosenMusicId = this.flacEnabled
      ? musicCandidates.find((id) => this.flacBuffers.has(id))
      : undefined;
    if (chosenMusicId) {
      const nowSec = this.ctx.currentTime;
      if (nowSec >= this.flacMusicBusyUntil) {
        const buf = this.flacBuffers.get(chosenMusicId)!;
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        src.playbackRate.setValueAtTime(isNight ? 0.95 : 1.0, nowSec);
        const g = this.ctx.createGain();
        g.gain.setValueAtTime(0.0001, nowSec);
        g.gain.linearRampToValueAtTime(0.36, nowSec + 1.4);
        src.connect(g).connect(this.musicGain);
        src.start(nowSec);
        this.flacMusicSource = src;
        this.musicStep++;
        this.flacMusicBusyUntil = nowSec + buf.duration + 6.0;
        this.musicTimer = buf.duration + 6.0 + Math.random() * 6.0;
        return;
      }
    }

    this.musicTimer = 2.8 + Math.random() * 2.7;
    const dayScale = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25];
    const nightScale = [220.0, 246.94, 261.63, 329.63, 392.0, 440.0, 493.88];
    const scale = isNight ? nightScale : dayScale;

    const now = this.ctx.currentTime;
    const rootIdx = (this.musicStep * 3 + Math.floor(Math.random() * 2)) % scale.length;
    this.musicStep++;
    const notes = [scale[rootIdx]];
    if (Math.random() > 0.35) {
      notes.push(scale[(rootIdx + 2) % scale.length]);
    }

    for (const freq of notes) {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      filter.type = 'lowpass';
      filter.frequency.value = 1100;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.055, now + 0.14);
      gain.gain.exponentialRampToValueAtTime(0.0004, now + 2.6);
      osc.connect(filter).connect(gain).connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 2.7);
    }
  }

export function stepJukeboxImpl_2_1(this: any, dt: number): void {
    const disc = this.jukeboxDisc;
    if (!disc || !this.ctx || !this.musicGain || this.ctx.state !== 'running') return;
    if (computeBusGain(this.settings.master, this.settings.music, this.settings.muted) <= 0.005) return;

    this.jukeboxTimer -= dt;
    if (this.jukeboxTimer > 0) return;

    const stepSec = 60 / disc.tempoBpm / 2; // eighth-note pulse
    this.jukeboxTimer = stepSec;
    const now = this.ctx.currentTime;

    const leadFreq = disc.melody[this.jukeboxStep % disc.melody.length];
    const bassFreq = disc.bass[this.jukeboxStep % disc.bass.length];
    this.jukeboxStep++;

    if (leadFreq > 0) {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();
      osc.type = disc.wave;
      osc.frequency.setValueAtTime(leadFreq, now);
      filter.type = 'lowpass';
      filter.frequency.value = disc.wave === 'sawtooth' ? 1450 : 1950;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.08, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0005, now + stepSec * 1.45);
      osc.connect(filter).connect(gain).connect(this.musicGain);
      osc.start(now);
      osc.stop(now + stepSec * 1.5);
    }

    if (bassFreq > 0) {
      const bOsc = this.ctx.createOscillator();
      const bGain = this.ctx.createGain();
      bOsc.type = 'triangle';
      bOsc.frequency.setValueAtTime(bassFreq, now);
      bGain.gain.setValueAtTime(0.0001, now);
      bGain.gain.linearRampToValueAtTime(0.075, now + 0.015);
      bGain.gain.exponentialRampToValueAtTime(0.0005, now + stepSec * 1.8);
      bOsc.connect(bGain).connect(this.musicGain);
      bOsc.start(now);
      bOsc.stop(now + stepSec * 1.85);
    }
  }

export function playEndermanTeleportImpl_2_1(this: any): void {
    const out = this.sfxOut();
    if (!out) return;
    const now = out.ctx.currentTime;
    if (this.whiteNoiseBuffer) {
      const src = out.ctx.createBufferSource();
      src.buffer = this.whiteNoiseBuffer;
      const bp = out.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(520, now);
      bp.frequency.exponentialRampToValueAtTime(1600, now + 0.16);
      bp.Q.value = 1.8;
      const ng = out.ctx.createGain();
      ng.gain.setValueAtTime(0.001, now);
      ng.gain.linearRampToValueAtTime(0.11, now + 0.03);
      ng.gain.exponentialRampToValueAtTime(0.0008, now + 0.22);
      src.connect(bp).connect(ng).connect(out.bus);
      src.start(now, Math.random() * 0.3);
      src.stop(now + 0.24);
    }
    const osc = out.ctx.createOscillator();
    const lpf = out.ctx.createBiquadFilter();
    const gain = out.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(115, now + 0.11);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.21);
    lpf.type = 'lowpass';
    lpf.frequency.value = 950;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.14, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.23);
    osc.connect(lpf).connect(gain).connect(out.bus);
    osc.start(now);
    osc.stop(now + 0.25);
  }

