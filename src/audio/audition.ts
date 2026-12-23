import type { DrumId, InstrumentSpec } from '../shared/instruments';
import type { NoteEvent, Score } from '../shared/schema';

// At 120 BPM a six-beat phrase leaves room for the engine's 1.4 s release tail.
export function auditionScore(spec: InstrumentSpec): Score {
  const { id, category, minMidi, maxMidi } = spec;
  const notes: NoteEvent[] = [];
  const note = (pitch: number, startBeat: number, durationBeats: number, velocity = .68) =>
    notes.push({ pitch, startBeat, durationBeats, velocity });
  const hit = (drum: DrumId, startBeat: number, velocity: number, durationBeats = .25) =>
    notes.push({ drum, startBeat, velocity, durationBeats });
  const root = Math.round((minMidi + maxMidi - 10) / 2);
  const phrase = (intervals: number[], lengths: number[], gate: number) => {
    let beat = 0;
    intervals.forEach((interval, i) => {
      const length = lengths[i % lengths.length];
      const duration = i === intervals.length - 1 ? length : length * gate;
      note(root + interval, beat, duration, [.65, .55, .71, .62, .78, .59, .66][i % 7]);
      beat += length;
    });
  };

  if (spec.engine === 'cinematic') {
    if (id === 'heartbeat') [0, 2, 4].forEach(b => note(40, b, 2));
    else note(root, 0, 6, .8);
  } else if (id === 'orchestral-snare') {
    hit('concert_snare', 0, .58, 4);
    notes[0].articulation = 'roll';
    hit('concert_snare', 4, .9, 2);
  } else if (spec.drumIds && spec.drumIds.length > 1 && spec.drumIds.length < 10) {
    const keys = spec.drumIds;
    for (let i = 0; i < 8; i++) hit(keys[i % keys.length], i * .83, i % 2 ? .57 : .8);
  } else if (id === 'maracas' || id === 'tambourine') {
    for (let i = 0; i < 12; i++) hit(spec.drumIds![0], i / 2, i % 2 ? .52 : .84, .5);
  } else if (spec.drumIds?.length === 1) {
    hit(spec.drumIds[0], 0, .48, 1.5);
    hit(spec.drumIds[0], 3, .88, 3);
  } else if (spec.isPercussion) {
    for (let i = 0; i < 10; i++) hit(i === 7 ? 'hihat_open' : 'hihat_closed', i / 2, i % 2 ? .36 : .56);
    for (const beat of [0, 1.5, 2.5, 4, 6]) hit('kick', beat, .85);
    for (const beat of [1, 3, 5]) hit(id === 'drum-kit' ? 'snare' : 'clap', beat, .76);
    hit('tom_high', 5.5, .65);
    hit('tom_low', 5.75, .74);
    hit('crash', 6, .66);
  } else if (['pipe-organ', 'choir', 'voice-oohs', 'slow-strings', 'tremolo-strings', 'strings-ensemble', 'synth-pad'].includes(id)) {
    const organ = id === 'pipe-organ';
    for (const pitch of [48, 55, 60, 65, 69]) note(pitch, 0, 2.85, .54);
    for (const pitch of [48, 55, 60, 64, 67]) note(pitch, 3, 3.3, .63);
    if (organ) note(36, 0, 6.3, .65);
  } else if (id === 'guzheng' || id === 'harp') {
    const scale = [48, 50, 52, 55, 57, 60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84];
    scale.forEach((pitch, i) => note(pitch, i * .115, 1.2, .38 + i * .023));
    [81, 79, 76, 72].forEach((pitch, i) => note(pitch, 2.4 + i * .7, 1.5, .72 - i * .04));
  } else if (id === 'taiko' || id === 'timpani') {
    phrase([0, 7, 0, 7, 7, 7, 7, 0], [1, .5, 1.5, .25, .25, .25, .25, 2], .94);
  } else if (category === 'bass' || id === 'synth-bass') {
    phrase([0, 0, 7, 10, 7, 3, 0], [1, .5, .5, 1, .5, 1, 1.5], .82);
  } else if (id === 'pipa' || id === 'pizzicato-strings') {
    phrase([0, 4, 7, 7, 7, 7, 9, 7, 4, 0], [1, .5, .25, .25, .25, .25, 1, .5, .5, 1.5], .66);
  } else if (id === 'guqin') {
    [38, 50, 57, 52].forEach((pitch, i) => note(pitch, [0, 2, 3, 4.5][i], 1.6, .62));
  } else if (category === 'keyboard' || category === 'plucked' || id === 'yangqin' || id === 'synth-arp') {
    const base = Math.max(minMidi, category === 'plucked' ? 43 : 48);
    [0, 7, 12, 16, 19, 23, 21, 16, 14, 19].forEach((n, i) =>
      note(base + n, i * .5, i === 9 ? 1.6 : 1.1, [.69, .51, .6, .58, .72][i % 5]));
  } else if (category === 'brass') {
    phrase([0, 0, 7, 5, 4, 7], [.75, .25, 1.5, 1, .5, 2], .88);
  } else if (category === 'percussion') {
    phrase([0, 4, 7, 9, 7, 4, 0], [1, .5, .5, 1, .5, 1, 1.5], .93);
  } else if (category === 'woodwind' || id === 'dizi' || id === 'suona') {
    phrase([0, 2, 4, 7, 9, 7, 4, 2], [.5, .25, .75, 1.5, .5, .5, .5, 1.5], .94);
  } else {
    phrase([0, 3, 7, 10, 8, 7], [1, .5, 1.5, 1, .5, 1.5], 1.04);
  }

  return {
    schemaVersion: 2, id: 'audition', meta: { title: spec.zhName, composer: 'Band Zero' },
    timing: { bpm: 120, timeSignature: { numerator: 4, denominator: 4 }, keySignature: 'C major' },
    tracks: [{ id, name: spec.zhName, instrument: id, notes: notes.sort((a, b) => a.startBeat - b.startBeat) }],
  };
}
