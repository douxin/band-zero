export const INSTRUMENT_IDS = [
  'grand-piano',
  'electric-piano',
  'acoustic-guitar',
  'electric-guitar',
  'electric-bass',
  'drum-kit',
  'strings-ensemble',
  'violin',
  'cello',
  'flute',
  'synth-pad',
  'synth-lead',
] as const;

export type InstrumentId = (typeof INSTRUMENT_IDS)[number];

export const DRUM_IDS = [
  'kick',
  'snare',
  'rimshot',
  'clap',
  'hihat_closed',
  'hihat_open',
  'tom_low',
  'tom_mid',
  'tom_high',
  'crash',
  'ride',
] as const;

export type DrumId = (typeof DRUM_IDS)[number];

export type InstrumentCategory = 'keyboard' | 'plucked' | 'bass' | 'percussion' | 'strings' | 'woodwind' | 'synth';

export type SynthEngineKind = 'piano-physical' | 'soundfont' | 'synth-pad' | 'synth-lead';

export interface InstrumentSpec {
  id: InstrumentId;
  name: string;
  zhName: string;
  category: InstrumentCategory;
  categoryLabel: string;
  isPercussion: boolean;
  supportsSustain: boolean;
  minMidi: number;
  maxMidi: number;
  rangeLabel: string;
  gmProgram: number;
  midiChannel?: number;
  engine: SynthEngineKind;
  color: string;
  accentBg: string;
  defaultMix: {
    volume: number;
    pan: number;
    reverbSend: number;
  };
  description: string;
}

export interface DrumPieceSpec {
  id: DrumId;
  name: string;
  zhName: string;
  shortLabel: string;
  midi: number;
  laneOrder: number;
  shape: 'circle' | 'diamond' | 'cross' | 'triangle';
  color: string;
}

