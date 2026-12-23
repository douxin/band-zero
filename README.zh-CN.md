# <img src="public/band-zero.svg" width="32" height="32" alt=""> Band Zero（零号乐团）

[English](README.md) · **简体中文**

用自然语言告诉编程 Agent 你想听什么，在浏览器里试听它写出的音乐。你可以从一段钢琴独奏开始，逐步扩展成交响乐，也可以只改某个声部的四个小节。

Agent 通过 `band-zero` 命令行工具写入乐谱。网页自动同步，显示只读多轨钢琴卷帘谱，并用内置的 108 种乐器与音色合成音乐。**作品库初始为空，截图仅展示创作后的界面。**

![Band Zero《第一句回音 · 交响版》的 21 轨钢琴卷帘谱、播放控件及 WAV 和 MIDI 导出按钮](docs/images/band-zero-score.png)

[快速开始](#快速开始) · [用 Agent 创作](#用-agent-创作) · [乐器与音色](#乐器与音色) · [导出作品](#导出作品) · [命令行工具](#命令行工具) · [常见问题](#常见问题)

## 快速开始

安装自带 npm 的 [Node.js](https://nodejs.org/)（推荐 24 或 26 版），准备一个支持 Web Audio 的现代桌面浏览器。

1. 在 GitHub 仓库页点击 **Code → HTTPS**，复制仓库地址。把 `git clone <URL> band-zero` 中的 `<URL>` 换成复制的地址后执行。也可以直接下载 ZIP 并解压。
2. 在仓库根目录打开终端。如果使用上面的克隆命令，先执行 `cd band-zero`。确认目录下有 `package.json` 和 `projects/`，再运行以下命令。

   ```sh
   npm ci
   npm run dev
   ```

3. 保持终端运行，打开 [http://127.0.0.1:5173](http://127.0.0.1:5173)。如果 Vite 显示了其他端口，以终端输出的地址为准。
4. 用 **pi、Codex** 等 Agent 打开同一份仓库的根目录（包含 `AGENTS.md`）。点击网页上的**复制指令**，粘贴到 Agent 对话框并发送，或使用[下方的创作示例](#用-agent-创作)。

Agent 保存乐谱后，作品会自动出现在作品库。点击卡片上的播放按钮试听，或点击作品卡片进入谱面。按**空格键**播放或暂停，按 **Esc** 停止并回到起点，点击**全曲**查看整首作品。

在谱面左侧，点 **M** 静音，点 **S** 独奏。可同时独奏多轨，点击**重置 M/S** 恢复全部声部。重新加载谱面会清除这些设置。

在终端按 **Ctrl+C** 可以停止服务。下次使用时，在同一目录运行 `npm run dev` 即可。

## 用 Agent 创作

用 Codex、pi 或 Antigravity 等编程 Agent 打开**启动服务的同一份仓库**。在所选工具中完成登录或模型配置，允许它读取项目、写入文件和执行 npm 命令。保持网页打开，在 Agent 的对话框里发送指令。

### 1. 创作第一首曲子

把下面这段话发给 Agent。

> 请为一部科幻电影创作配乐。人类首次飞入太空，舷窗外的地球渐渐远去，浩瀚的星海在眼前展开。开场只听见微弱的心跳，随后让音乐层层铺开，展现宇宙的恢宏与辽阔。到高潮时，让最初的心跳化作坚定有力的节奏，传达人类面对未知时的勇气与坚韧，以及无畏探索的决心。

Agent 保存后，在作品库点击新作品的卡片，打开谱面并试听。留意开场的心跳节奏在高潮中是怎样变化的。

### 2. 只修改一个声部

在同一段对话中继续提出修改要求。

> 请只修改刚才这首配乐中表现心跳的声部。让开头的心跳更轻、更疏，进入高潮前逐渐增强，像是宇航员下定决心继续前行。其他声部保持不变，保存后重新校验乐谱。

页面显示**已同步**时，Agent 保存后谱面会自动更新。如果更新时正在播放，请再次点击播放，试听新版本。

作品库中已有作品时，点击顶部的**创作指南**可以再次查看并复制示例指令。

## 乐器与音色

从顶部导航进入 **乐器库**，按类别浏览，或输入中英文名称、乐器 ID 搜索。点击乐器旁的播放按钮试听几秒钟，点击图片查看音域、编配建议和音源说明。即使还没有作品，也能使用乐器库。

[乐器与音色目录](docs/instruments.md)按 11 个类别列出全部 108 种音色，包含中英文名称、乐器 ID、推荐音域、延音踏板支持、MIDI 编号和鼓件映射。创作时可以直接告诉 Agent 使用哪些乐器，例如“用古筝弹分解和弦，二胡在第二段接过主旋律”。

[演奏技法、动态与音源](docs/performance.md)介绍 14 种奏法、7 条自动化曲线和影视音效的写法。在乐器库打开「音源」，可导入本地 SF2 或分力度 WAV 采样，试听、播放和导出 WAV 时使用同一份设置。

所有音色均可离线使用。18 种中国民乐使用相近采样模拟，目录中逐项标注了基础音源。运行 `npm run band-zero -- instruments --json` 可查看当前乐器清单和默认混音参数。

## 导出作品

打开作品，点击播放控制区右侧的**导出**，选择格式。WAV 和 MIDI 始终导出全部音轨，忽略临时的静音和独奏设置。

| 按钮 | 输出内容 | 适用场景 |
| --- | --- | --- |
| **导出 WAV** | 44.1 kHz、16 位 PCM 立体声音频 | 直接分享、用作视频配乐 |
| **导出 MIDI** | 多轨 `.mid` 文件 | 在音乐制作软件中编辑音符、更换音色 |

MIDI 的实际音色取决于播放软件。大型编曲可能使用多个 MIDI 端口，如果播放器忽略端口信息，不同声部的音色可能冲突。想让别人听到 Band Zero 合成的效果，建议分享 WAV。

## 命令行工具

在仓库根目录另开一个终端，通过 `npm run band-zero -- <命令>` 或 `npx band-zero <命令>` 调用 CLI。作品库为空时，也可以运行以下命令。

```sh
npm run band-zero -- help
npm run band-zero -- project list
npm run band-zero -- instruments
```

以下命令以项目 ID `into-space` 和心跳声部的音轨 ID `heartbeat` 为例。先用 `project list` 查到实际项目 ID，再用 `score summary` 查到音轨 ID，替换示例中的对应值。

```sh
npm run band-zero -- score summary into-space
npm run band-zero -- score inspect into-space --track heartbeat --bars 1-4
npm run --silent band-zero -- score validate into-space --json
```

加上 `--json` 可以获得结构化输出，使用 `npm run --silent` 可以隐藏 npm 自身的提示信息。小节从 1 开始编号，范围包含首尾小节。音符位置从全曲第 0 拍开始计算，以四分音符为一拍。例如，4/4 拍的第 5 小节从第 16 拍开始。

<details>
<summary>不用 Agent，试着写入一段钢琴旋律</summary>

把以下内容保存为仓库根目录下的 <code>notes.json</code>。

```json
[
  { "startBeat": 0, "durationBeats": 1, "pitch": "D4", "velocity": 0.65 },
  { "startBeat": 1, "durationBeats": 1, "pitch": "F4", "velocity": 0.55 },
  { "startBeat": 2, "durationBeats": 2, "pitch": "A4", "velocity": 0.72 }
]
```

先执行第一条命令。如果提示项目 ID 已存在，请先把三条命令中的 ID 换成同一个新 ID，再从头执行。

```sh
npm run band-zero -- project create piano-test --title "Piano Test" --bpm 80 --meter 4/4 --key "D minor"
npm run band-zero -- track add piano-test --instrument grand-piano --name "Piano" --file notes.json
npm run band-zero -- score validate piano-test
```

在作品库打开《Piano Test》试听。三个音符已写入乐谱，可以删除临时文件 <code>notes.json</code>。

</details>

## 作品文件

每首作品的乐谱都保存在 `projects/<id>/score.json`。Git 默认忽略本地作品。如需备份，请将整个 `projects/<id>/` 目录复制到仓库之外。想保留原作再尝试改编，先点击 **… → 复制项目**，把副本的 ID 发给 Agent。**删除项目**会删除磁盘上的对应目录。

- **写入乐谱**　用 `score apply` 写入完整乐谱，用 `track patch` 局部修改。CLI 在写入时校验数据。编制没有固定轨数，多条音轨可以共用一种乐器，每轨使用独立 ID。
- **更换作品目录**　在启动服务和 Agent 前，给两者设置相同的 `BAND_ZERO_PROJECTS_DIR` 环境变量，指向同一个绝对路径。该目录会替代默认作品库。
- **作品封面**　作曲和改曲会保留已有封面。需要时可以[单独更换封面](docs/cover.md)，导入图片需要 FFmpeg。

## 常见问题

| 遇到的情况 | 排查方法 |
| --- | --- |
| 安装或启动失败 | 用 `node -v` 和 `npm -v` 检查版本。在包含锁文件的仓库根目录执行 `npm ci`，确保没有跳过开发依赖。 |
| 播放和导出按钮不可用 | 当前项目还没有音符。将谱面页的指令发给 Agent，让它为该项目写入乐谱并校验。 |
| 找不到刚保存的作品 | 在 Agent 的终端执行 `npm run band-zero -- project list`。核对工作目录、`BAND_ZERO_PROJECTS_DIR` 和网页搜索条件。如果一直显示**重连中**，重启服务后刷新页面。 |
| 采样乐器加载失败 | 确认 `public/soundfonts/TimGM6mb.sf2` 存在，并通过本地服务地址打开网页。 |

## 开发与构建

```sh
npm test
npm run build
npm run start
```

构建后的服务默认运行在 [http://127.0.0.1:4173](http://127.0.0.1:4173)。作品管理和实时同步依赖 Node 服务，只把 `dist/` 部署到 GitHub Pages 等静态托管平台无法使用完整功能。项目接口没有身份验证，请仅在本机运行。

**延伸阅读** · [Agent 创作流程](.agents/skills/band-zero/SKILL.md) · [乐谱格式与 CLI 速查](.agents/skills/band-zero/references/schema-cheatsheet.md) · [编曲与混音指南](.agents/skills/band-zero/references/arrangement-guide.md) · [产品设计文档](docs/product-spec.md)
