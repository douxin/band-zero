import { DRUM_REGISTRY, INSTRUMENT_REGISTRY, type InstrumentCategory, type InstrumentSpec } from '../src/shared/instruments';

const families: Record<InstrumentCategory, string> = {
  keyboard: 'Keyboards', strings: 'Strings', plucked: 'Plucked strings', bass: 'Bass',
  woodwind: 'Woodwinds', brass: 'Brass', chinese: 'Chinese instruments',
  percussion: 'Percussion', synth: 'Synthesizers', vocal: 'Voices', cinematic: 'Cinematic FX',
};

function source(spec: InstrumentSpec): string {
  if (spec.modeledFrom) return '模拟 · ' + spec.modeledFrom;
  switch (spec.engine) {
    case 'piano-physical': return '物理建模 · Physical';
    case 'pipe-organ': return '加法合成 · Additive';
    case 'cinematic': return '程序合成 · Procedural';
    case 'synth-pad':
    case 'synth-lead': return '合成 · Synth';
    case 'soundfont': return 'SF2';
  }
}

export function instrumentCatalog(): string {
  const lines = [
    '# Band Zero · 乐器与音色目录 / Instrument catalog',
    '',
    '[English README](../README.md) · [中文说明](../README.zh-CN.md)',
    '',
    `**${INSTRUMENT_REGISTRY.length} 种音色 · ${Object.keys(families).length} 类 · ${DRUM_REGISTRY.length} 个鼓件 ID**`,
    '',
    '按乐器名查找，复制 ID 到轨道的 `instrument` 字段。同一音色可用于多个声部，每轨使用独立的 `id`。',
    'Use the instrument ID in `track.instrument`. Each part needs a unique track ID, even when parts share a sound.',
    '',
    '[演奏技法、动态曲线与音源 / Performance and sound banks](performance.md)' ,
    '',
    '## 记谱 / Writing notes',
    '',
    '- **`pitch`**　表中列出推荐实音音域和 MIDI 音高编号，中央 C 为 C4（60）。移调乐器也写实音。太鼓、定音鼓和键盘打击乐都用 `pitch`。',
    '- **`drum`**　仅用于下表标出 `drum` 的轨道。两种套鼓共用 11 个鼓件 ID，其他鼓件按下表选择。每个音符只能填 `pitch` 或 `drum` 之一。',
    '- **踏板 / Pedal**　✓ 表示支持 `controls.sustain`。其他乐器用 `durationBeats` 控制持音。琶音合成器需要逐音写入节奏，不会自动拆分和弦。',
    '',
    'Write concert pitch, including transposing instruments. Ranges show note names and MIDI keys. Use only the listed `drum` IDs for unpitched parts. A check mark indicates sustain pedal support. Write arpeggios note by note.',
    '',
    '以下分别为二胡、电子鼓组和交响钹的单个音符。Each example is one note in the indicated track.',
    '',
    '```json',
    '{"id":"melody","name":"Erhu","instrument":"erhu","notes":[{"pitch":"D4","startBeat":0,"durationBeats":2,"velocity":0.68}]}',
    '```',
    '```json',
    '{"id":"beat","name":"Beat","instrument":"electronic-drum-kit","notes":[{"drum":"kick","startBeat":0,"durationBeats":0.25,"velocity":0.8}]}',
    '```',
    '```json',
    '{"id":"accent","name":"Cymbals","instrument":"orchestral-cymbals","notes":[{"drum":"concert_crash","startBeat":4,"durationBeats":1,"velocity":0.72}]}',
    '```',
    '',
    '## 音源与导出 / Sound sources and export',
    '',
    '网页和 WAV 使用内置合成引擎与本地 `TimGM6mb.sf2`。标为“模拟”的音色用相近采样配合音色处理，表内列出基础音源。中国民乐没有独立实录采样。爵士钢琴采用明亮钢琴预设，交响大鼓和交响钹来自管弦鼓组。',
    '',
    'MIDI 列为从 0 开始的 Program Change 编号。`Kit` 表示该轨使用通道 10，具体键号见文末。外部播放器可能忽略鼓组切换和多端口信息。要保留模拟音色、合成细节与混音，请导出 WAV。',
    '',
    'SF2 uses the bundled TimGM6mb bank. “模拟” identifies approximations and their source sounds, including all 18 Chinese instruments. MIDI programs are zero-based. Kit tracks use channel 10. External players may ignore kit changes or MIDI ports. WAV preserves the local sound and mix.',
    '',
  ];

  for (const [category, title] of Object.entries(families)) {
    const group = INSTRUMENT_REGISTRY.filter(spec => spec.category === category);
    lines.push(`## ${group[0].categoryLabel} / ${title} (${group.length})`, '',
      '| 乐器 / Instrument | ID | 音域 / Range or drum | 踏板 / Pedal | 音源 / Source | MIDI | 编配建议 |',
      '| --- | --- | --- | :---: | --- | ---: | --- |');
    for (const spec of group) {
      const keys = spec.drumIds
        ? spec.drumIds.length === 1 ? 'drum `' + spec.drumIds[0] + '`' : 'drum · Kit × ' + spec.drumIds.length
        : `${spec.rangeLabel} (${spec.minMidi}–${spec.maxMidi})`;
      const program = (spec.isPercussion ? 'Kit ' : '') + spec.gmProgram;
      lines.push(`| ${spec.zhName} · ${spec.name} | \`${spec.id}\` | ${keys} | ${spec.supportsSustain ? '✓' : '—'} | ${source(spec)} | ${program} | ${spec.description} |`);
    }
    lines.push('');
  }

  lines.push('## 鼓件映射 / Drum keys', '',
    '| 鼓件 / Piece | `drum` | 简标 / Label | MIDI key | 适用轨道 / Instrument |',
    '| --- | --- | --- | ---: | --- |');
  for (const drum of DRUM_REGISTRY) {
    const tracks = INSTRUMENT_REGISTRY.filter(s => s.drumIds?.includes(drum.id)).map(s => '`' + s.id + '`');
    lines.push(`| ${drum.zhName} · ${drum.name} | \`${drum.id}\` | ${drum.shortLabel} | ${drum.midi} | ${tracks.join(', ')} |`);
  }
  lines.push('', '## 更新目录 / Maintenance', '',
    '运行 `npm run band-zero -- instruments --json` 查看实时列表、默认音量、声像和混响。修改[乐器注册表](../src/shared/instruments.ts)后执行 `npm run docs:instruments` 重新生成本文档。',
    '',
    'Run `npm run band-zero -- instruments --json` for mix defaults. Regenerate this file with `npm run docs:instruments` after editing the registry.', '');
  return lines.join('\n');
}
