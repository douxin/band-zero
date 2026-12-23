---
name: compose-music
description: Compose, arrange, inspect, and surgically revise multi-instrument digital band pieces in this Agent Band workspace using the `band` CLI. Use whenever the user asks to create a new song, arrange instruments, add/remove tracks, adjust sections/bars/tempo, or refine an existing composition in `projects/`.
---

# Agent Band Composition Workflow

This workspace is an **Agent-First Digital Band** application. Every song is a project stored as `projects/<id>/score.json` (Schema v2, beat-based). Whenever you write or patch a project via `npm run band -- ...`, the open web UI automatically refreshes via SSE so the user can inspect the multi-track score and click Play.

Read the compact references when needed:
- Schema & CLI cheat sheet: `references/schema-cheatsheet.md`
- Arrangement, voicing & mixing guide: `references/arrangement-guide.md`

---

## Mandatory Rules

1. **Always write through `npm run band -- ...`** (never write raw `score.json` by hand unless debugging) so schema validation, pitch normalization, chronological sorting, and atomic writes are guaranteed.
2. **Never hand-type thousands of JSON note lines.** For full compositions or multi-bar patterns, write a short temporary script (e.g., `/tmp/compose_<id>.mjs` or `.ts`) that musically generates structured chord progressions, melodies, counter-melodies, drum grooves, dynamics, and sustain pedals, outputs valid JSON, applies it via `npm run band -- score apply` or `track add/patch`, and then deletes the temporary script.
3. **Always validate after writing**: run `npm run band -- score validate <id> --json` and fix any errors (and review warnings like out-of-range pitches or empty tracks).
4. **Preserve untouched tracks during revisions**: when modifying an existing song, NEVER overwrite the entire project blindly — inspect first, then use `track add`, `track remove`, or `track patch --mode replace-bars --bars <start-end>`.

---

## Workflow A: Composing a Brand-New Song

1. **Check available instruments & existing projects**:
   ```bash
   npm run band -- instruments --json
   npm run band -- project list --json
   ```
2. **Design the musical blueprint first** (before writing code):
   - Pick `id` (`kebab-case`), `title`, `subtitle`, `genre`, `keySignature`, `bpm` (plus optional `tempoMap` for ritardando/accelerando), and `timeSignature`.
   - Define `sections` with explicit beat boundaries (e.g., 4/4 = 4 beats/bar: Intro 0–16, Verse 16–48, Chorus 48–80, Bridge 80–96, Final Chorus 96–128, Outro 128–144).
   - Choose **3–7 complementary instruments** covering the four core roles (Lead/Melody, Harmony/Comping, Bass, Rhythm/Percussion — plus optional Pad/Strings counter-line) so registers do not clash.
3. **Generate & apply the score**:
   - Create a temporary generator script that builds the full Score v2 JSON with musical phrasing, dynamic velocity contours (0.45–0.92, never flat 0.8 everywhere!), tasteful humanization (`microOffsetSec` within `±0.008s`), and sustain pedal spans for piano/electric-piano.
   - Apply and validate:
     ```bash
     node /tmp/compose_<id>.mjs | npm run band -- score apply <id> --json
     npm run band -- score validate <id> --json
     rm -f /tmp/compose_<id>.mjs
     ```
4. **Report concisely to the user**: summarize the project ID, musical structure (tempo, key, duration, sections), instrument lineup, and invite the user to click Play in the web UI.

---

## Workflow B: Revising an Existing Song

1. **Read the compact summary first** (saves tokens):
   ```bash
   npm run band -- score summary <id> --json
   ```
2. **Inspect only the target track & bar window** you plan to change:
   ```bash
   npm run band -- score inspect <id> --track <trackId> --bars 17-32 --json
   ```
3. **Apply targeted changes**:
   - Add a new instrument to an existing piece (e.g., turning a piano solo into a full band):
     ```bash
     npm run band -- track add <id> --instrument electric-bass --name "Electric Bass" --file /tmp/bass.json --json
     ```
   - Remove an instrument:
     ```bash
     npm run band -- track remove <id> --track <trackId> --json
     ```
   - Revise specific bars of a track (1-based inclusive bar numbers):
     ```bash
     npm run band -- track patch <id> --track <trackId> --mode replace-bars --bars 17-24 --file /tmp/patch.json --json
     ```
   - Adjust metadata, BPM, sections, or tempoMap:
     ```bash
     npm run band -- score update-meta <id> --bpm 110 --json
     ```
4. **Validate & clean up**:
   ```bash
   npm run band -- score validate <id> --json
   ```
