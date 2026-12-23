import { buildAstralChroniclePiece } from './astralChroniclePiece';
import { buildCocoonRebirthPiece } from './cocoonRebirthPiece';
import { buildRainbowPiece } from './rainbowPiece';
import { buildSecretPiece } from './secretPiece';

export interface DemoNoteEvent {
  /** Start time in seconds from start of piece */
  time: number;
  /** MIDI note 21..108 */
  midi: number;
  /** Hold duration in seconds */
  duration: number;
  /** Strike velocity 0.25..1.0 */
  velocity: number;
}

export interface DemoPedalEvent {
  time: number;
  down: boolean;
}

export interface DemoPiece {
  id: string;
  title: string;
  subtitle: string;
  notes: DemoNoteEvent[];
  sustain?: DemoPedalEvent[];
}

/**
 * Erik Satie — Gymnopédie No. 1 (opening bars, warm lyrical concert grand voicing)
 */
const gymnopedieNotes: DemoNoteEvent[] = [
  // Bar 1: Gmaj7
  { time: 0.0, midi: 43, duration: 1.9, velocity: 0.56 },
  { time: 0.72, midi: 54, duration: 1.25, velocity: 0.48 },
  { time: 0.72, midi: 59, duration: 1.25, velocity: 0.5 },
  { time: 0.72, midi: 62, duration: 1.25, velocity: 0.52 },
  // Bar 2: Dmaj7
  { time: 2.16, midi: 38, duration: 1.9, velocity: 0.54 },
  { time: 2.88, midi: 57, duration: 1.25, velocity: 0.48 },
  { time: 2.88, midi: 61, duration: 1.25, velocity: 0.49 },
  { time: 2.88, midi: 66, duration: 1.25, velocity: 0.52 },
  // Bar 3: Gmaj7 + melody
  { time: 4.32, midi: 43, duration: 1.9, velocity: 0.56 },
  { time: 5.04, midi: 54, duration: 1.25, velocity: 0.46 },
  { time: 5.04, midi: 59, duration: 1.25, velocity: 0.48 },
  { time: 5.04, midi: 62, duration: 1.25, velocity: 0.48 },
  { time: 5.04, midi: 66, duration: 0.68, velocity: 0.68 },
  { time: 5.76, midi: 69, duration: 0.68, velocity: 0.72 },
  // Bar 4: Dmaj7 + melody
  { time: 6.48, midi: 38, duration: 1.9, velocity: 0.54 },
  { time: 6.48, midi: 67, duration: 0.68, velocity: 0.7 },
  { time: 7.2, midi: 57, duration: 1.25, velocity: 0.46 },
  { time: 7.2, midi: 61, duration: 1.25, velocity: 0.46 },
  { time: 7.2, midi: 66, duration: 0.68, velocity: 0.68 },
  { time: 7.92, midi: 61, duration: 0.68, velocity: 0.65 },
  // Bar 5: Gmaj7 + melody
  { time: 8.64, midi: 43, duration: 1.9, velocity: 0.56 },
  { time: 8.64, midi: 59, duration: 0.68, velocity: 0.64 },
  { time: 9.36, midi: 54, duration: 1.25, velocity: 0.46 },
  { time: 9.36, midi: 61, duration: 0.68, velocity: 0.66 },
  { time: 10.08, midi: 62, duration: 0.68, velocity: 0.68 },
  // Bar 6: Dmaj7 resolving gently
  { time: 10.8, midi: 38, duration: 2.5, velocity: 0.54 },
  { time: 10.8, midi: 57, duration: 2.4, velocity: 0.66 },
  { time: 11.52, midi: 57, duration: 1.8, velocity: 0.44 },
  { time: 11.52, midi: 61, duration: 1.8, velocity: 0.46 },
  { time: 11.52, midi: 66, duration: 1.8, velocity: 0.52 },
];

/**
 * Claude Debussy — Clair de Lune (opening iconic Db major poetic chord descent)
 */
