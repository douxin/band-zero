# Band Zero（零号乐团）— 产品设计与技术规格文档（v2.0）

> 文档状态：已确认（Draft → Approved Baseline）  
> 适用范围：Band Zero v2 架构重构与产品研发<br>
> 关联背景：[docs/init-idea.md](./init-idea.md)（v1 钢琴可行性验证）、[AGENTS.md](../AGENTS.md)（产品愿景与边界）

---

## 1. 产品定位与核心原则

### 1.1 产品愿景
打造一款 **Agent-First 的数字乐队创作与试听平台**。  
人类用户在网页端管理作品、直观检视多乐器谱面并试听/导出成品；所有作曲、编曲、乐器增删、音符编排与局部修改均由运行在本地项目目录下的外部 AI Agent（如 `pi`、`codex`、`antigravity` 等）通过 CLI 与内置 Skill 自动完成，并实时同步反馈至前端页面。

### 1.2 核心设计原则
1. **纯 Agent 创作，人类只读审听**：彻底去除 v1 的 3D 钢琴渲染和人工演奏/编辑控件；前端**不提供**乐器增删、音符编辑、单轨 Mute/Solo/推子等控制操作。
2. **文件即真相（File-First）**：所有作品以结构化 JSON 文件保存在本地 `projects/` 目录中，任何 Agent 均可原生读取与通过 CLI 安全写入，不依赖黑盒数据库。
3. **离线优先的高品质音色**：采用“本地离线 SoundFont/采样 + Web Audio 合成/物理建模”混合引擎，默认零外网 CDN 依赖即可发声与离线渲染导出。
4. **落盘即同步（Live Sync）**：Agent 通过 CLI 创建或修改作品后，本地服务自动监听文件变更并通过实时通道推送至前端，无需人工刷新即可看到最新乐器与谱面并点击播放。
5. **无历史版本负担**：遵循极简原则，不构建版本历史与快照回滚系统，作品始终呈现最新状态（用户可按需依赖 Git 管理仓库历史）。

### 1.3 范围边界（In Scope / Out of Scope）

| 类别 | 包含（In Scope） | 明确不做（Out of Scope） |
| :--- | :--- | :--- |
| **项目管理** | 项目列表总览、搜索/排序、新建空项目、重命名、复制、删除 | 多用户权限、云端同步、版本历史与一键回退 |
| **谱面展示** | 多乐器竖向轨道排列、乐器图标、同步时间标尺、音符可视化、播放高亮、横向缩放 | 3D 乐器界面、前端音符拖拽编辑、五线谱排版编辑器 |
| **乐器控制** | 全部交由 Agent 通过 CLI/Skill 决定（增删乐器、编配、轨级音量/声像/混响） | 前端添加/删除乐器、单轨 Mute/Solo、单轨调音台、MIDI 键盘/电脑键盘弹奏 |
| **播放与导出** | 播放/暂停/停止、进度条拖拽（Seek）、循环播放（Loop）、全局音量、导出 `.wav`、导出 `.mid` | 实时录音、VST 插件宿主、外部音频轨导入 |
| **Agent 集成** | 标准化 `band-zero` CLI、严格 Schema 与乐理校验、跨 Agent Skill、实时同步前端 | 在网页内嵌聊天框或内置 LLM 调用（Agent 由用户在外部宿主中运行） |

---

## 2. 系统总体架构

```mermaid
flowchart TD
    Agent["外部 AI Agent (pi / codex / antigravity)"]
    Skill["项目作曲指南 (skills/ + AGENTS.md)"]
    CLI["Band Zero CLI (校验 / 编译 / Patch / 乐理体检)"]
    FS["本地作品存储 (projects/<id>/score.json)"]
    Server["本地 Node/Vite 服务 (REST API + 文件监听 + SSE)"]
    UI["Web 前端 (React + Tailwind + Canvas 多轨谱面)"]
    Audio["混合多乐器音频引擎 (Lookahead 调度 + 本地采样/合成)"]
    Export["离线导出引擎 (OfflineAudioContext WAV + SMF MIDI)"]

    Agent -->|"读取作曲规范"| Skill
    Agent -->|"调用非交互式命令"| CLI
    CLI -->|"原子写入 (tmp -> rename)"| FS
    FS -->|"fs.watch / chokidar"| Server
    UI <-->|"REST 管理项目 / SSE 实时同步"| Server
    UI -->|"读取 Score 编译时间轴"| Audio
    UI -->|"离线渲染 / 编码"| Export
```

### 2.1 技术栈选型

| 层级 | 选型 | 说明 |
| :--- | :--- | :--- |
| **前端框架** | React 19 + TypeScript + Vite | 替换 v1 原生手写 DOM，彻底移除 `three` 与 `@types/three` |
| **样式与图标** | Tailwind CSS + 自定义乐器 SVG 图标集 + `lucide-react` | 清晰、高信息密度的现代音乐工作台视觉风格 |
| **谱面渲染** | HTML5 Canvas 2D（音符画布） + React（布局/表头/标尺/浮层） | 保证数千音符在横向缩放和 60fps 播放头推进下零卡顿 |
| **音频引擎** | Web Audio API + 本地离线 SoundFont（`spessasynth_lib` / `smplr` + `.sf2`/`.sf3`）+ 升级版物理建模钢琴 + 内置 Web Audio 合成器 | 离线可用、支持精确 `audioTime` 调度及 `OfflineAudioContext` 离线渲染 |
| **MIDI 编码** | 轻量 TypeScript SMF Type-1 编码器（如 `midi-writer-js` / 自研标准编码器） | 支持多轨、变拍/变速 Meta Event、乐器 Program Change、鼓组 Channel 10 |
| **Schema 校验** | Zod（前后端、CLI 共享同一套 `src/shared/schema.ts`） | 单一类型定义来源，确保 JSON 校验与 TypeScript 类型严格一致 |
| **本地服务** | Vite 插件中间件（开发态） + 轻量 Node HTTP/SSE Server（构建运行态） | 统一提供 `/api/projects`、`/api/instruments` 与 `/api/events` SSE 推送 |
| **CLI 运行时** | TypeScript + `tsx` / 编译产物（挂载为 `npm run band-zero` 及 `npx band-zero`） | 零交互阻塞，支持 `--json` 机器可读输出 |