export const INSTRUMENT_REGISTRY: readonly InstrumentSpec[] = [
  {
    id: 'grand-piano',
    name: 'Grand Piano',
    zhName: '音乐会三角钢琴',
    category: 'keyboard',
    categoryLabel: '键盘',
    isPercussion: false,
    supportsSustain: true,
    minMidi: 21,
    maxMidi: 108,
    rangeLabel: 'A0–C8',
    gmProgram: 0,
    engine: 'piano-physical',
    color: '#60a5fa',
    accentBg: 'rgba(96, 165, 250, 0.14)',
    defaultMix: { volume: 0.88, pan: 0, reverbSend: 0.24 },
    description: '88 键音乐会三角钢琴，支持延音踏板，适合独奏、主奏与和声支柱。',
  },
  {
    id: 'electric-piano',
    name: 'Electric Piano',
    zhName: '电钢琴 (Rhodes)',
    category: 'keyboard',
    categoryLabel: '键盘',
    isPercussion: false,
    supportsSustain: true,
    minMidi: 28,
    maxMidi: 100,
    rangeLabel: 'E1–E7',
    gmProgram: 4,
    engine: 'soundfont',
    color: '#a78bfa',
    accentBg: 'rgba(167, 139, 250, 0.14)',
    defaultMix: { volume: 0.84, pan: -0.15, reverbSend: 0.26 },
    description: '温暖钟铃质感的 Rhodes 电钢琴，适合 Pop / R&B / City Pop / Lo-Fi。',
  },
  {
    id: 'acoustic-guitar',
    name: 'Acoustic Guitar',
    zhName: '原声木吉他',
    category: 'plucked',
    categoryLabel: '弹拨',
    isPercussion: false,
    supportsSustain: false,
    minMidi: 40,
    maxMidi: 88,
    rangeLabel: 'E2–E6',
    gmProgram: 25,
    engine: 'soundfont',
    color: '#f59e0b',
    accentBg: 'rgba(245, 158, 11, 0.14)',
    defaultMix: { volume: 0.8, pan: 0.22, reverbSend: 0.2 },
    description: '钢弦原声木吉他，适合民谣/流行分解和弦与节奏扫弦。',
  },
  {
    id: 'electric-guitar',
    name: 'Electric Guitar',
    zhName: '电吉他',
    category: 'plucked',
    categoryLabel: '弹拨',
    isPercussion: false,
    supportsSustain: false,
    minMidi: 40,
    maxMidi: 88,
    rangeLabel: 'E2–E6',
    gmProgram: 27,
    engine: 'soundfont',
    color: '#fb7185',
    accentBg: 'rgba(251, 113, 133, 0.14)',
    defaultMix: { volume: 0.8, pan: -0.24, reverbSend: 0.22 },
    description: '清音/主音电吉他，适合流行摇滚切音、Funk 节奏与旋律 Solo。',
  },
  {
    id: 'electric-bass',
    name: 'Electric Bass',
    zhName: '电贝斯',
    category: 'bass',
    categoryLabel: '低音',
    isPercussion: false,
    supportsSustain: false,
    minMidi: 28,
    maxMidi: 67,
    rangeLabel: 'E1–G4',
    gmProgram: 33,
    engine: 'soundfont',
    color: '#34d399',
    accentBg: 'rgba(52, 211, 153, 0.14)',
    defaultMix: { volume: 0.86, pan: 0, reverbSend: 0.06 },
    description: '指弹电贝斯，负责乐队低音根音与 Groove 律动衔接。',
  },
  {
    id: 'drum-kit',
    name: 'Drum Kit',
    zhName: '原声爵士套鼓',
    category: 'percussion',
    categoryLabel: '打击乐',
    isPercussion: true,
    supportsSustain: false,
    minMidi: 35,
    maxMidi: 59,
    rangeLabel: '11 鼓件',
    gmProgram: 0,
    midiChannel: 9,
    engine: 'soundfont',
    color: '#f97316',
    accentBg: 'rgba(249, 115, 22, 0.14)',
    defaultMix: { volume: 0.9, pan: 0, reverbSend: 0.14 },
    description: '标准 11 鼓件原声套鼓（Kick / Snare / Hi-Hat / Toms / Cymbals）。',
  },
  {
    id: 'strings-ensemble',
    name: 'Strings Ensemble',
    zhName: '弦乐合奏',
    category: 'strings',
    categoryLabel: '管弦',
    isPercussion: false,
    supportsSustain: false,
    minMidi: 36,
    maxMidi: 96,
    rangeLabel: 'C2–C7',
    gmProgram: 48,
    engine: 'soundfont',
    color: '#f472b6',
    accentBg: 'rgba(244, 114, 182, 0.14)',
    defaultMix: { volume: 0.76, pan: 0.05, reverbSend: 0.36 },
    description: '丰满宏大的弦乐群，适合影视配乐、抒情铺底与副歌推升。',
  },
  {
    id: 'violin',
    name: 'Violin',
    zhName: '独奏小提琴',
    category: 'strings',
    categoryLabel: '管弦',
    isPercussion: false,
    supportsSustain: false,
    minMidi: 55,
    maxMidi: 100,
    rangeLabel: 'G3–E7',
    gmProgram: 40,
    engine: 'soundfont',
    color: '#c084fc',
    accentBg: 'rgba(192, 132, 252, 0.14)',
    defaultMix: { volume: 0.8, pan: -0.18, reverbSend: 0.32 },
    description: '富有歌唱性的独奏小提琴，适合抒情主旋律与华彩对位。',
  },
  {
    id: 'cello',
    name: 'Cello',
    zhName: '独奏大提琴',
    category: 'strings',
    categoryLabel: '管弦',
    isPercussion: false,
    supportsSustain: false,
    minMidi: 36,
    maxMidi: 81,
    rangeLabel: 'C2–A5',
    gmProgram: 42,
    engine: 'soundfont',
    color: '#fbbf24',
    accentBg: 'rgba(251, 191, 36, 0.14)',
    defaultMix: { volume: 0.82, pan: 0.18, reverbSend: 0.3 },
    description: '温暖深沉的独奏大提琴，适合中低音歌唱线条与室内乐低声部。',
  },
  {
    id: 'flute',
    name: 'Flute',
    zhName: '长笛',
    category: 'woodwind',
    categoryLabel: '木管',
    isPercussion: false,
    supportsSustain: false,
    minMidi: 60,
    maxMidi: 98,
    rangeLabel: 'C4–D7',
    gmProgram: 73,
    engine: 'soundfont',
    color: '#22d3ee',
    accentBg: 'rgba(34, 211, 238, 0.14)',
    defaultMix: { volume: 0.78, pan: 0.12, reverbSend: 0.3 },
    description: '清亮通透的长笛，适合高音空气感旋律、田园与影视点缀。',
  },
  {
    id: 'synth-pad',
    name: 'Synth Pad',
    zhName: '合成氛围垫音',
    category: 'synth',
    categoryLabel: '合成器',
    isPercussion: false,
    supportsSustain: true,
    minMidi: 36,
    maxMidi: 96,
    rangeLabel: 'C2–C7',
    gmProgram: 89,
    engine: 'synth-pad',
    color: '#818cf8',
    accentBg: 'rgba(129, 140, 248, 0.14)',
    defaultMix: { volume: 0.68, pan: 0, reverbSend: 0.42 },
    description: '宽广温暖的模拟立体声垫音，营造氛围空间感与现代和声层次。',
  },
  {
    id: 'synth-lead',
    name: 'Synth Lead',
    zhName: '合成主音',
    category: 'synth',
    categoryLabel: '合成器',
    isPercussion: false,
    supportsSustain: false,
    minMidi: 48,
    maxMidi: 96,
    rangeLabel: 'C3–C7',
    gmProgram: 81,
    engine: 'synth-lead',
    color: '#2dd4bf',
    accentBg: 'rgba(45, 212, 191, 0.14)',
    defaultMix: { volume: 0.76, pan: 0.08, reverbSend: 0.24 },
    description: '明亮有穿透力的模拟合成主音，适合电子/Synthwave Hook 与 Solo。',
  },
];

