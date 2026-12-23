# Band Zero · 乐器与音色目录 / Instrument catalog

[English README](../README.md) · [中文说明](../README.zh-CN.md)

**62 种音色 · 10 类 · 14 个鼓件 ID**

按乐器名查找，复制 ID 到轨道的 `instrument` 字段。同一音色可用于多个声部，每轨使用独立的 `id`。
Use the instrument ID in `track.instrument`. Each part needs a unique track ID, even when parts share a sound.

## 记谱 / Writing notes

- **`pitch`**　表中列出推荐实音音域和 MIDI 音高编号，中央 C 为 C4（60）。移调乐器也写实音。太鼓、定音鼓和键盘打击乐都用 `pitch`。
- **`drum`**　仅用于下表标出 `drum` 的轨道。两种套鼓共用 11 个鼓件 ID，交响大鼓、交响钹和锣各有一个专用 ID。每个音符只能填 `pitch` 或 `drum` 之一。
- **踏板 / Pedal**　✓ 表示支持 `controls.sustain`。其他乐器用 `durationBeats` 控制持音。琶音合成器需要逐音写入节奏，不会自动拆分和弦。

Write concert pitch, including transposing instruments. Ranges show note names and MIDI keys. Use only the listed `drum` IDs for unpitched parts. A check mark indicates sustain pedal support. Write arpeggios note by note.

以下分别为二胡、电子鼓组和交响钹的单个音符。Each example is one note in the indicated track.

```json
{"id":"melody","name":"Erhu","instrument":"erhu","notes":[{"pitch":"D4","startBeat":0,"durationBeats":2,"velocity":0.68}]}
```
```json
{"id":"beat","name":"Beat","instrument":"electronic-drum-kit","notes":[{"drum":"kick","startBeat":0,"durationBeats":0.25,"velocity":0.8}]}
```
```json
{"id":"accent","name":"Cymbals","instrument":"orchestral-cymbals","notes":[{"drum":"concert_crash","startBeat":4,"durationBeats":1,"velocity":0.72}]}
```

## 音源与导出 / Sound sources and export

网页和 WAV 使用内置合成引擎与本地 `TimGM6mb.sf2`。标为“模拟”的音色用相近采样配合音色处理，表内列出基础音源。中国民乐没有独立实录采样。爵士钢琴采用明亮钢琴预设，交响大鼓和交响钹来自管弦鼓组。

MIDI 列为从 0 开始的 Program Change 编号。`Kit` 表示该轨使用通道 10，具体键号见文末。外部播放器可能忽略鼓组切换和多端口信息。要保留模拟音色、合成细节与混音，请导出 WAV。

SF2 uses the bundled TimGM6mb bank. “模拟” identifies approximations and their source sounds, including all eight Chinese instruments. MIDI programs are zero-based. Kit tracks use channel 10. External players may ignore kit changes or MIDI ports. WAV preserves the local sound and mix.

## 键盘 / Keyboards (7)

| 乐器 / Instrument | ID | 音域 / Range or drum | 踏板 / Pedal | 音源 / Source | MIDI | 编配建议 |
| --- | --- | --- | :---: | --- | ---: | --- |
| 音乐会三角钢琴 · Grand Piano | `grand-piano` | A0–C8 (21–108) | ✓ | 物理建模 · Physical | 0 | 88 键音乐会三角钢琴，支持延音踏板，适合独奏、主奏与和声支柱。 |
| 电钢琴 (Rhodes) · Electric Piano | `electric-piano` | E1–E7 (28–100) | ✓ | SF2 | 4 | 温暖钟铃质感的 Rhodes 电钢琴，适合 Pop / R&B / City Pop / Lo-Fi。 |
| 管风琴 · Pipe Organ | `pipe-organ` | C1–C7 (24–96) | — | 加法合成 · Additive | 19 | 低音踏板长音、庄严的和弦与高潮。 |
| 爵士钢琴 · Jazz Piano | `jazz-piano` | A0–C8 (21–108) | ✓ | SF2 | 1 | 明亮的钢琴音色，适合切分和弦与即兴。 |
| 八音盒 · Music Box | `music-box` | C4–C7 (60–96) | — | SF2 | 10 | 高音区的童谣与回忆主题。 |
| 钢片琴 · Celesta | `celesta` | C4–C8 (60–108) | ✓ | SF2 | 8 | 轻盈的键盘旋律与梦幻点缀。 |
| 手风琴 · Accordion | `accordion` | F2–A6 (41–93) | — | SF2 | 21 | 民谣舞曲与连贯的和弦伴奏。 |

## 弦乐 / Strings (6)

