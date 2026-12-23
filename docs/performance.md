# 演奏、动态与音源 / Performance and sound banks

[乐器目录](instruments.md) · [中文说明](../README.zh-CN.md) · [English README](../README.md)

Score v2 可直接使用以下扩展。旧乐谱无须转换。先运行 `npm run band-zero -- instruments --json`，查看 `arrangement.articulations`、`arrangement.automation` 和每件乐器的实音音域、鼓件与默认混音。

## 让一支圆号在八拍内渐强再收弱

将下面内容作为一条轨道放入完整乐谱。一个音符持续八拍，表情在第六拍到达峰值。乐谱视图在轨道底部显示表情曲线，悬停音符可见奏法。

```json
{
  "id": "call",
  "name": "圆号 · 远方的呼唤",
  "instrument": "french-horn",
  "notes": [
    {"pitch":"D4","startBeat":0,"durationBeats":8,"velocity":0.82}
  ],
  "controls": {
    "expression": [
      {"beat":0,"value":0.15},{"beat":2,"value":0.3},
      {"beat":4,"value":0.65},{"beat":6,"value":1},{"beat":8,"value":0.2}
    ],
    "vibratoDepth": [{"beat":0,"value":0},{"beat":5,"value":12}],
    "vibratoRate": [{"beat":0,"value":5.2}]
  }
}
```

## 乐谱写法

`articulation` 每个音符选一种。轨道控制可同时使用。所有有音高的乐器写实音 `pitch`，包括反向镲和影视音效。只有注册表标为 `isPercussion: true` 的轨道使用 `drum`。

| 奏法 | 写法 | 实际处理 |
| --- | --- | --- |
| 普通、连奏、断奏、重音 | `normal`、`legato`、`staccato`、`accent` | 默认、延长、缩短、加强音头 |
| 震音、轮指、滚奏 | `tremolo`、`tremolo-picking`、`roll` | 每秒约 8、11、15 次交替轻重的攻击，每个事件最多 4096 次。已有震音的音色避免重复叠加 |
| 跳弓、拨弦、强奏 | `spiccato`、`pizzicato`、`marcato` | 短弓、弦乐切换至拨弦采样、强调音头。大部分技法由包络和时值模拟 |
| 刮奏 | `glissando` 加 `targetPitch` | 逐半音经过起点和终点。需要五声音阶时逐音写出 |
| 连续滑奏 | `portamento` 加 `targetPitch` | 在音符时长内连续滑至目标音高 |
| 揉弦 | `vibrato` | 默认 5.5 Hz、24 音分。可用轨道曲线覆盖 |
| 泛音 | `harmonics` | 按基音记谱，向上八度并减弱力度，近似自然泛音 |

二胡从 D4 滑到 A4，随后琵琶轮指和小鼓滚奏可以各用一轨。

```json
[
  {"id":"bow","instrument":"erhu","name":"弓弦","notes":[{"startBeat":0,"durationBeats":2,"pitch":"D4","targetPitch":"A4","articulation":"portamento","velocity":0.65}]},
  {"id":"pick","instrument":"pipa","name":"轮指","notes":[{"startBeat":2,"durationBeats":2,"pitch":"A4","articulation":"tremolo-picking","velocity":0.6}]},
  {"id":"roll","instrument":"orchestral-snare","name":"滚奏","notes":[{"startBeat":2,"durationBeats":2,"drum":"concert_snare","articulation":"roll","velocity":0.64}],"controls":{"expression":[{"beat":2,"value":0.2},{"beat":4,"value":0.92}]}}
]
```

## 轨道自动化

每个 `controls` 参数使用绝对拍数的 `[{ "beat": 0, "value": 0.5 }]` 数组。不同点间按实际时间线性插值。首点晚于第 0 拍时从默认值过渡，末点之后维持最后的值。同一条曲线不允许重复拍点。渐强、渐弱用 `expression` 的上升段和下降段表示。

