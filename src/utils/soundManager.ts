import { clampVolume, loadPreferences } from './preferences';

export type SoundEffect =
  | 'click'
  | 'hit'
  | 'crit'
  | 'heal'
  | 'death'
  | 'command'
  | 'gacha'
  | 'gachaEpic'
  | 'synthesis'
  | 'victory'
  | 'defeat';

type AudioCtxCtor = typeof AudioContext;

const initialPrefs = loadPreferences();
let audioCtx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;
let muted = !initialPrefs.soundEnabled;
let masterVolume = initialPrefs.soundVolume; // 0-100
let unlockBound = false;

function getAudioContextCtor(): AudioCtxCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    AudioContext?: AudioCtxCtor;
    webkitAudioContext?: AudioCtxCtor;
  };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

function getContext(): AudioContext | null {
  if (audioCtx) return audioCtx;
  const Ctor = getAudioContextCtor();
  if (!Ctor) return null;
  try {
    audioCtx = new Ctor();
  } catch {
    return null;
  }
  return audioCtx;
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) {
    return noiseBuffer;
  }
  const length = Math.floor(ctx.sampleRate * 0.4);
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  noiseBuffer = buffer;
  return buffer;
}

function bindAutoplayUnlock() {
  if (unlockBound || typeof window === 'undefined') return;
  unlockBound = true;

  const unlock = () => {
    const ctx = getContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    window.removeEventListener('pointerdown', unlock, true);
    window.removeEventListener('keydown', unlock, true);
  };

  window.addEventListener('pointerdown', unlock, { capture: true, passive: true });
  window.addEventListener('keydown', unlock, { capture: true, passive: true });
}

function playTone(
  ctx: AudioContext,
  opts: {
    type: OscillatorType;
    freqStart: number;
    freqEnd?: number;
    startTime: number;
    duration: number;
    gain: number;
    attack?: number;
  },
) {
  const osc = ctx.createOscillator();
  const gainNode = ctx.createGain();
  const { type, freqStart, freqEnd = freqStart, startTime, duration, gain, attack = 0.008 } = opts;

  osc.type = type;
  osc.frequency.setValueAtTime(freqStart, startTime);
  if (freqEnd !== freqStart) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), startTime + duration);
  }

  const scaledGain = Math.max(0.0001, gain * (masterVolume / 100));
  gainNode.gain.setValueAtTime(0.0001, startTime);
  gainNode.gain.linearRampToValueAtTime(scaledGain, startTime + Math.min(attack, duration * 0.3));
  gainNode.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

  osc.connect(gainNode);
  gainNode.connect(ctx.destination);

  osc.start(startTime);
  osc.stop(startTime + duration + 0.02);
}

function playNoise(
  ctx: AudioContext,
  opts: {
    startTime: number;
    duration: number;
    gain: number;
    filterType: BiquadFilterType;
    filterFreqStart: number;
    filterFreqEnd?: number;
    q?: number;
  },
) {
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);

  const filter = ctx.createBiquadFilter();
  filter.type = opts.filterType;
  filter.Q.setValueAtTime(opts.q ?? 1.2, opts.startTime);
  filter.frequency.setValueAtTime(opts.filterFreqStart, opts.startTime);
  if (opts.filterFreqEnd && opts.filterFreqEnd !== opts.filterFreqStart) {
    filter.frequency.exponentialRampToValueAtTime(
      Math.max(40, opts.filterFreqEnd),
      opts.startTime + opts.duration,
    );
  }

  const scaledGain = Math.max(0.0001, opts.gain * (masterVolume / 100));
  const gainNode = ctx.createGain();
  gainNode.gain.setValueAtTime(0.0001, opts.startTime);
  gainNode.gain.linearRampToValueAtTime(scaledGain, opts.startTime + 0.006);
  gainNode.gain.exponentialRampToValueAtTime(0.0001, opts.startTime + opts.duration);

  src.connect(filter);
  filter.connect(gainNode);
  gainNode.connect(ctx.destination);

  src.start(opts.startTime);
  src.stop(opts.startTime + opts.duration + 0.02);
}

