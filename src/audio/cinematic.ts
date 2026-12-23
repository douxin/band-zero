import type { InstrumentId } from '../shared/instruments';
import { midiToFrequency } from '../shared/musicTheory';

// Deterministic noise, integrated pitch sweeps and damped partials. The envelope
// follows the written duration, so the swell lands on the cut even after a seek.
export function renderEffect(id: InstrumentId, midi: number, seconds: number, rate = 24000) {
  const frames = Math.ceil(seconds * rate);
  const data = new Float32Array(frames);
  const f = midiToFrequency(midi);
  const tau = Math.PI * 2;
  let seed = 7361 + midi, phase = 0, low = 0, prev = 0;
  const sin = Math.sin, exp = Math.exp;
  for (let i = 0; i < frames; i++) {
    const t = i / rate, u = i / frames, v = 1 - u, p = tau * t * f;
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const noise = seed / 2147483648 - 1;
    const sweep = id === 'whoosh' ? sin(Math.PI * u) ** 3 : u ** 2;
    low += Math.min(.98, .012 + sweep * f / 440) * (noise - low);
    const hiss = noise - prev;
    prev = noise;
    let x = 0;
    switch (id) {
      case 'cinematic-boom':
        x = (sin(p * .55 + 16 * (1 - exp(-35*t))) + .25*sin(p*1.11)) * exp(-3*u) + noise*.28*exp(-35*t);
        break;
      case 'sub-drop':
        phase += tau * f * 2 ** (-2.4*u) / rate;
        x = (sin(phase) + .12*sin(phase*2)) * v ** .6;
        break;
      case 'riser': case 'downer': {
        const a = id === 'riser' ? u : v;
        phase += tau * f * 2 ** (3*a-2) / rate;
        x = (.55*sin(phase) + .26*sin(phase*1.007) + .38*noise) * a ** 1.6;
        break;
      }
      case 'whoosh':
        x = (low*1.7 + .15*sin(p*(1-.34*u))) * sweep;
        break;
      case 'impact':
        x = noise*exp(-24*t) + .85*sin(p*.85 + 12*(1-exp(-58*t)))*exp(-6*u);
        break;
      case 'drone':
        x = (.5*sin(p) + .28*sin(1.007*p) + .32*sin(1.501*p) + .14*sin(p*2.01)) * sin(Math.PI*u) ** .55;
        break;
      case 'braam':
        phase += tau*f*(.95+.05*exp(-5*t)) / rate;
        x = Math.tanh(2*sin(phase)+sin(2*phase)+.7*sin(3.011*phase)) * (1-exp(-19*t)) * v ** .6;
        break;
      case 'metallic-hit':
        x = (.38*sin(p) + .36*sin(p*2.73)+.24*sin(p*4.19)+.14*sin(p*6.7))*exp(-4*u)+noise*.7*exp(-80*t);
        break;
      case 'heartbeat': {
        const second = Math.min(.23, seconds*.38);
        const dt = t >= second ? t-second : t;
        x = sin(dt*tau*f*(t >= second ? .91 : .71))*exp(-25*dt)*(t >= second ? .68 : 1);
        break;
      }
      case 'noise-sweep': x = low * (1.9 - u) * sin(Math.PI*u) ** .55; break;
      case 'reverse-piano': {
        const q = tau*f*(seconds-t);
        x = (.59*sin(q)+.27*sin(q*2.002)+.15*sin(q*3.012)+.12*sin(q*4.02)*exp(-10*v))*exp(-4*v);
        break;
      }
      case 'reverse-cymbal':
        x = (hiss*.49 + .15*sin(p*5.43)+.09*sin(p*8.12)+.15*noise)*u**2.5;
        break;
    }
    data[i] = .51 * x * Math.min(1,t/.003,(seconds-t)/.012);
  }
  return data;
}