| 字段 | 范围与默认值 | MIDI |
| --- | --- | --- |
| expression | 0 到 1，默认 1，与音量相乘 | CC11 |
| volume | 0 到 1，起始值取轨道混音 | CC7 |
| pan | −1 左至 1 右，起始值取轨道混音 | CC10 |
| reverbSend | 0 到 1，起始值取轨道混音 | CC91 |
| pitchBend | −12 到 12 个半音，默认 0 | Pitch Bend 和 RPN 0 |
| vibratoDepth | 0 到 100 音分 | CC1 近似 |
| vibratoRate | 1 到 12 Hz，默认 5.5 | CC76 近似 |
| sustain | 保留原有的 beat 与 down 踏板事件 | CC64 |

`track add` 和 `track patch` 接收带 `notes`、`controls` 的对象。小节替换用绝对拍点，范围左闭右开。未指定的连续曲线会保留，显式传空数组可清除选区内该曲线的点。`remove-bars` 会同时删除选区内的点。先用 `score inspect` 检查，再用 `score validate` 校验。

## 影视音效

- `riser`、`reverse-cymbal`、`reverse-piano` 的结尾对齐重拍。例：第四小节末进入高潮，4/4 拍从第 12 拍写入 4 拍。
- `cinematic-boom`、`impact`、`metallic-hit`、`braam` 和 `orchestra-hit` 用于结构重音。低频重击与大鼓同时出现时先降低其中一轨。
- `whoosh` 的峰值在音符中间。`sub-drop`、`downer` 和 `noise-sweep` 适合转场。`drone` 用低音长音铺底。`heartbeat` 每个音符触发一组双跳。
- 影视合成使用音高设定基频或滤波范围，时长控制包络。MIDI 使用相近的 GM 预设。需要保留实际音效时导出 WAV。

## 更换音源

在乐器库打开「音源」，可在三种模式间切换。同一份乐谱可反复换音源试听或导出。浏览器按站点在 IndexedDB 保存导入文件，不会上传或写入仓库。更换域名或端口后需重新导入。清除站点数据会移除已导入的文件。只使用有权使用的音源。

1. **标准** 使用本地 TimGM6mb、物理建模钢琴、管风琴和合成器。18 件中国民乐均为模拟，基础音源见目录。
2. **HQ** 导入一个自备 GM 兼容的 `.sf2`。可从 [MuseScore 音源目录](https://musescore.org/en/handbook/3/soundfonts-and-sfz-files) 的 All sounds 选择 SF2 版本，解压后导入。当前解析器不支持压缩的 SF3 和 SFZ。只替换 SoundFont 轨道，缺少的键回退到内置库。独立钢琴、管风琴与程序合成继续使用原引擎。
3. **Studio** 一次多选整组 WAV。文件名为 `乐器ID__MIDI键号__力度[__技法].wav`。示例为 `erhu__62__45.wav`、`erhu__62__100.wav`、`erhu__62__100__vibrato.wav`。力度取 1 到 127。优先匹配技法，再匹配最近音高和力度，最多移调一个八度。鼓件用目录中的 MIDI 键号且须精确匹配。每次导入替换本模式的文件集合。采样按一次发音播放，长音请提供足够长的 WAV，轮指或滚奏使用单次攻击采样。

MIDI 的弯音和揉弦影响整个通道。需要不同滑奏的声部请拆轨。混合拨弦与拉弦的乐谱导出到外部软件时，如需独立音色请将拨弦放到 `pizzicato-strings` 轨。MIDI 不包含本地采样或音频。

## English quick reference

Use `note.articulation` for the techniques in the table. Both glissando (chromatic steps) and portamento (continuous pitch) require a concert-pitch `targetPitch`. Use `track.controls.expression` for swells, with absolute beat/value points. Split independently bending parts into different tracks for MIDI. The examples above are track objects for Score v2.

Open the sound bank picker in the library for bundled playback, an optional local GM SF2, or velocity-layered studio WAVs named `instrument-id__midi__velocity[__technique].wav`. Import all layers together. Missing layers fall back to built-in sounds. Files stay in the current browser origin. Use WAV for a faithful rendering of effects and custom samples.