| 乐器 / Instrument | ID | 音域 / Range or drum | 踏板 / Pedal | 音源 / Source | MIDI | 编配建议 |
| --- | --- | --- | :---: | --- | ---: | --- |
| 弦乐合奏 · Strings Ensemble | `strings-ensemble` | C2–C7 (36–96) | — | SF2 | 48 | 丰满宏大的弦乐群，适合影视配乐、抒情铺底与副歌推升。 |
| 独奏小提琴 · Violin | `violin` | G3–E7 (55–100) | — | SF2 | 40 | 富有歌唱性的独奏小提琴，适合抒情主旋律与华彩对位。 |
| 独奏大提琴 · Cello | `cello` | C2–A5 (36–81) | — | SF2 | 42 | 温暖深沉的独奏大提琴，适合中低音歌唱线条与室内乐低声部。 |
| 中提琴 · Viola | `viola` | C3–E6 (48–88) | — | SF2 | 41 | 中声部对位、连接高低弦乐。 |
| 低音提琴 · Contrabass | `contrabass` | E1–C4 (28–60) | — | SF2 | 43 | 以实音记谱，承托低音线与八度加厚。 |
| 拨弦弦乐 · Pizzicato Strings | `pizzicato-strings` | C2–E6 (36–88) | — | SF2 | 45 | 短促的拨奏脉冲、轻巧的节奏型。 |

## 弹拨 / Plucked strings (5)

| 乐器 / Instrument | ID | 音域 / Range or drum | 踏板 / Pedal | 音源 / Source | MIDI | 编配建议 |
| --- | --- | --- | :---: | --- | ---: | --- |
| 原声木吉他 · Acoustic Guitar | `acoustic-guitar` | E2–E6 (40–88) | — | SF2 | 25 | 钢弦原声木吉他，适合民谣/流行分解和弦与节奏扫弦。 |
| 电吉他 · Electric Guitar | `electric-guitar` | E2–E6 (40–88) | — | SF2 | 27 | 清音/主音电吉他，适合流行摇滚切音、Funk 节奏与旋律 Solo。 |
| 竖琴 · Orchestral Harp | `harp` | C1–G7 (24–103) | — | SF2 | 46 | 分解和弦、滑奏和段落过渡。 |
| 失真电吉他 · Distortion Guitar | `distortion-guitar` | E2–E6 (40–88) | — | SF2 | 30 | 强力和弦与厚重的节奏型。 |
| 过载电吉他 · Overdrive Guitar | `overdrive-guitar` | E2–E6 (40–88) | — | SF2 | 29 | 布鲁斯乐句和摇滚主奏。 |

## 低音 / Bass (2)

| 乐器 / Instrument | ID | 音域 / Range or drum | 踏板 / Pedal | 音源 / Source | MIDI | 编配建议 |
| --- | --- | --- | :---: | --- | ---: | --- |
| 电贝斯 · Electric Bass | `electric-bass` | E1–G4 (28–67) | — | SF2 | 33 | 指弹电贝斯，负责乐队低音根音与 Groove 律动衔接。 |
| 原声贝斯 · Acoustic Bass | `acoustic-bass` | E1–G4 (28–67) | — | SF2 | 32 | 拨奏低音与爵士走句。 |

## 木管 / Woodwinds (12)

| 乐器 / Instrument | ID | 音域 / Range or drum | 踏板 / Pedal | 音源 / Source | MIDI | 编配建议 |
| --- | --- | --- | :---: | --- | ---: | --- |
| 长笛 · Flute | `flute` | C4–D7 (60–98) | — | SF2 | 73 | 清亮通透的长笛，适合高音空气感旋律、田园与影视点缀。 |
| 双簧管 · Oboe | `oboe` | A#3–G6 (58–91) | — | SF2 | 68 | 清晰的独奏旋律与木管问答。 |
| 单簧管 · Clarinet | `clarinet` | D3–G6 (50–91) | — | SF2 | 71 | 温暖的低音区与流动的中高音旋律。 |
| 大管 · Bassoon | `bassoon` | A#1–D#5 (34–75) | — | SF2 | 70 | 木管低声部、低音对位和跳进。 |
| 短笛 · Piccolo | `piccolo` | D5–C8 (74–108) | — | SF2 | 72 | 在长笛上方加八度，突出高潮。 |
| 英国管 · English Horn | `english-horn` | E3–A5 (52–81) | — | SF2 | 69 | 偏暗的中音独奏与木管答句。 |
| 低音单簧管 · Bass Clarinet | `bass-clarinet` | A#1–G5 (34–79) | — | 模拟 · Clarinet | 71 | 低音旋律与弦乐间的衔接。 |
| 低音大管 · Contrabassoon | `contrabassoon` | A#0–A#3 (22–58) | — | 模拟 · Bassoon | 70 | 加厚大管下方的低八度。 |
| 高音萨克斯 · Soprano Sax | `soprano-sax` | G#3–E6 (56–88) | — | SF2 | 64 | 明亮的高音独奏。 |
| 中音萨克斯 · Alto Sax | `alto-sax` | C#3–A5 (49–81) | — | SF2 | 65 | 爵士与流行主旋律。 |
| 次中音萨克斯 · Tenor Sax | `tenor-sax` | G#2–E5 (44–76) | — | SF2 | 66 | 厚实的即兴独奏与切分节奏。 |
| 上低音萨克斯 · Baritone Sax | `baritone-sax` | C2–A4 (36–69) | — | SF2 | 67 | 萨克斯组低音线和重拍。 |