---

## 3. 核心数据结构设计（Score Schema v2）

### 3.1 存储组织
每个作品对应 `projects/` 下的一个独立目录，避免所有曲子耦合在单个大文件中：

```text
projects/
├── cocoon-rebirth/
│   └── score.json
├── astral-chronicle/
│   └── score.json
├── secret-jay/
│   └── score.json
└── my-new-song/
    └── score.json
```

- 项目 ID（目录名）：`kebab-case` 唯一标识（正则 `^[a-z0-9][a-z0-9-]{0,63}$`）。
- 写入策略：所有写入必须先写入同目录临时文件 `score.json.tmp.<pid>`，落盘后再 `fs.rename` 原子替换 `score.json`，防止前端监听器读到残缺 JSON。

### 3.2 时间系统设计（Beat-First）
v2 放弃 v1 的“绝对秒数”记谱法，全面采用**音乐拍数（Beat）**作为规范时间单位：
- `startBeat`：从 `0` 开始的浮点拍数（如 4/4 拍中，第 1 小节第 1 拍为 `0`，第 2 小节第 1 拍为 `4`，十六分音符步进为 `0.25`）。
- `durationBeats`：音符持续拍数（须 `> 0`）。
- **变速支持（`tempoMap`）**：支持全曲固定 BPM，也支持分段线性渐慢/渐快（`ritardando` / `accelerando`，平滑兼容 v1 中的《星穹纪元》《破茧》《不能说的秘密》《彩虹》等渐慢尾奏与多乐章变速）。
- **运行时编译**：前端与导出引擎共用同一套确定性时间编译器 `compileTimeline(score)`，将任意 `beat` 精确映射为 `seconds`，确保实时播放、谱面播放头、WAV 导出和 MIDI 导出 100% 同步。

### 3.3 `score.json` 完整 Schema 定义

```jsonc
{
  "schemaVersion": 2,
  "id": "sunset-drive",
  "meta": {
    "title": "Sunset Drive",
    "subtitle": "City Pop · 仲夏夜海滨律动",
    "composer": "Band Zero",
    "genre": "City Pop",
    "description": "五件套都市流行乐队编配，轻快电钢琴与律动贝斯领衔。",
    "createdAt": "2026-12-23T08:30:00.000Z",
    "updatedAt": "2026-12-23T08:45:00.000Z"
  },
  "timing": {
    "bpm": 112,
    "timeSignature": { "numerator": 4, "denominator": 4 },
    "keySignature": "F major",
    "tempoMap": [
      // 可选；若省略则全曲使用 timing.bpm
      // curve: "step"（瞬时切速） | "linear"（平滑渐快/渐慢）
      { "startBeat": 0, "endBeat": 128, "startBpm": 112, "endBpm": 112, "curve": "step" },
      { "startBeat": 128, "endBeat": 144, "startBpm": 112, "endBpm": 92, "curve": "linear" }
    ]
  },
  "sections": [
    // 可选曲式段落标记，用于谱面顶部展示 & Agent 局部编辑定位
    { "id": "intro", "name": "Intro", "startBeat": 0, "endBeat": 16, "color": "#6366f1" },
    { "id": "verse-1", "name": "Verse 1", "startBeat": 16, "endBeat": 48, "color": "#0ea5e9" },
    { "id": "chorus-1", "name": "Chorus 1", "startBeat": 48, "endBeat": 80, "color": "#f59e0b" }
  ],
  "tracks": [
    {
      "id": "track-piano",
      "instrument": "grand-piano",
      "name": "Grand Piano",
      "mix": {
        "volume": 0.85,     // 0.0 ~ 1.0，由 Agent 设定
        "pan": -0.15,       // -1.0 (左) ~ +1.0 (右)
        "reverbSend": 0.25  // 0.0 ~ 1.0
      },
      "notes": [
        {
          "startBeat": 0,
          "durationBeats": 2,
          "pitch": "F4",           // 支持标准音名 ("C4", "F#3", "Bb5") 或 MIDI 整数 (0..127)
          "velocity": 0.78,        // 0.05 ~ 1.0
          "articulation": "normal" // 可选: "normal" | "legato" | "staccato" | "accent"
        }
      ],
      "controls": {
        // 仅支持延音踏板的乐器（如钢琴/电钢琴）使用
        "sustain": [
          { "beat": 0, "down": true },
          { "beat": 3.9, "down": false }
        ]
      }
    },
    {
      "id": "track-drums",
      "instrument": "drum-kit",
      "name": "Acoustic Drums",
      "mix": { "volume": 0.9, "pan": 0.0, "reverbSend": 0.15 },
      "notes": [
        { "startBeat": 0, "durationBeats": 0.25, "drum": "kick", "velocity": 0.92 },
        { "startBeat": 0, "durationBeats": 0.25, "drum": "hihat_closed", "velocity": 0.65 },
        { "startBeat": 1, "durationBeats": 0.25, "drum": "snare", "velocity": 0.88 }
      ]
    }
  ]
}
```

### 3.4 规范化校验规则
- 旋律轨道的每个 `note` 必须包含有效 `pitch`（音名自动归一化为 MIDI 整数参与校验，同时保留或统一显示标准音名），不允许同时出现 `drum`。
- 打击乐轨道（`drum-kit`）的每个 `note` 必须包含在注册表白名单内的 `drum` 键名（不允许使用任意音高）。
- 音域校验：若音符超出乐器物理推荐音域，CLI 发出明确 `warning`（若超出 MIDI 0–127 合法范围则直接 `error` 拦截）。
- 排序规范：落盘前 CLI 自动将 `tracks[].notes` 按 `startBeat` 升序、`controls.sustain` 按 `beat` 升序排列，保证播放调度器零排序开销。

