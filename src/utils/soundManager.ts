import { Howl, Howler } from 'howler';

export type SoundEffect = 'click' | 'attack' | 'heal' | 'death' | 'command' | 'victory';

// Generates a tiny 8-bit PCM WAV data URI so Howler.js plays crisp UI SFX with zero external files.
function makeToneWav(freq: number, durationSec: number, type: 'sine' | 'square' | 'saw' = 'sine', freqEnd = freq): string {
  const sampleRate = 8000;
  const numSamples = Math.max(1, Math.floor(sampleRate * durationSec));
  const buffer = new Uint8Array(44 + numSamples);
  const view = new DataView(buffer.buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) buffer[offset + i] = s.charCodeAt(i);
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true); // 8-bit
  writeStr(36, 'data');
  view.setUint32(40, numSamples, true);

  let phase = 0;
  for (let i = 0; i < numSamples; i++) {
    const t = i / numSamples;
    const f = freq + (freqEnd - freq) * t;
    phase += (2 * Math.PI * f) / sampleRate;
    const env = Math.max(0, 1 - t);
    let wave = Math.sin(phase);
    if (type === 'square') wave = wave >= 0 ? 0.7 : -0.7;
    if (type === 'saw') wave = ((phase / Math.PI) % 2) - 1;
    const sample = Math.round(128 + wave * env * 60);
    buffer[44 + i] = Math.max(0, Math.min(255, sample));
  }

  let binary = '';
  for (let i = 0; i < buffer.length; i++) binary += String.fromCharCode(buffer[i]);
  return `data:audio/wav;base64,${btoa(binary)}`;
}

let sounds: Record<SoundEffect, Howl> | null = null;
let muted = false;

function ensureSounds(): Record<SoundEffect, Howl> | null {
  if (typeof window === 'undefined') return null;
  if (sounds) return sounds;
  try {
    sounds = {
      click: new Howl({ src: [makeToneWav(520, 0.05, 'sine', 640)], volume: 0.25 }),
      attack: new Howl({ src: [makeToneWav(210, 0.11, 'saw', 90)], volume: 0.3 }),
      heal: new Howl({ src: [makeToneWav(440, 0.18, 'sine', 780)], volume: 0.28 }),
      command: new Howl({ src: [makeToneWav(380, 0.14, 'square', 570)], volume: 0.25 }),
      death: new Howl({ src: [makeToneWav(180, 0.38, 'saw', 55)], volume: 0.4 }),
      victory: new Howl({ src: [makeToneWav(523, 0.28, 'sine', 784)], volume: 0.35 }),
    };
  } catch {
    return null;
  }
  return sounds;
}

export const soundManager = {
  setMuted(isMuted: boolean) {
    muted = isMuted;
    try {
      Howler.mute(isMuted);
    } catch {
      // ignore in headless test environments
    }
  },
  play(sfx: SoundEffect) {
    if (muted) return;
    const bank = ensureSounds();
    if (!bank) return;
    try {
      bank[sfx].play();
    } catch {
      // ignore autoplay blocks
    }
  },
};