const clairDeLuneNotes: DemoNoteEvent[] = [
  // High gentle Db major thirds
  { time: 0.0, midi: 77, duration: 2.1, velocity: 0.56 },
  { time: 0.0, midi: 81, duration: 2.1, velocity: 0.6 },
  { time: 1.7, midi: 73, duration: 1.2, velocity: 0.54 },
  { time: 1.7, midi: 77, duration: 1.2, velocity: 0.58 },
  { time: 2.6, midi: 72, duration: 1.6, velocity: 0.55 },
  { time: 2.6, midi: 75, duration: 1.6, velocity: 0.58 },
  { time: 4.0, midi: 73, duration: 0.55, velocity: 0.56 },
  { time: 4.0, midi: 77, duration: 0.55, velocity: 0.6 },
  { time: 4.55, midi: 72, duration: 0.55, velocity: 0.54 },
  { time: 4.55, midi: 75, duration: 0.55, velocity: 0.58 },
  { time: 5.1, midi: 70, duration: 1.9, velocity: 0.55 },
  { time: 5.1, midi: 73, duration: 1.9, velocity: 0.58 },
  // Warm bass enters (Db2 + Ab2)
  { time: 6.7, midi: 37, duration: 3.4, velocity: 0.56 },
  { time: 6.7, midi: 44, duration: 3.4, velocity: 0.5 },
  { time: 7.0, midi: 68, duration: 1.5, velocity: 0.56 },
  { time: 7.0, midi: 72, duration: 1.5, velocity: 0.6 },
  { time: 8.35, midi: 65, duration: 1.6, velocity: 0.56 },
  { time: 8.35, midi: 68, duration: 1.6, velocity: 0.6 },
  { time: 9.8, midi: 61, duration: 2.6, velocity: 0.54 },
  { time: 9.8, midi: 65, duration: 2.6, velocity: 0.58 },
  { time: 9.8, midi: 68, duration: 2.6, velocity: 0.6 },
];

/**
 * Complete 88-Key Chromatic Sweep (A0 to C8) so users can hear & watch every single key!
 */
function buildFull88Sweep(): DemoNoteEvent[] {
  const notes: DemoNoteEvent[] = [];
  for (let midi = 21; midi <= 108; midi++) {
    notes.push({
      time: (midi - 21) * 0.085,
      midi,
      duration: 0.28,
      velocity: 0.72,
    });
  }
  // Resonant closing C major concert grand chord spanning bass to treble
  const finalTime = 88 * 0.085 + 0.35;
  for (const m of [36, 48, 55, 60, 64, 67, 72, 76, 84]) {
    notes.push({
      time: finalTime + (m - 36) * 0.008,
      midi: m,
      duration: 2.6,
      velocity: 0.74,
    });
  }
  return notes;
}

export const DEMO_PIECES: DemoPiece[] = [
  buildCocoonRebirthPiece(),
  buildAstralChroniclePiece(),
  buildSecretPiece(),
  buildRainbowPiece(),
  {
    id: 'gymnopedie',
    title: 'Gymnopédie No. 1',
    subtitle: 'Erik Satie',
    notes: gymnopedieNotes,
    sustain: [
      { time: 0.0, down: true },
      { time: 2.1, down: false },
      { time: 2.16, down: true },
      { time: 4.26, down: false },
      { time: 4.32, down: true },
      { time: 6.42, down: false },
      { time: 6.48, down: true },
      { time: 8.58, down: false },
      { time: 8.64, down: true },
      { time: 10.74, down: false },
      { time: 10.8, down: true },
      { time: 14.0, down: false },
    ],
  },
  {
    id: 'clair-de-lune',
    title: 'Clair de Lune',
    subtitle: 'Claude Debussy',
    notes: clairDeLuneNotes,
    sustain: [
      { time: 0.0, down: true },
      { time: 6.55, down: false },
      { time: 6.68, down: true },
      { time: 12.8, down: false },
    ],
  },
  {
    id: 'chromatic-88',
    title: '88 键全音域试音',
    subtitle: 'A0 — C8 Chromatic',
    notes: buildFull88Sweep(),
    sustain: [
      { time: 88 * 0.085 + 0.3, down: true },
      { time: 88 * 0.085 + 3.4, down: false },
    ],
  },
];