---

## 4. 内置乐器库与离线音频引擎设计

### 4.1 内置乐器注册表（27 种）
通过统一的 `InstrumentRegistry` 管理乐器元数据（ID、展示名称、分类、专属图标 ID、主题色、推荐音域、是否打击乐、GM Program 映射、默认混音参数、发声引擎类型）：

| # | Instrument ID | 名称 | 分类 | 推荐音域 | GM 映射 | 发声引擎方案 | 典型用途 |
| :-: | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | `grand-piano` | 音乐会三角钢琴 | 键盘 | A0–C8 (21–108) | Prog 0 | **v1 物理建模升级版**（或本地采样） | 独奏、主奏、和声支柱（支持延音踏板） |
| 2 | `electric-piano` | 电钢琴 (Rhodes) | 键盘 | E1–E7 (28–100) | Prog 4 | 本地 SoundFont 采样 | Pop / R&B / Lo-Fi / Jazz 和声与旋律 |
| 3 | `acoustic-guitar` | 原声木吉他 | 弹拨 | E2–E6 (40–88) | Prog 25 | 本地 SoundFont 采样 | 民谣/流行分解和弦与节奏扫弦 |
| 4 | `electric-guitar` | 电吉他 (Clean/Lead) | 弹拨 | E2–E6 (40–88) | Prog 27 | 本地 SoundFont 采样 + 轻箱体滤波 | 流行/摇滚节奏切音与电吉他 Solo |
| 5 | `electric-bass` | 电贝斯 | 低音 | E1–G4 (28–67) | Prog 33 | 本地 SoundFont 采样 | 乐队低音根音与 Groove 律动 |
| 6 | `drum-kit` | 原声爵士套鼓 | 打击 | 11 种标准鼓件 | Ch 10 Kit 0 | 本地 SoundFont 采样（含合成兜底） | 全风格核心鼓组节奏 |
| 7 | `strings-ensemble` | 弦乐合奏 | 管弦 | C2–C7 (36–96) | Prog 48 | 本地 SoundFont 采样 | 抒情铺底、影视配乐、高潮推进 |
| 8 | `violin` | 独奏小提琴 | 管弦 | G3–E7 (55–100) | Prog 40 | 本地 SoundFont 采样 | 抒情/古典/影视高音主旋律 |
| 9 | `cello` | 独奏大提琴 | 管弦 | C2–A5 (36–81) | Prog 42 | 本地 SoundFont 采样 | 温暖中低音旋律、室内乐对位 |
| 10 | `flute` | 长笛 | 木管 | C4–D7 (60–98) | Prog 73 | 本地 SoundFont 采样 | 清亮华彩、空气感旋律与点缀 |
| 11 | `synth-pad` | 合成氛围垫音 | 合成 | C2–C7 (36–96) | Prog 89 | **本地 Web Audio 多振荡器立体声合成** | 现代电子、氛围铺底、空间层次 |
| 12 | `synth-lead` | 合成主音 | 合成 | C3–C7 (48–96) | Prog 81 | **本地 Web Audio 减法/FM 合成** | 电子、Synthwave、强辨识度 Hook 主音 |
| 13 | `viola` | 中提琴 | 弦乐 | C3–E6 (48–88) | Prog 41 | 本地 SoundFont 采样 | 中声部对位、连接高低弦乐。 |
| 14 | `contrabass` | 低音提琴 | 弦乐 | E1–C4 (28–60) | Prog 43 | 本地 SoundFont 采样 | 以实音记谱，承托低音线与八度加厚。 |
| 15 | `pizzicato-strings` | 拨弦弦乐 | 弦乐 | C2–E6 (36–88) | Prog 45 | 本地 SoundFont 采样 | 短促的拨奏脉冲、轻巧的节奏型。 |
| 16 | `harp` | 竖琴 | 弹拨 | C1–G7 (24–103) | Prog 46 | 本地 SoundFont 采样 | 分解和弦、滑奏和段落过渡。 |
| 17 | `french-horn` | 圆号 | 铜管 | A#1–F5 (34–77) | Prog 60 | 本地 SoundFont 采样 | 中音区长线条、和声与主题再现。 |
| 18 | `trumpet` | 小号 | 铜管 | F#3–A#5 (54–82) | Prog 56 | 本地 SoundFont 采样 | 高音区号角动机与高潮重音。 |
| 19 | `trombone` | 长号 | 铜管 | E2–C5 (40–72) | Prog 57 | 本地 SoundFont 采样 | 中低音和声与有力的节奏重音。 |
| 20 | `tuba` | 大号 | 铜管 | E1–A#3 (28–58) | Prog 58 | 本地 SoundFont 采样 | 铜管低音基础与宽阔的终止式。 |
| 21 | `oboe` | 双簧管 | 木管 | A#3–G6 (58–91) | Prog 68 | 本地 SoundFont 采样 | 清晰的独奏旋律与木管问答。 |
| 22 | `clarinet` | 单簧管 | 木管 | D3–G6 (50–91) | Prog 71 | 本地 SoundFont 采样 | 温暖的低音区与流动的中高音旋律。 |
| 23 | `bassoon` | 大管 | 木管 | A#1–D#5 (34–75) | Prog 70 | 本地 SoundFont 采样 | 木管低声部、低音对位和跳进。 |
| 24 | `timpani` | 定音鼓 | 有音高打击乐 | D2–A3 (38–57) | Prog 47 | 本地 SoundFont 采样 | 用音高写重击和滚奏，适合强调根音或属音。 |
| 25 | `tubular-bells` | 管钟 | 有音高打击乐 | C4–F5 (60–77) | Prog 14 | 本地 SoundFont 采样 | 长余音钟声，突出段落转折。 |
| 26 | `glockenspiel` | 钟琴 | 有音高打击乐 | G5–C8 (79–108) | Prog 9 | 本地 SoundFont 采样 | 高音闪光、旋律点缀与八度加色。 |
| 27 | `choir` | 合唱团 | 人声 | E2–C6 (40–84) | Prog 52 | 本地 SoundFont 采样 | 无词元音合唱，适合分声部长音与和声。 |

