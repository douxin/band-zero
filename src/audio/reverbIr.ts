/**
 * Deterministic stereo concert hall / wooden studio impulse response generator.
 * Works with both real-time AudioContext and OfflineAudioContext.
 */
export function createStudioHallIR(ctx: BaseAudioContext): AudioBuffer {
  const duration = 2.0;
  const rate = ctx.sampleRate;
  const length = Math.floor(rate * duration);
  const ir = ctx.createBuffer(2, length, rate);

  const earlyReflections = [
    { ms: 4.1, ampL: 0.4, ampR: 0.34 },
    { ms: 7.8, ampL: 0.3, ampR: 0.36 },
    { ms: 12.6, ampL: 0.24, ampR: 0.2 },
    { ms: 19.2, ampL: 0.17, ampR: 0.21 },
    { ms: 27.4, ampL: 0.14, ampR: 0.13 },
    { ms: 36.8, ampL: 0.1, ampR: 0.11 },
  ];

  for (let ch = 0; ch < 2; ch++) {
    const data = ir.getChannelData(ch);
    let lp1 = 0;
    let lp2 = 0;
    let seed = ch === 0 ? 0x1a2b3c4d : 0x5e6f7a8b;
    const nextNoise = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return (seed / 4294967296) * 2 - 1;
    };

    for (let i = 0; i < length; i++) {
      const t = i / rate;
      const env = Math.exp(-t * 2.75) * (1 - Math.exp(-t * 48));
      const noise = nextNoise();
      const alpha = Math.max(0.08, 0.5 * Math.exp(-t * 1.15));
      lp1 = lp1 + alpha * (noise - lp1);
      lp2 = lp2 + alpha * (lp1 - lp2);
      data[i] = lp2 * env * 0.32;
    }

    for (const er of earlyReflections) {
      const idx = Math.floor((er.ms / 1000) * rate);
      const amp = ch === 0 ? er.ampL : er.ampR;
      if (idx + 3 < length) {
        data[idx] += amp * 0.48;
        data[idx + 1] += amp * 0.3;
        data[idx + 2] += amp * 0.14;
      }
    }
  }

  return ir;
}
