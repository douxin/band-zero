本项目是一个 **Agent-First 的数字乐队平台（Agent Band v2）**：由外部 AI Agent（如 `pi`、`codex`、`antigravity`）在本仓库目录下谱曲、编配和修改作品，前端提供项目管理、只读多轨谱面展示以及离线高品质合成播放与导出（WAV / MIDI）。

- `@docs/init-idea.md`：v1 钢琴可行性验证初衷文档（已完成验证）。
- `@docs/product-spec.md`：v2 数字乐队完整产品设计与技术规格文档。
- `@.agents/skills/compose-music/SKILL.md`：**作曲 / 编曲 / 改曲标准 Agent Skill（创作或修改作品前请先阅读）**。

## 目录与运行

- 作品数据：`projects/<project-id>/score.json`（Beat 拍数制 Schema v2，单一数据源，落盘即通过 SSE 实时同步至前端）。
- 启动开发服务：`npm run dev`（默认 `http://127.0.0.1:5173`，内置项目 REST API 与实时文件监听 SSE）。
- 构建与独立运行：`npm run build && npm run start`。

## `band` CLI 常用命令速查

所有面向 Agent 的作曲、轨道增删和局部修改均应通过 `npm run band -- <cmd>` 完成（非交互式、支持 `--json`、自动校验与原子写入）：

```bash
# 查看 12 种内置乐器与 11 种鼓件映射
npm run band -- instruments --json

# 项目管理
npm run band -- project list --json
npm run band -- project create <id> --title "<标题>" --bpm 110 --meter 4/4 --key "C major" --json
npm run band -- project delete <id> --json

# 查阅现有作品（低 Token 总览 & 局部小节检视）
npm run band -- score summary <id> --json
npm run band -- score inspect <id> --track <trackId> --bars 17-32 --json

# 写入整曲 & 体检校验
npm run band -- score apply <id> --file <score.json> --json
npm run band -- score validate <id> --json

# 轨道级编配与局部修改（不破坏其他轨道）
npm run band -- track add <id> --instrument <instId> --name "<轨名>" --file <notes.json> --json
npm run band -- track remove <id> --track <trackId> --json
npm run band -- track patch <id> --track <trackId> --mode replace-bars --bars 17-24 --file <patch.json> --json
```