轨道数按作品需要决定。同一乐器可分配给多个独立声部，每轨有唯一 ID、名称和混音参数。音高使用实际发声音高。仅套鼓用 `drum` 事件和打击乐音色库。定音鼓、管钟与钟琴使用 `pitch`、普通音色库和独立旋律通道。合唱团提供无词元音采样。

#### 鼓组（`drum-kit`）标准映射表（兼容 GM Percussion Channel 10）

| `drum` 标识 | 名称 | 谱面简标 | GM MIDI |
| :--- | :--- | :---: | :---: |
| `kick` | 底鼓 (Bass Drum) | `BD` | 36 |
| `snare` | 军鼓 (Acoustic Snare) | `SD` | 38 |
| `rimshot` | 边击 (Side Stick) | `RS` | 37 |
| `clap` | 拍手 (Hand Clap) | `CP` | 39 |
| `hihat_closed` | 闭合踩镲 | `CH` | 42 |
| `hihat_open` | 开放踩镲 | `OH` | 46 |
| `tom_low` | 低音嗵鼓 | `TL` | 45 |
| `tom_mid` | 中音嗵鼓 | `TM` | 47 |
| `tom_high` | 高音嗵鼓 | `TH` | 50 |
| `crash` | 吊镲 (Crash Cymbal) | `CR` | 49 |
| `ride` | 叮叮镲 (Ride Cymbal) | `RD` | 51 |

### 4.2 离线优先的混合音频架构
1. **本地音色资产策略**：
   - 将开源可商用的轻量化 SoundFont（如精简裁剪仅含上述乐器的 `.sf2`/`.sf3` 音色库，目标体积控制在 **5–15 MB** 以内）直接内置于项目 `public/soundfonts/` 目录中，由本地 Vite/Node 服务静态托管。
   - **离线保证**：所有 27 种默认乐器完全不请求外部 CDN，断网环境开箱即用；仅在未来用户主动扩展第三方大型采样包且本地未缓存时，才允许通过显式配置回退至 CDN。
2. **音频引擎管线**：
   - **发声层**：
     - 采样引擎：使用 `soundfont2` 加载本地 `TimGM6mb.sf2`，按需解码缓存。
     - 物理建模钢琴：v1 的 `PianoAudioEngine.ts` 已重构为 [PianoPhysicalEngine.ts](../src/audio/PianoPhysicalEngine.ts)。`scheduleNote` 按音频时钟指定起音与释放时间，支持实时播放和离线合成。
     - 内置合成器：`SynthPadEngine`、`SynthLeadEngine`（支持 detune 立体声锯齿/三角波、ADSR 包络、低通滤波调制）。
   - **混音总线（Master Mixer Graph）**：
     ```text
     Each Track Output ──▶ TrackGain(mix.volume) ──▶ StereoPanner(mix.pan)
                                                           ├──▶ DryBus ──┐
                                                           └──▶ ReverbSendGain(mix.reverbSend) ──▶ SharedHallConvolver ──┤
                                                                                                                         ▼
                                                                                                          MasterCompressor/Limiter ──▶ MasterVolume ──▶ Destination
     ```
   - **高精度 Lookahead 调度器（`BandZeroAudioEngine`）**：
     - 定时器每 `25ms` 轮询一次，将未来 `150ms` 窗口内的所有轨道音符与踏板事件提前排程到 `AudioContext` 硬件时钟；
     - 播放头位置由 `ctx.currentTime - playbackOriginTime + seekOffsetSec` 计算并通过 `requestAnimationFrame` 驱动 UI 渲染，保证**视觉播放头与声音绝对零漂移**；
     - 支持 `play()`、`pause()`、`stop()`、`seek(seconds)`、`setLoop(enabled)`、`setMasterVolume(vol)`；Seek 或 Stop 时优雅淡出并释放所有在响声部，避免爆音（Click/Pop）。

### 4.3 离线导出引擎
1. **导出 `.wav`**：
   - 实例化 `OfflineAudioContext(2, sampleRate * totalDurationWithTail, 44100)`；
   - 复用完全相同的混合发声管线，将整首乐曲的全部事件一次性排入 `OfflineAudioContext` 渲染为 `AudioBuffer`；
   - 编码为 16-bit PCM Stereo `.wav` Blob 并触发浏览器下载（文件名为 `<project-id>.wav`），渲染过程在界面显示进度状态。
2. **导出 `.mid`**：
   - 编码为标准 **SMF Type-1（Multi-Track）**，分辨率 `480 PPQ`；
   - Track 0 写入曲名、拍号（Time Signature）、调号（Key Signature）及完整 `tempoMap` 速度事件；
   - 后续每条乐器轨道映射为独立 MIDI Track，写入对应 GM Program Change、CC7（音量）、CC10（声像）、CC64（延音踏板），`drum-kit` 自动映射至 MIDI Channel 10；触发下载 `<project-id>.mid`。每端口可独立容纳 15 条有音高轨和 1 条套鼓轨，超出时为每轨写入 MIDI Port 元事件（FF 21），最多 128 个端口。忽略端口的播放器可能出现音色或控制器冲突，建议用 WAV 试听。

---

## 5. 前端页面与交互设计

