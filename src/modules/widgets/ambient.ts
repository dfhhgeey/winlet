import { tr } from '../../core/i18n';

//! Процедурный эмбиент-шум на Web Audio API (без внешних аудиофайлов, 0% CPU при выключении).

export type AmbientTrackId = 'rain' | 'white' | 'wind' | 'drone';

export function getAmbientTracks(): Array<{ id: AmbientTrackId; label: string }> {
  return [
    { id: 'rain', label: tr('Дождь', 'Rain') },
    { id: 'white', label: tr('Шум', 'White Noise') },
    { id: 'wind', label: tr('Ветер', 'Wind') },
    { id: 'drone', label: tr('Космос', 'Space') },
  ];
}

export const AMBIENT_TRACKS = getAmbientTracks();

interface RunningTrackNodes {
  stop: () => void;
}

function createNoiseBuffer(
  ctx: AudioContext,
  kind: 'white' | 'pink' | 'brown',
  seconds = 3,
): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);

  if (kind === 'white') {
    for (let i = 0; i < len; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  if (kind === 'pink') {
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < len; i += 1) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
      b6 = white * 0.115926;
    }
    return buffer;
  }

  // Brown noise (мягкий низкочастотный фон для ветра)
  let lastOut = 0;
  for (let i = 0; i < len; i += 1) {
    const white = Math.random() * 2 - 1;
    lastOut = (lastOut + 0.02 * white) / 1.02;
    data[i] = lastOut * 3.2;
  }
  return buffer;
}

export class AmbientSoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private activeNodes = new Map<AmbientTrackId, RunningTrackNodes>();

  private ensureContext(volumePct: number): AudioContext | null {
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(
        Math.max(0, Math.min(1, volumePct / 100)) * 0.42,
        this.ctx.currentTime,
        0.05,
      );
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    const ctx = new AudioCtx();
    const master = ctx.createGain();
    master.gain.value = Math.max(0, Math.min(1, volumePct / 100)) * 0.42;
    master.connect(ctx.destination);
    this.ctx = ctx;
    this.masterGain = master;
    return ctx;
  }

  private startTrack(id: AmbientTrackId, ctx: AudioContext, dest: GainNode): RunningTrackNodes {
    if (id === 'drone') {
      const trackGain = ctx.createGain();
      trackGain.gain.value = 0.24;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 420;
      trackGain.connect(lp);
      lp.connect(dest);

      const osc1 = ctx.createOscillator();
      osc1.type = 'sine';
      osc1.frequency.value = 110;
      const osc2 = ctx.createOscillator();
      osc2.type = 'triangle';
      osc2.frequency.value = 164.81;

      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 0.12;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 120;
      lfo.connect(lfoGain);
      lfoGain.connect(lp.frequency);

      osc1.connect(trackGain);
      osc2.connect(trackGain);
      osc1.start();
      osc2.start();
      lfo.start();

      return {
        stop: () => {
          try {
            osc1.stop();
            osc2.stop();
            lfo.stop();
            trackGain.disconnect();
          } catch {
            // Игнорируем повторную остановку
          }
        },
      };
    }

    const bufKind = id === 'wind' ? 'brown' : id === 'rain' ? 'pink' : 'white';
    const src = ctx.createBufferSource();
    src.buffer = createNoiseBuffer(ctx, bufKind, 4);
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    const trackGain = ctx.createGain();

    let lfo: OscillatorNode | null = null;

    if (id === 'rain') {
      filter.type = 'bandpass';
      filter.frequency.value = 1150;
      filter.Q.value = 0.55;
      trackGain.gain.value = 0.65;
    } else if (id === 'white') {
      filter.type = 'lowpass';
      filter.frequency.value = 1350;
      trackGain.gain.value = 0.28;
    } else {
      // wind
      filter.type = 'bandpass';
      filter.frequency.value = 320;
      filter.Q.value = 1.4;
      trackGain.gain.value = 0.55;

      lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 0.14;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 150;
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);
      lfo.start();
    }

    src.connect(filter);
    filter.connect(trackGain);
    trackGain.connect(dest);
    src.start();

    return {
      stop: () => {
        try {
          src.stop();
          lfo?.stop();
          trackGain.disconnect();
        } catch {
          // Игнорируем ошибки остановки
        }
      },
    };
  }

  /** Синхронизирует активные дорожки и освобождает AudioContext, когда всё выключено */
  sync(tracks: Set<AmbientTrackId>, volumePct: number): void {
    if (tracks.size === 0) {
      for (const node of this.activeNodes.values()) {
        node.stop();
      }
      this.activeNodes.clear();
      if (this.ctx) {
        const old = this.ctx;
        this.ctx = null;
        this.masterGain = null;
        void old.close().catch(() => {});
      }
      return;
    }

    const ctx = this.ensureContext(volumePct);
    const dest = this.masterGain;
    if (!ctx || !dest) return;

    for (const [id, node] of this.activeNodes.entries()) {
      if (!tracks.has(id)) {
        node.stop();
        this.activeNodes.delete(id);
      }
    }

    for (const id of tracks) {
      if (!this.activeNodes.has(id)) {
        this.activeNodes.set(id, this.startTrack(id, ctx, dest));
      }
    }
  }
}
