**Band Zero（零号乐团）** 是一个 Agent-First 的数字乐队平台。当前版本为 v2，由外部 AI Agent（如 `pi`、`codex`、`antigravity`）在本仓库目录下谱曲、编配和修改作品，前端提供项目管理、只读多轨谱面展示以及离线高品质合成播放与导出（WAV / MIDI）。

- `@docs/init-idea.md`：v1 钢琴可行性验证初衷文档（已完成验证）。
- `@docs/performance.md`：演奏技法、自动化曲线与音源设置的使用说明。
- `@docs/instruments.md`：乐器与音色目录。仅 `isPercussion: true` 的轨道使用 `drum`，从各自的 `drumIds` 中选取。其他轨道（含太鼓、定音鼓）使用 `pitch`。
- `@docs/product-spec.md`：v2 数字乐队完整产品设计与技术规格文档。
- `@.agents/skills/band-zero/SKILL.md`：**作曲 / 编曲 / 改曲的现行项目指南，创作或修改作品前请先阅读**。 `band-zero` 的工作流及参考资料统一维护在 `.agents/skills/band-zero/`，供 Agent 自动发现。

## 编曲与配器

**不设固定轨数或乐器数量，取消旧版的 3–7 件乐器要求。** 根据用户意图和音乐需要选择编制，独奏可用一轨，大型配乐可以超过 20 轨。同一音色可分配给多个独立声部，每轨使用唯一 ID。先规划主题、声部进出、高潮与留白，再决定轨数，不为凑数复制音符。配器与混音参阅 `.agents/skills/band-zero/references/arrangement-guide.md`。当前可用乐器、音域、混音参数以 `npm run band-zero -- instruments --json` 为准。

## 目录与运行

- 作品数据：`projects/<project-id>/score.json`（Beat 拍数制 Schema v2，单一数据源，落盘即通过 SSE 实时同步至前端）。
- 启动开发服务：`npm run dev`（默认 `http://127.0.0.1:5173`，内置项目 REST API 与实时文件监听 SSE）。
- 构建与独立运行：`npm run build && npm run start`。

## `band-zero` CLI 常用命令速查

所有面向 Agent 的作曲、轨道增删和局部修改均应通过 `npm run band-zero -- <cmd>` 完成（非交互式、支持 `--json`、自动校验与原子写入）：

```bash
# 查看全部内置乐器与鼓件映射
npm run band-zero -- instruments --json

# 项目管理
npm run band-zero -- project list --json
npm run band-zero -- project create <id> --title "<标题>" --bpm 110 --meter 4/4 --key "C major" --json
npm run band-zero -- project delete <id> --json

# 查阅现有作品（低 Token 总览 & 局部小节检视）
npm run band-zero -- score summary <id> --json
npm run band-zero -- score inspect <id> --track <trackId> --bars 17-32 --json

# 写入整曲 & 体检校验
npm run band-zero -- score apply <id> --file <score.json> --json
npm run band-zero -- score validate <id> --json

# 轨道级编配与局部修改（不破坏其他轨道）
npm run band-zero -- track add <id> --instrument <instId> --name "<轨名>" --file <notes.json> --json
npm run band-zero -- track remove <id> --track <trackId> --json
npm run band-zero -- track patch <id> --track <trackId> --mode replace-bars --bars 17-24 --file <patch.json> --json
```

## 作品封面（按需执行）

**默认只做音乐。** 新建作品、作曲、编曲、改曲、改标题、校验或导出时，不构思封面、不生成图片或提示词、不调用封面命令，保留已有封面。没有自定义封面时，网页自动显示内置图库中的图片，不落盘。

仅当用户明确要求生成、更新、更换或移除某部作品的封面时，读取 `docs/cover.md`，按独立流程处理。若用户同时要求作曲和封面，先完成乐谱校验，再单独处理封面。封面任务禁止改写 `score.json`。仅咨询方案、要求提示词或预览候选图时，不替换当前封面。

```bash
npm run band-zero -- cover inspect <id> --json
npm run band-zero -- cover set <id> --file <image.png> --prompt-file <prompt.md> --json
npm run band-zero -- cover remove <id> --json
```