export const INSTRUMENT_BY_ID: ReadonlyMap<InstrumentId, InstrumentSpec> = new Map(
  INSTRUMENT_REGISTRY.map((spec) => [spec.id, spec])
);

export const DRUM_REGISTRY: readonly DrumPieceSpec[] = [
  { id: 'crash', name: 'Crash Cymbal', zhName: '吊镲', shortLabel: 'CR', midi: 49, laneOrder: 0, shape: 'cross', color: '#fde047' },
  { id: 'ride', name: 'Ride Cymbal', zhName: '叮叮镲', shortLabel: 'RD', midi: 51, laneOrder: 1, shape: 'cross', color: '#facc15' },
  { id: 'hihat_open', name: 'Open Hi-Hat', zhName: '开放踩镲', shortLabel: 'OH', midi: 46, laneOrder: 2, shape: 'triangle', color: '#fbbf24' },
  { id: 'hihat_closed', name: 'Closed Hi-Hat', zhName: '闭合踩镲', shortLabel: 'CH', midi: 42, laneOrder: 3, shape: 'cross', color: '#f59e0b' },
  { id: 'tom_high', name: 'High Tom', zhName: '高音嗵鼓', shortLabel: 'TH', midi: 50, laneOrder: 4, shape: 'circle', color: '#fb923c' },
  { id: 'tom_mid', name: 'Mid Tom', zhName: '中音嗵鼓', shortLabel: 'TM', midi: 47, laneOrder: 5, shape: 'circle', color: '#f97316' },
  { id: 'tom_low', name: 'Low Tom', zhName: '低音嗵鼓', shortLabel: 'TL', midi: 45, laneOrder: 6, shape: 'circle', color: '#ea580c' },
  { id: 'clap', name: 'Hand Clap', zhName: '拍手', shortLabel: 'CP', midi: 39, laneOrder: 7, shape: 'diamond', color: '#f472b6' },
  { id: 'rimshot', name: 'Side Stick', zhName: '边击', shortLabel: 'RS', midi: 37, laneOrder: 8, shape: 'diamond', color: '#fb7185' },
  { id: 'snare', name: 'Acoustic Snare', zhName: '军鼓', shortLabel: 'SD', midi: 38, laneOrder: 9, shape: 'diamond', color: '#f43f5e' },
  { id: 'kick', name: 'Bass Drum', zhName: '底鼓', shortLabel: 'BD', midi: 36, laneOrder: 10, shape: 'circle', color: '#ef4444' },
];

export const DRUM_BY_ID: ReadonlyMap<DrumId, DrumPieceSpec> = new Map(
  DRUM_REGISTRY.map((d) => [d.id, d])
);