### 5.1 视觉风格与信息架构
- **整体美学**：现代深色录音室/谱面观察台风格（Dark Studio Minimalism），克制、锐利、高对比度，把视觉焦点 100% 留给作品信息和色彩分明的多轨音符。
- **路由结构（2 个核心页面）**：
  - `/` — **作品库首页（Projects Dashboard）**
  - `/projects/:id` — **作品谱面与试听页（Score & Playback Studio）**

### 5.2 页面一：作品库首页（Projects Dashboard）
- **顶部栏**：产品标识（Band Zero）、搜索框（按标题/风格/乐器筛选）、排序切换（最近更新 / 名称）、`+ 新建项目` 按钮、连接状态指示灯（显示本地同步服务已就绪）。
- **作品卡片网格**：每个项目展示：
  - 作品标题与副标题/风格标签（如 `City Pop`、`影视配乐`）
  - 音乐参数摘要：时长（`03:36`）、`BPM`、拍号（`4/4`）、调号（`C Major`）、小节数
  - **乐器阵容徽章组**：以精致矢量图标列表展示该作品当前包含的全部乐器（一眼看出是钢琴独奏还是五件套乐队）
  - 最后更新时间
  - **卡片操作**：点击卡片进入详情页；右上角极简菜单提供 `重命名`、`复制项目`、`删除项目`（需二次确认弹窗）。
- **新建空白项目弹窗**：仅需填写项目标题（自动生成可编辑的 `id` slug）、可选风格/简介、初始 BPM 与拍号；创建后提示用户“可在外部 Agent 中针对项目 `<id>` 开始作曲”，并支持直接进入作品详情页等待 Agent 推送。
- **空状态引导**：当某项目尚无轨道或全部项目为空时，给出清晰的 CLI/Agent 引导提示（展示当前项目 ID，便于直接对 Agent 下达“给 `<id>` 创作一首……”的指令）。

### 5.3 页面二：作品谱面与试听页（Score & Playback View）

```text
+---------------------------------------------------------------------------------------------------+
| [← 返回]  星穹纪元（原创） · 68–98 BPM · 4/4 · D Minor       [导出 WAV] [导出 MIDI]  [● 同步已连接] |
+---------------------------------------------------------------------------------------------------+
| [▶ 播放/暂停] [■ 停止] [↻ 循环]   01:12 / 04:15  [=======●----------------]   🔊 [====●--]  [- 缩放 +] [全览] |
+-------------------+-------------------------------------------------------------------------------+
|  乐器轨道 (只读)   |  [Intro]          [Verse 1]                         [Chorus 1]                |
|                   |  |1   |2   |3   |4   |5   |6   |7   |8   |9   |10  |11  |12  |13  |14  |15    |
+-------------------+---------------------------▲ (贯穿全轨播放头)-----------------------------------+
| [🎹] Grand Piano  |  ████  ██  ██████         │  ███C4██   ██E4██  ████G4████                     |
|      88键三角钢琴  |     ██    ██  ████        │     ██G3██    ████B3████                          |
+-------------------+---------------------------┼---------------------------------------------------+
| [🎸] Electric Bass|  ██████    ██████         │  ████F2████      ████G2████                       |
|      电贝斯        |        ██        ██       │            ██C2██          ██D2██                 |
+-------------------+---------------------------┼---------------------------------------------------+
| [🥁] Drum Kit     |  CR ◆                    │  CH • • • • • • • •                               |
|      原声套鼓      |  SD     ◇       ◇         │  SD     ◇       ◇                                 |
|                   |  BD ●   ●   ●   ●         │  BD ●   ●   ●   ●                                 |
+-------------------+---------------------------┼---------------------------------------------------+
| [🎻] Strings      |                           │  ███████████████ A4 ███████████████               |
|      弦乐合奏      |                           │  ███████████████ E4 ███████████████               |
+-------------------+---------------------------┴---------------------------------------------------+
```

#### 核心展示规范（最佳谱面方案：紧凑只读多轨 Piano-Roll + 音名内联标注 + 鼓件分槽）
1. **严格只读原则**：
   - 左侧乐器栏仅呈现：**专属乐器 SVG 图标**、**轨道名称**、**乐器类型与音符计数/音域微信息**；**绝不出现**静音（M）、独奏（S）、音量推子、添加/删除乐器按钮。
2. **多轨严格时间对齐**：
   - 顶部时间标尺与所有乐器轨道共享同一横向滚动坐标轴（按“每拍像素数 `pxPerBeat`”统一换算），小节线（粗）与拍线（细）垂直贯穿全部轨道。
   - 顶部标尺上方展示 `sections` 曲式段落色条（如 `Intro`、`Verse`、`Chorus`），点击标尺任意位置可直接 **Seek 跳转播放头**。
3. **旋律/和声乐器行渲染策略**：
   - **自动音域适配**：每条轨道根据自身实际音符的 `[minMidi, maxMidi]`（加适量上下留白，最小跨度保证 12 半音以免单音条过粗）独立计算行内纵轴映射，既保证高音在上、低音在下的直观音高轮廓，又避免大片空白。
   - **音符块视觉编码**：
     - 水平起点与长度 = `startBeat` 与 `durationBeats`；
     - 颜色 = 所属乐器的专属色系（视觉上区分不同声部），明度/饱和度随 `velocity`（力度）平滑变化；
     - **音名可见性（LOD）**：当横向缩放使得音符块宽度 `≥ 26px` 且高度 `≥ 13px` 时，直接在色块内部居中/左对齐渲染音名（如 `C4`、`F#4`）；任意缩放下鼠标悬浮（Hover）音符块时，显示轻量化浮层（音名、MIDI 号、所在小节与拍位、时值拍数、力度百分比）。
   - **延音踏板指示**：对于包含 `controls.sustain` 的钢琴/电钢琴轨道，在轨道最底部用一条纤细半透明光带呈现踏板踩下区间（纯只读视觉提示）。