function synthEffect(ctx: AudioContext, sfx: SoundEffect) {
  const t = ctx.currentTime;

  switch (sfx) {
    case 'click': {
      playTone(ctx, {
        type: 'triangle',
        freqStart: 560,
        freqEnd: 720,
        startTime: t,
        duration: 0.045,
        gain: 0.14,
      });
      break;
    }

    case 'hit': {
      // Short dark-fantasy thud + blade slash
      playTone(ctx, {
        type: 'triangle',
        freqStart: 165,
        freqEnd: 58,
        startTime: t,
        duration: 0.11,
        gain: 0.28,
      });
      playNoise(ctx, {
        startTime: t,
        duration: 0.08,
        gain: 0.18,
        filterType: 'bandpass',
        filterFreqStart: 1600,
        filterFreqEnd: 420,
        q: 1.4,
      });
      break;
    }

    case 'crit': {
      // Sharper impact + metallic high chime
      playTone(ctx, {
        type: 'sawtooth',
        freqStart: 220,
        freqEnd: 68,
        startTime: t,
        duration: 0.14,
        gain: 0.26,
      });
      playNoise(ctx, {
        startTime: t,
        duration: 0.11,
        gain: 0.22,
        filterType: 'highpass',
        filterFreqStart: 2400,
        filterFreqEnd: 900,
        q: 1.8,
      });
      playTone(ctx, {
        type: 'sine',
        freqStart: 1320,
        freqEnd: 1760,
        startTime: t + 0.02,
        duration: 0.18,
        gain: 0.2,
      });
      playTone(ctx, {
        type: 'triangle',
        freqStart: 1980,
        freqEnd: 1580,
        startTime: t + 0.03,
        duration: 0.2,
        gain: 0.12,
      });
      break;
    }

    case 'heal': {
      // Gentle rising chime (C5 -> E5 -> G5)
      const notes = [523.25, 659.25, 783.99];
      notes.forEach((freq, idx) => {
        playTone(ctx, {
          type: 'sine',
          freqStart: freq,
          startTime: t + idx * 0.055,
          duration: 0.22,
          gain: 0.16,
          attack: 0.015,
        });
      });
      break;
    }

    case 'death': {
      // Low ominous permadeath boom
      playTone(ctx, {
        type: 'sine',
        freqStart: 115,
        freqEnd: 36,
        startTime: t,
        duration: 0.48,
        gain: 0.34,
        attack: 0.01,
      });
      playTone(ctx, {
        type: 'sawtooth',
        freqStart: 88,
        freqEnd: 42,
        startTime: t + 0.02,
        duration: 0.38,
        gain: 0.14,
      });
      playNoise(ctx, {
        startTime: t,
        duration: 0.28,
        gain: 0.16,
        filterType: 'lowpass',
        filterFreqStart: 360,
        filterFreqEnd: 90,
      });
      break;
    }

    case 'command': {
      // Crisp tactical horn / steel signal
      playTone(ctx, {
        type: 'triangle',
        freqStart: 330,
        freqEnd: 440,
        startTime: t,
        duration: 0.11,
        gain: 0.24,
      });
      playTone(ctx, {
        type: 'sine',
        freqStart: 495,
        freqEnd: 660,
        startTime: t + 0.05,
        duration: 0.14,
        gain: 0.18,
      });
      break;
    }

    case 'gacha': {
      // Mystical summoning shimmer
      const notes = [392.0, 493.88, 587.33];
      notes.forEach((freq, idx) => {
        playTone(ctx, {
          type: 'triangle',
          freqStart: freq,
          startTime: t + idx * 0.06,
          duration: 0.22,
          gain: 0.18,
        });
      });
      break;
    }

    case 'gachaEpic': {
      // Short triumphant fanfare for 3★ Epic pull (D5 -> F#5 -> A5 -> D6)
      const notes = [587.33, 739.99, 880.0, 1174.66];
      notes.forEach((freq, idx) => {
        playTone(ctx, {
          type: 'triangle',
          freqStart: freq,
          startTime: t + idx * 0.075,
          duration: idx === notes.length - 1 ? 0.42 : 0.2,
          gain: idx === notes.length - 1 ? 0.26 : 0.2,
        });
        playTone(ctx, {
          type: 'sine',
          freqStart: freq * 2,
          startTime: t + idx * 0.075,
          duration: 0.18,
          gain: 0.07,
        });
      });
      break;
    }

    case 'synthesis': {
      // Forge chime + ascending harmonic swell
      playTone(ctx, {
        type: 'sawtooth',
        freqStart: 246.94,
        freqEnd: 493.88,
        startTime: t,
        duration: 0.22,
        gain: 0.15,
      });
      playTone(ctx, {
        type: 'triangle',
        freqStart: 523.25,
        startTime: t + 0.1,
        duration: 0.24,
        gain: 0.22,
      });
      playTone(ctx, {
        type: 'sine',
        freqStart: 783.99,
        startTime: t + 0.17,
        duration: 0.3,
        gain: 0.2,
      });
      break;
    }

    case 'victory': {
      // Dark-fantasy triumphant chord arpeggio (D4 -> A4 -> D5 -> F#5)
      const notes = [293.66, 440.0, 587.33, 739.99];
      notes.forEach((freq, idx) => {
        playTone(ctx, {
          type: 'triangle',
          freqStart: freq,
          startTime: t + idx * 0.085,
          duration: 0.45,
          gain: 0.22,
          attack: 0.012,
        });
      });
      break;
    }

    case 'defeat': {
      // Heavy descending minor cadence (D4 -> C4 -> Bb3 -> A3)
      const notes = [293.66, 261.63, 233.08, 196.0];
      notes.forEach((freq, idx) => {
        playTone(ctx, {
          type: 'sawtooth',
          freqStart: freq,
          freqEnd: freq * 0.96,
          startTime: t + idx * 0.12,
          duration: idx === notes.length - 1 ? 0.5 : 0.24,
          gain: 0.16,
          attack: 0.015,
        });
      });
      break;
    }
  }
}

bindAutoplayUnlock();

export const soundManager = {
  unlock() {
    const ctx = getContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  },
  setMuted(isMuted: boolean) {
    muted = isMuted;
  },
  isMuted(): boolean {
    return muted;
  },
  setVolume(volumePercent: number) {
    masterVolume = clampVolume(volumePercent);
  },
  getVolume(): number {
    return masterVolume;
  },
  play(sfx: SoundEffect) {
    if (muted || masterVolume <= 0) return;
    const ctx = getContext();
    if (!ctx) return;
    try {
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      synthEffect(ctx, sfx);
    } catch {
      // ignore autoplay or headless environment errors
    }
  },
};
