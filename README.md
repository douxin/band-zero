# <img src="public/band-zero.svg" width="32" height="32" alt=""> Band Zero

**English** · [简体中文](README.zh-CN.md)

Compose music with a coding agent and listen to the result in your browser. Ask for a piano solo, build it into an orchestral arrangement, or change just four bars of one part.

Your agent writes a multi-track score through the `band-zero` CLI. The web app follows each save, displays a read-only piano roll, and renders the music with 27 built-in instruments. **The library starts empty. The screenshot shows what a finished arrangement looks like.**

![Band Zero showing the 21-track piano roll for The First Reply (Orchestral), with playback controls and WAV and MIDI export](docs/images/band-zero-score.png)

[Quick start](#quick-start) · [Compose with an agent](#compose-with-an-agent) · [Export](#export) · [CLI](#cli) · [Troubleshooting](#troubleshooting)

## Quick start

Install [Node.js](https://nodejs.org/) with npm (Node.js 24 or 26 recommended) and use a modern desktop browser with Web Audio support.

1. On GitHub, choose **Code → HTTPS** and copy the repository URL. Replace `<URL>` in `git clone <URL> band-zero`, then run it. Alternatively, download and extract the ZIP.
2. Open a terminal in the repository root (`cd band-zero` if you used the command above). You should see `package.json` and `projects/`. Run the following commands.

   ```sh
   npm ci
   npm run dev
   ```

3. Keep the terminal open and visit [http://127.0.0.1:5173](http://127.0.0.1:5173). If Vite prints a different port, use the URL it prints.
4. Open the same repository root (the folder containing `AGENTS.md`) in **pi**, **Codex**, or another coding agent. Click **复制指令** (Copy prompt) on the page and send the prompt in your agent’s chat, or use the [English example below](#compose-with-an-agent).

Once the agent saves the score, the piece appears in the library. Click the play button to preview it or the title to open the score. **Space** toggles playback, **Esc** returns to the beginning, and **全曲** fits the whole piece on screen.

Press **Ctrl+C** in the terminal to stop the server. Next time, run `npm run dev` from the same folder.

## Compose with an agent

Open the **same repository folder** in a coding agent such as Codex, pi, or Antigravity. Configure sign-in or model access in that tool and allow it to read the project, write files, and run npm commands. Keep the browser open. Send prompts to the agent in its own chat.

### 1. Write a first draft

Copy this prompt into your agent. It can create the project directly.

```text
Read AGENTS.md and skills/band-zero/SKILL.md. Use the band-zero skill
and run CLI commands with npm run band-zero -- <command>.
Create a new project called "Night Train" with ID night-train.
If that ID already exists, stop before overwriting anything.

Use piano as the piano track ID. Write 16 bars in D minor, 4/4 at 80 BPM.
Start with a short piano motif. Let a cello answer it in bars 5–8.
Bring the two parts together in bars 9–12, then leave the last phrase
to the piano.
Save the score, run score validate, and report the ID and any warnings.
```

Search for `night-train` in the library and open its title. At 80 BPM, 16 bars take about 48 seconds. Listen for the cello entering around 0:12.

### 2. Revise one part

```text
In night-train, inspect the cello in bars 5–8. Give it longer notes
and a softer attack. Use track patch --mode replace-bars for just
those bars. Keep the piano and all other bars unchanged. Validate again.
```

When **已同步** (Connected) is visible, saved changes appear automatically. If a revision arrives during playback, press **Play** again to hear it.

Once you have a piece, click **创作指南** (Creation guide) in the header to see the sample prompt again.

## Export

Open a piece and choose a format in the upper right. The browser downloads the file.

| Button | Output | Best for |
| --- | --- | --- |
| **导出 WAV** | Stereo audio, 44.1 kHz, 16-bit PCM | Sharing the rendered mix or adding it to a video |
| **导出 MIDI** | Multi-track `.mid` file | Editing notes and assigning instruments in a DAW |

MIDI playback depends on the receiving instruments. Large arrangements may use multiple MIDI ports. If your player ignores port information, parts may share the wrong sound. Use WAV to share the mix you hear in Band Zero.

## CLI

In a second terminal at the repository root, use `npm run band-zero -- <command>` or `npx band-zero <command>`. These commands work even with an empty library.

```sh
npm run band-zero -- help
npm run band-zero -- project list
npm run band-zero -- instruments
```

After composing *Night Train*, substitute your project ID for `night-train` if different. Replace `piano` with a track ID from `score summary`.

```sh
npm run band-zero -- score summary night-train
npm run band-zero -- score inspect night-train --track piano --bars 1-4
npm run --silent band-zero -- score validate night-train --json
```

Use `--json` for structured output and `npm run --silent` to omit npm's banner. Bar ranges start at 1 and include both endpoints. Note positions use absolute quarter-note beats starting at 0. In 4/4, bar 5 begins at beat 16.

<details>
<summary>Try writing a piano part without an agent</summary>

Save the following as <code>notes.json</code> in the repository root.

```json
[
  { "startBeat": 0, "durationBeats": 1, "pitch": "D4", "velocity": 0.65 },
  { "startBeat": 1, "durationBeats": 1, "pitch": "F4", "velocity": 0.55 },
  { "startBeat": 2, "durationBeats": 2, "pitch": "A4", "velocity": 0.72 }
]
```

Run the first command once. If the ID is already taken, choose a new ID for all three commands before continuing.

```sh
npm run band-zero -- project create piano-test --title "Piano Test" --bpm 80 --meter 4/4 --key "D minor"
npm run band-zero -- track add piano-test --instrument grand-piano --name "Piano" --file notes.json
npm run band-zero -- score validate piano-test
```

Open *Piano Test* in the library. The three notes are now part of the saved score, so you can remove the temporary <code>notes.json</code>.

</details>

## Project files

Each piece lives in `projects/<id>/score.json`. Back up the whole project folder or commit it to Git to keep revisions. Before revising an existing piece, use **… → 复制项目** (Duplicate) and give your agent the copy's ID. **删除项目** (Delete) removes the project directory from disk.

- Use `score apply` for a complete score and `track patch` for local changes. The CLI validates each write. Tracks can share an instrument if each has a unique track ID. There is no fixed ensemble size.
- To store your music elsewhere, set `BAND_ZERO_PROJECTS_DIR` to the same absolute path in the server and agent environments before starting them. This replaces the default library.
- Music changes preserve existing artwork. [Custom covers](docs/cover.md) are optional. Importing a cover requires FFmpeg.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Installation or startup fails | Check `node -v` and `npm -v`. Run `npm ci` in the folder containing the lockfile, with development dependencies enabled. |
| Play and export are disabled | The project has no notes. Send the prompt from the score view to your agent to write and validate the score for that project. |
| A saved piece is missing | Run `npm run band-zero -- project list` in the agent's terminal. Check the folder, `BAND_ZERO_PROJECTS_DIR`, and the library search filter. If **重连中** (Reconnecting) persists, restart the server and reload. |
| Sampled instruments fail to load | Check that `public/soundfonts/TimGM6mb.sf2` is present. Open the app through the local server. |

## Development

```sh
npm test
npm run build
npm run start
```

The built app runs at [http://127.0.0.1:4173](http://127.0.0.1:4173) by default. The Node server provides project management and live updates, so serving only `dist/` on a static host such as GitHub Pages is insufficient. Keep the server local. The project API has no authentication.

**Further reading** · [Agent workflow](skills/band-zero/SKILL.md) · [Score schema and CLI](skills/band-zero/references/schema-cheatsheet.md) · [Arrangement and mixing](skills/band-zero/references/arrangement-guide.md) · [Product design (Chinese)](docs/product-spec.md)