4. **打击乐（`drum-kit`）行渲染策略**：
   - 纵轴自动仅列出该曲目实际使用到的鼓件亚行（自上而下按频率习惯排布：Crash/Ride → Hi-Hat → Tom → Snare/Clap → Kick），左侧边缘显示紧凑鼓件缩写（`CR`、`CH`、`SD`、`BD` 等）。
   - 每个打击事件用清晰几何标记绘制（底鼓圆点、军鼓菱形、镲片叉形/三角），大小与亮度随力度变化，Hover 显示完整鼓件名与拍位。
5. **播放态动态反馈**：
   - 播放时垂直播放头平滑推进；提供轻量自动跟随滚动（用户手动滚屏查看其他段落时暂停强制跟随，避免抢控制权）。
   - 播放头扫过的正在发声音符高亮发光（Glow），同时该轨道最左侧的乐器图标呈现柔和脉冲高亮，直观反映此刻“哪些乐器正在齐奏、分别在奏什么音”。
6. **Agent 实时变更反馈**：
   - 当前正在浏览的项目收到 Agent 更新推送时：
     - 若处于停止/暂停状态：立即静默刷新轨道与谱面，弹出轻提示 Toast（例如“作品已更新：新增 `strings-ensemble`，共 4 轨 1,240 音符”）。
     - 若正在播放：平滑停止当前播放并刷新谱面，弹出提示告知“作品已由 Agent 更新，点击播放试听最新版本”。
   - 若正在浏览的项目被外部删除：提示并返回首页作品列表。

---

## 6. Agent 协同体系设计（CLI + Skills + 实时同步）

### 6.1 本地服务与同步协议
本地 Node 服务（开发态嵌入 Vite Middleware，构建后可通过 `npm run start` 独立运行）暴露以下接口：

| 接口 | 方法 | 用途 |
| :--- | :---: | :--- |
| `/api/instruments` | `GET` | 返回系统内置全部乐器注册表元数据 |
| `/api/projects` | `GET` | 扫描 `projects/*/score.json`，返回项目摘要列表 |
| `/api/projects` | `POST` | 创建空项目（写 `projects/<id>/score.json`） |
| `/api/projects/:id` | `GET` | 读取指定项目完整 `score.json` |
| `/api/projects/:id` | `PATCH` | 更新项目基础元信息（用于前端重命名等） |
| `/api/projects/:id/duplicate` | `POST` | 复制现有项目生成新项目 |
| `/api/projects/:id` | `DELETE` | 删除指定项目目录 |
| `/api/events` | `GET (SSE)` | 实时推送事件：`project:created`、`project:updated`、`project:deleted` |

> **关键设计**：Agent 端 CLI **不强依赖**本地 Web 服务是否启动——CLI 直接原子读写 `projects/` 磁盘文件即可完成全部作曲与校验；只要前端服务处于运行状态，其内置的文件监听器（debounce ~120ms）会自动捕捉变化并通过 SSE 推送给全部打开的浏览器标签页。

### 6.2 `band-zero` CLI 命令规范
在仓库根目录运行 `npm run band-zero -- <cmd>` 或 `npx band-zero <cmd>`。下表用 `band-zero` 简写命令入口。命令以非交互方式运行，支持 `--json` 输出，校验失败时返回非零退出码和错误位置。

| 命令 | 说明 | 典型使用场景 |
| :--- | :--- | :--- |
| `band-zero instruments [--json]` | 列出全部可用乐器 ID、推荐音域、鼓件映射、是否支持踏板 | Agent 作曲前查询乐器能力 |
| `band-zero project list [--json]` | 列出所有现有项目 ID、标题、乐器列表与总小节数 | Agent 了解已有作品 |
| `band-zero project create <id> --title <t> [--bpm 120] [--meter 4/4] [--key "C major"] [--genre ...]` | 初始化新项目 | 开始创作一首新歌 |
| `band-zero project delete <id>` | 删除指定项目 | 清理废弃作品 |
| `band-zero score summary <id> [--json]` | 输出低 Token 消耗的结构化总览（曲式段落、轨道列表、每轨音符数/音域/起止小节） | **修改已有作品前必用**，避免读爆上下文 |
| `band-zero score inspect <id> --track <trackId> [--bars 17-32] [--json]` | 查看指定轨道在指定小节范围内的音符与踏板详情 | 精确定位需修改的乐句 |
| `band-zero score apply <id> --file <path>`（或 stdin） | 整曲写入并强校验（支持标准 `score.json`） | 初次生成整首作品或脚本编译落盘 |
| `band-zero track add <id> --instrument <inst> --name <name> [--track-id <tid>] [--file <notes.json>]` | 新增一件乐器轨道（可同时导入该轨音符） | 给现有曲目加贝斯/鼓/弦乐等 |
| `band-zero track remove <id> --track <trackId>` | 删除指定乐器轨道 | 移除不需要的乐器 |
| `band-zero track patch <id> --track <trackId> --mode <replace\|replace-bars\|append\|remove-bars> [--bars 17-24] --file <patch.json>` | 对单条轨道进行全轨替换或**按小节区间精准局部修改** | “把副歌第 17–24 小节的钢琴改得更有张力” |
| `band-zero score update-meta <id> [--title ...] [--bpm ...] [--key ...]` | 更新作品元信息、全局速度或段落定义 | 调整整体 BPM、补充曲式标记 |
| `band-zero score validate <id> [--json]` | 运行完整 Schema 校验 + 乐理/声部体检（检查空轨、超音域、无效拍值、轨道长度严重失衡、重叠同音警告） | 作曲或改曲完成后的最终质量把关 |