## 铜管 / Brass (4)

| 乐器 / Instrument | ID | 音域 / Range or drum | 踏板 / Pedal | 音源 / Source | MIDI | 编配建议 |
| --- | --- | --- | :---: | --- | ---: | --- |
| 圆号 · French Horn | `french-horn` | A#1–F5 (34–77) | — | SF2 | 60 | 中音区长线条、和声与主题再现。 |
| 小号 · Trumpet | `trumpet` | F#3–A#5 (54–82) | — | SF2 | 56 | 高音区号角动机与高潮重音。 |
| 长号 · Trombone | `trombone` | E2–C5 (40–72) | — | SF2 | 57 | 中低音和声与有力的节奏重音。 |
| 大号 · Tuba | `tuba` | E1–A#3 (28–58) | — | SF2 | 58 | 铜管低音基础与宽阔的终止式。 |

## 中国民乐 / Chinese instruments (8)

| 乐器 / Instrument | ID | 音域 / Range or drum | 踏板 / Pedal | 音源 / Source | MIDI | 编配建议 |
| --- | --- | --- | :---: | --- | ---: | --- |
| 古筝 · Guzheng | `guzheng` | D2–D6 (38–86) | — | 模拟 · Koto | 107 | 清亮的拨弦，适合分解和弦与刮奏。 |
| 古琴 · Guqin | `guqin` | C2–G5 (36–79) | — | 模拟 · Nylon Guitar | 24 | 低音散音与留白，适合疏朗的独奏。 |
| 二胡 · Erhu | `erhu` | D4–A6 (62–93) | — | 模拟 · Fiddle | 110 | 长弓旋律，持续音带渐入揉弦。 |
| 琵琶 · Pipa | `pipa` | A2–E6 (45–88) | — | 模拟 · Shamisen | 106 | 短促弹挑，快速重复音可表现轮指。 |
| 竹笛 · Dizi | `dizi` | D4–D7 (62–98) | — | 模拟 · Flute | 73 | 明亮的高音与轻巧的装饰音。 |
| 箫 · Xiao | `xiao` | G3–D6 (55–86) | — | 模拟 · Shakuhachi | 77 | 气声柔和，适合慢速长句。 |
| 唢呐 · Suona | `suona` | G3–E6 (55–88) | — | 模拟 · Shanai | 111 | 穿透力强，适合领奏和节庆旋律。 |
| 扬琴 · Yangqin | `yangqin` | E2–E7 (40–100) | — | 模拟 · Dulcimer | 15 | 双槌交替与清脆的分解和弦。 |

## 打击乐 / Percussion (12)

| 乐器 / Instrument | ID | 音域 / Range or drum | 踏板 / Pedal | 音源 / Source | MIDI | 编配建议 |
| --- | --- | --- | :---: | --- | ---: | --- |
| 原声爵士套鼓 · Drum Kit | `drum-kit` | drum · Kit × 11 | — | SF2 | Kit 0 | 标准 11 鼓件原声套鼓（Kick / Snare / Hi-Hat / Toms / Cymbals）。 |
| 定音鼓 · Timpani | `timpani` | D2–A3 (38–57) | — | SF2 | 47 | 用音高写重击和滚奏，适合强调根音或属音。 |
| 管钟 · Tubular Bells | `tubular-bells` | C4–F5 (60–77) | — | SF2 | 14 | 长余音钟声，突出段落转折。 |
| 钟琴 · Glockenspiel | `glockenspiel` | G5–C8 (79–108) | — | SF2 | 9 | 高音闪光、旋律点缀与八度加色。 |
| 交响大鼓 · Concert Bass Drum | `orchestral-bass-drum` | drum `concert_bass` | — | SF2 | Kit 48 | 低频重击，给鼓皮的共鸣留出空间。 |
| 交响钹 · Orchestral Cymbals | `orchestral-cymbals` | drum `concert_crash` | — | SF2 | Kit 48 | 对钹重音，强调全奏的起点。 |
| 锣 · Gong | `gong` | drum `gong` | — | 模拟 · Chinese Cymbal + resonators | Kit 48 | 低沉的金属余响，适合段落转折。 |
| 太鼓 · Taiko | `taiko` | C2–C5 (36–72) | — | SF2 | 116 | 用不同音高交替写大鼓和小鼓的呼应。 |
| 颤音琴 · Vibraphone | `vibraphone` | F3–F6 (53–89) | ✓ | SF2 | 11 | 金属琴键的延音与和声点缀。 |
| 电子鼓组 · Electronic Drum Kit | `electronic-drum-kit` | drum · Kit × 11 | — | SF2 | Kit 24 | 电子底鼓、军鼓与合成嗵鼓。 |
| 马林巴 · Marimba | `marimba` | C2–C7 (36–96) | — | SF2 | 12 | 温暖的木质律动与轮奏。 |
| 木琴 · Xylophone | `xylophone` | F4–C8 (65–108) | — | SF2 | 13 | 清脆的快速音型与重音。 |