### 6.3 跨 Agent Skill 规范
为保证用户使用 `pi`、`codex`、`antigravity` 等不同 Agent 打开项目目录时均可无缝发现和遵循同一套创作工作流：
1. **标准 Skill 目录**：Skill 名称为 `band-zero`，主文件为 `skills/band-zero/SKILL.md`，自动发现目录为 `.agents/skills/band-zero/`（并附带 `references/arrangement-guide.md` 与 `references/schema-cheatsheet.md`）。
2. **根目录 `AGENTS.md` 同步更新**：在根目录 `AGENTS.md` 精炼声明项目结构、核心 CLI 命令速查以及指向 `skills/band-zero/SKILL.md` 的工作流入口。
3. **Skill 内置核心编曲工作流**：
   - **新曲创作 SOP**：
     1. 运行 `band-zero instruments --json` 确认可用乐器与音域；
     2. 规划音乐蓝图：曲风、调性、BPM、拍号、曲式结构（Intro / Verse / Chorus / Bridge / Outro）、和弦进行与声部分工（低音层 / 节奏层 / 和声层 / 旋律层）；
     3. 鼓励用临时脚本（如 Node/TS/Python 脚本）程序化生成复杂织体、人性化力度起伏（Humanization）与延音踏板，再通过 `band-zero score apply` 校验并原子落盘（避免纯手工拼接数千行 JSON 引发节奏漂移与语法错误），完成后清理临时脚本；
     4. 运行 `band-zero score validate <id>` 确认零错误，告知用户作品已推送到前端页面、可点击播放试听。
   - **旧曲修改 SOP**：
     1. 先运行 `band-zero score summary <id>` 与 `band-zero score inspect <id> --track ... --bars ...` 精确理解现有结构；
     2. 仅使用 `band-zero track add/remove/patch` 精准修改目标轨道或目标小节区间，不破坏其他轨道与段落；
     3. 运行 `band-zero score validate <id>` 确认通过。

---

## 7. v1 现有资产迁移与清理计划

### 7.1 彻底移除的 v1 资产
- 卸载依赖：`three`、`@types/three`
- 删除目录与文件：
  - `src/scene/`（`GrandPianoBuilder.ts`、`PianoScene.ts`、`materials.ts`）
  - `public/assets/sheet-music.jpg`、`public/assets/studio-backdrop.jpg`（仅用于 3D 钢琴场景背景）
  - v1 专属的电脑键盘弹奏、Web MIDI 实时输入、3D 相机视角与踏板手动按钮代码

### 7.2 保留与迁移的 v1 曲目（7 首 → 7 个独立项目）
编写一次性迁移脚本，将 v1 的 `src/piano/demoPieces.ts` 中的全部 7 首现有曲目转换为标准 v2 `projects/<id>/score.json`，保留原始音乐表现力（含精确 `tempoMap` 变速曲线、段落 `sections` 与延音踏板 `controls.sustain`），迁移完成后可移除旧的 `src/piano/` 构建代码：

| 迁移后 Project ID | 作品标题 | 副标题 / 风格 | 初始轨道 | 关键特征保留 |
| :--- | :--- | :--- | :--- | :--- |
| `cocoon-rebirth` | 破茧 · 破晓之时（原创） | 影视配乐 · 逆境破茧重生 (c#小调转E大调) | `grand-piano` | 6 段影视配乐 Cue 段落 + 分段渐变速 `tempoMap` + 踏板 |
| `astral-chronicle` | 星穹纪元（原创） | 原创宏大叙事交响钢琴曲 · d小调转D大调 | `grand-piano` | 6 乐章段落标记 + 62–98 BPM 动态 `tempoMap` + 尾奏渐慢 |
| `secret-jay` | 不能说的秘密（完整版） | 周杰伦 · G大调钢琴独奏 | `grand-piano` | 完整 Intro–Outro 曲式段落 + 74 BPM + 尾奏渐慢 |
| `rainbow-jay` | 彩虹（完整版） | 周杰伦 · C大调钢琴独奏 | `grand-piano` | 完整曲式段落 + 77 BPM + 尾奏渐慢 |
| `gymnopedie` | Gymnopédie No. 1 | Erik Satie · 3/4 抒情小品 | `grand-piano` | 3/4 拍抒情声部与完整延音踏板 |
| `clair-de-lune` | Clair de Lune | Claude Debussy · 印象派钢琴 | `grand-piano` | 柔和声部力度与踏板共鸣 |
| `chromatic-88` | 88 键全音域试音 | A0 — C8 Chromatic | `grand-piano` | 全音域 88 键音准与音色回归验证基准 |

> 补充：额外内置 **1 首多乐器示范乐队曲目**（包含钢琴 + 贝斯 + 鼓组 + 弦乐等 4–5 件乐器），作为 v2 多轨谱面渲染、多乐器合奏同步与导出功能的直观验收样例。

---

## 8. 推荐仓库目录结构

```text
band-zero/
├── AGENTS.md                         # 根目录 Agent 总指引（兼容 pi / codex / antigravity）
├── .agents/skills/band-zero/         # 供 Agent 自动发现的 Skill 副本
├── skills/
│   └── band-zero/
│       ├── SKILL.md              # 作曲/编曲/改曲标准工作流 Skill
│       └── references/           # Schema 速查与编曲配器参考
├── docs/
│   ├── init-idea.md                  # v1 初始想法留档
│   └── product-spec.md               # 本文档（v2 产品设计规格）
├── projects/                         # 所有作品的本地单一数据源（每项目一目录）
│   ├── cocoon-rebirth/score.json
│   ├── astral-chronicle/score.json
│   ├── secret-jay/score.json
│   ├── rainbow-jay/score.json
│   ├── gymnopedie/score.json
│   ├── clair-de-lune/score.json
│   └── chromatic-88/score.json
├── public/
│   └── soundfonts/                   # 离线内置轻量 SoundFont 音色资源
├── cli/
│   ├── band-zero.mjs                 # band-zero 命令入口
│   └── band-zero.ts                  # 子命令实现
├── server/
│   ├── projectStore.ts               # projects/ 原子读写、扫描与管理逻辑
│   ├── fileWatcher.ts                # 文件变更监听与 SSE 事件广播
│   └── apiMiddleware.ts              # Vite 插件与独立生产服务共用的 HTTP/SSE 中间件
├── src/
│   ├── shared/
│   │   ├── schema.ts                 # Zod Score Schema 与类型定义（前端/后端/CLI 共享）
│   │   ├── instruments.ts            # 27 种乐器注册表与鼓件映射定义
│   │   ├── musicTheory.ts            # 音名↔MIDI 转换、音域工具
│   │   └── timeline.ts               # Beat↔Seconds 变速编译引擎
│   ├── audio/
│   │   ├── BandZeroAudioEngine.ts    # 混音总线、Lookahead 高精度多轨调度器
│   │   ├── PianoPhysicalEngine.ts    # 从 v1 升级的物理建模三角钢琴引擎
│   │   ├── SoundfontEngine.ts        # 离线 SoundFont 多乐器采样引擎
│   │   ├── SynthEngine.ts            # Synth Pad / Synth Lead 内置 Web Audio 合成器
│   │   └── export/
│   │       ├── wavExporter.ts        # OfflineAudioContext 离线渲染 .wav
│   │       └── midiExporter.ts       # SMF Type-1 .mid 多轨编码器
│   ├── components/
│   │   ├── icons/InstrumentIcon.tsx  # 27 种乐器专属矢量 SVG 图标
│   │   ├── layout/                   # 顶栏与通用组件
│   │   ├── projects/                 # 项目卡片、新建/重命名/删除弹窗
│   │   └── score/
│   │       ├── TransportBar.tsx      # 极简播控栏（播放/暂停/停止/Seek/Loop/音量/缩放）
│   │       ├── TimelineRuler.tsx     # 顶部段落标签、小节标尺与点击 Seek
│   │       ├── TrackLaneCanvas.tsx   # Canvas 2D 只读 Piano-Roll & 鼓件分槽渲染器
│   │       └── ScoreViewer.tsx       # 多轨容器、同步滚动与播放头联动
│   ├── pages/
│   │   ├── ProjectsPage.tsx          # 作品库首页
│   │   └── ProjectDetailPage.tsx     # 作品谱面与试听页
│   ├── hooks/
│   │   └── useProjectSync.ts         # SSE 实时同步订阅 Hook
│   └── main.tsx
├── package.json
└── vite.config.ts
```

---

## 9. 分阶段实施路线图

| 阶段 | 目标与交付物 |
| :--- | :--- |
| **Phase 1：基础架构与 Schema** | 引入 React + Tailwind + Zod，移除 `three` 与 3D 场景；完成 `src/shared/`（Score Schema、乐器注册表、Beat↔Seconds 时间轴编译器）与 `server/`（项目 CRUD API + 文件监听 SSE）。 |
| **Phase 2：现有曲目迁移** | 编写迁移脚本将 v1 全部 7 首钢琴曲完整无损转为 `projects/*/score.json`，并创建 1 首多乐器示范曲验证多轨结构。 |
| **Phase 3：离线多乐器音频与导出引擎** | 内置离线 SoundFont 资源；升级 v1 钢琴引擎支持精确 `audioTime` 与 `OfflineAudioContext`；实现 27 种乐器发声、Lookahead 调度器、Seek/Loop、以及 `.wav` 与 `.mid` 导出。 |
| **Phase 4：前端只读多轨谱面与项目管理** | 完成作品库首页与作品详情页；实现 Canvas 高性能多轨只读 Piano-Roll、鼓件分槽、音名内联标注、播放高亮、缩放与 SSE 实时热更新反馈。 |
| **Phase 5：Agent CLI 与 Skill 闭环** | 实现 `band-zero` 全套 CLI 命令与校验体检；编写 `skills/band-zero/SKILL.md` 并更新 `AGENTS.md`；端到端联调验证“Agent 创作 → 前端自动更新 → 点击播放 & 导出 → Agent 局部修改 → 前端同步更新”完整链路。 |

---

## 10. 核心验收标准（Acceptance Criteria）

1. **离线可用性**：断开互联网连接后启动本地应用，所有 27 种内置乐器均能正常加载、发声并完成 `.wav` 离线渲染导出，无必须依赖外部 CDN 的报错。
2. **多乐器合奏同步**：在同时包含鼓组、贝斯、钢琴、弦乐的作品中连续播放及多次 Seek 跳转后，各乐器节奏严丝合缝，无明显漂移、爆音或音符残留（卡音）。
3. **谱面可读性与只读约束**：
   - 进入首页可正常浏览、创建、重命名、复制、删除项目；
   - 进入任意项目后，各乐器竖向排列，左侧明确显示乐器图标与名称，右侧能清晰看出对应时间点的音符（音名/时值/鼓件）且随播放实时高亮；
   - 界面中不存在任何供人工编辑音符、增删乐器或调节单轨混音的交互控件。
4. **Agent 端到端闭环**：
   - 通过 `band-zero` CLI 创建新项目、添加多种乐器、写入谱面并校验通过后，已打开的前端页面在 1 秒内自动同步展示新作品与全部轨道，点击播放即可发声；
   - 通过 `band-zero track patch` / `band-zero track add` / `band-zero track remove` 修改已有作品后，前端谱面与乐器列表即时更新，重新播放立即生效。
5. **导出一致性**：任意作品导出的 `.wav` 音频可被系统播放器正常播放且内容与网页试听一致；导出的 `.mid` 可被主流 DAW / 播放器正确识别多轨乐器、速度变化与鼓组声部。
6. **v1 作品完整性**：原有的 7 首钢琴演示曲均以独立项目形式出现在首页列表中，谱面展示与完整演奏听感不低于 v1 水准。