## 合成器 / Synthesizers (5)

| 乐器 / Instrument | ID | 音域 / Range or drum | 踏板 / Pedal | 音源 / Source | MIDI | 编配建议 |
| --- | --- | --- | :---: | --- | ---: | --- |
| 合成氛围垫音 · Synth Pad | `synth-pad` | C2–C7 (36–96) | ✓ | 合成 · Synth | 89 | 宽广温暖的模拟立体声垫音，营造氛围空间感与现代和声层次。 |
| 合成主音 · Synth Lead | `synth-lead` | C3–C7 (48–96) | — | 合成 · Synth | 81 | 明亮有穿透力的模拟合成主音，适合电子/Synthwave Hook 与 Solo。 |
| 合成贝斯 · Synth Bass | `synth-bass` | C1–G4 (24–67) | — | SF2 | 38 | 低频脉冲和电子舞曲低音线。 |
| 琶音合成器 · Synth Arp | `synth-arp` | C2–C7 (36–96) | — | SF2 | 80 | 短衰减方波，按音符逐个写入琶音。 |
| 电子音效（冰雨） · Ice Rain FX | `synth-fx` | C2–C7 (36–96) | — | SF2 | 96 | 冰雨般的颗粒音效，适合科幻氛围。 |

## 人声 / Voices (1)

| 乐器 / Instrument | ID | 音域 / Range or drum | 踏板 / Pedal | 音源 / Source | MIDI | 编配建议 |
| --- | --- | --- | :---: | --- | ---: | --- |
| 合唱团 · Choir Aahs | `choir` | E2–C6 (40–84) | — | SF2 | 52 | 无词元音合唱，适合分声部长音与和声。 |

## 鼓件映射 / Drum keys

| 鼓件 / Piece | `drum` | 简标 / Label | MIDI key | 适用轨道 / Instrument |
| --- | --- | --- | ---: | --- |
| 吊镲 · Crash Cymbal | `crash` | CR | 49 | `drum-kit`, `electronic-drum-kit` |
| 叮叮镲 · Ride Cymbal | `ride` | RD | 51 | `drum-kit`, `electronic-drum-kit` |
| 开放踩镲 · Open Hi-Hat | `hihat_open` | OH | 46 | `drum-kit`, `electronic-drum-kit` |
| 闭合踩镲 · Closed Hi-Hat | `hihat_closed` | CH | 42 | `drum-kit`, `electronic-drum-kit` |
| 高音嗵鼓 · High Tom | `tom_high` | TH | 50 | `drum-kit`, `electronic-drum-kit` |
| 中音嗵鼓 · Mid Tom | `tom_mid` | TM | 47 | `drum-kit`, `electronic-drum-kit` |
| 低音嗵鼓 · Low Tom | `tom_low` | TL | 45 | `drum-kit`, `electronic-drum-kit` |
| 拍手 · Hand Clap | `clap` | CP | 39 | `drum-kit`, `electronic-drum-kit` |
| 边击 · Side Stick | `rimshot` | RS | 37 | `drum-kit`, `electronic-drum-kit` |
| 军鼓 · Acoustic Snare | `snare` | SD | 38 | `drum-kit`, `electronic-drum-kit` |
| 底鼓 · Bass Drum | `kick` | BD | 36 | `drum-kit`, `electronic-drum-kit` |
| 交响大鼓 · Concert Bass Drum | `concert_bass` | CB | 36 | `orchestral-bass-drum` |
| 交响钹 · Orchestral Cymbals | `concert_crash` | CY | 57 | `orchestral-cymbals` |
| 锣 · Gong | `gong` | GO | 52 | `gong` |

## 更新目录 / Maintenance

运行 `npm run band-zero -- instruments --json` 查看实时列表、默认音量、声像和混响。修改[乐器注册表](../src/shared/instruments.ts)后执行 `npm run docs:instruments` 重新生成本文档。

Run `npm run band-zero -- instruments --json` for mix defaults. Regenerate this file with `npm run docs:instruments` after editing the registry.
