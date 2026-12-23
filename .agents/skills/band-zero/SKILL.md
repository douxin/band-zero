---
name: band-zero
description: Compose, arrange, inspect, and surgically revise multi-instrument digital band pieces in Band Zero using the `band-zero` CLI. Use whenever the user asks to create a new song, arrange instruments, add/remove tracks, adjust sections/bars/tempo, shape dynamics, write articulations or cinematic cues, or refine an existing composition in `projects/`.
---

# Band Zero Composition Workflow

Band Zero is an **Agent-First digital band** application. Every song is a project stored as `projects/<id>/score.json` (Schema v2, beat-based). Whenever you write or patch a project via `npm run band-zero -- ...`, the open web UI automatically refreshes via SSE so the user can inspect the multi-track score and click Play.

Follow the repository’s `AGENTS.md` and this workflow. Resolve the reference files below relative to this skill directory. Choose the number of tracks and instruments to fit the music. There is no fixed minimum or maximum for the ensemble. Preserve a requested solo, ensemble or track count. Compose music only by default, keeping any existing artwork unchanged.

Use these references:
- Schema & CLI cheat sheet: `references/schema-cheatsheet.md`
- Arrangement, voicing & mixing guide: `references/arrangement-guide.md`
- For performance controls and bank-specific behavior, see the repository guide [docs/performance.md](../../../docs/performance.md). The live CLI returns `arrangement.articulations`, `arrangement.automation` and the valid drum IDs for each instrument.

---

## Mandatory Rules

1. **Always write through `npm run band-zero -- ...`** (never write raw `score.json` by hand unless debugging) so schema validation, pitch normalization, chronological sorting, and atomic writes are guaranteed.
2. **Never hand-type thousands of JSON note lines.** For full compositions or multi-bar patterns, write a short temporary script (e.g., `/tmp/compose_<id>.mjs` or `.ts`) that musically generates structured chord progressions, melodies, counter-melodies, drum grooves, dynamics, and sustain pedals, outputs valid JSON, applies it via `npm run band-zero -- score apply` or `track add/patch`, and then deletes the temporary script.
3. **Always validate after writing**: run `npm run band-zero -- score validate <id> --json` and fix any errors (and review warnings like out-of-range pitches or empty tracks).
4. **Preserve untouched tracks during revisions**: when modifying an existing song, NEVER overwrite the entire project blindly — inspect first, then use `track add`, `track remove`, or `track patch --mode replace-bars --bars <start-end>`.

---

## Workflow A: Composing a Brand-New Song

1. **Check available instruments & existing projects**:
   ```bash
   npm run band-zero -- instruments --json
   npm run band-zero -- project list --json
   ```
2. **Design the musical blueprint first** (before writing code):
   - Pick `id` (`kebab-case`), `title`, `subtitle`, `genre`, `keySignature`, `bpm` (plus optional `tempoMap` for ritardando/accelerando), and `timeSignature`.
   - Define `sections` with explicit beat boundaries (e.g., 4/4 = 4 beats/bar: Intro 0–16, Verse 16–48, Chorus 48–80, Bridge 80–96, Final Chorus 96–128, Outro 128–144).
   - Read `references/arrangement-guide.md` for ensemble writing. Plan the foreground, supporting voices, registers, entrances, rests and peak of each section. Give each independently phrased part a unique track ID and a name describing its function. Several tracks can share the same instrument.
   - Pick playable concert pitches from the live CLI registry. Use `drum` only for `isPercussion: true`, choosing from that instrument’s `drumIds`. All others, including taiko and timpani, use `pitch`. See `docs/instruments.md` at the repository root for sound sources and examples.
   - Plan the attack, motion and release of each important phrase. Use note `velocity` for attacks and `controls.expression` for swells inside a held note. Choose techniques and cue timing from `references/arrangement-guide.md`. Check field names and ranges in `references/schema-cheatsheet.md`.
   - Check the busiest bars for masking, accidental unisons, competing rhythms and lost headroom. Remove redundant copies and let sections rest where their role is finished.
3. **Generate & apply the score**:
   - Create a temporary generator script that builds the full Score v2 JSON with musical phrasing, phrase-level velocity contours (including quieter dynamics for supporting voices), tasteful humanization (`microOffsetSec` within `±0.008s`), and sustain pedal spans for piano/electric-piano.
   - Apply and validate:
     ```bash
     node /tmp/compose_<id>.mjs | npm run band-zero -- score apply <id> --json
     npm run band-zero -- score validate <id> --json
     rm -f /tmp/compose_<id>.mjs
     ```
4. **Report concisely to the user**: summarize the project ID, musical structure (tempo, key, duration, sections), track count, key instrumentation, and invite the user to click Play in the web UI.

---

## Workflow B: Revising an Existing Song

1. **Read the compact summary first** (saves tokens):
   ```bash
   npm run band-zero -- score summary <id> --json
   ```
   - For re-orchestration, read `references/arrangement-guide.md` and run `npm run band-zero -- instruments --json` before choosing parts. Keep the requested scope.
2. **Inspect only the target track & bar window** you plan to change:
   ```bash
   npm run band-zero -- score inspect <id> --track <trackId> --bars 17-32 --json
   ```
   - Check notes, pedal events and automation together. For a curve crossing the edit boundary, inspect neighboring bars for the prior and next points. Include the onset of any held note that needs changing.
3. **Apply targeted changes**:
   - Before `replace-bars`, reconstruct all wanted note onsets and pedal events in the selected bars. Include all wanted points in each continuous lane you change. Omit untouched continuous lanes. See the patch rules in `references/schema-cheatsheet.md`.
   - Add a new instrument to an existing piece (e.g., turning a piano solo into a full band):
     ```bash
     npm run band-zero -- track add <id> --instrument electric-bass --name "Electric Bass" --file /tmp/bass.json --json
     ```
   - Remove an instrument:
     ```bash
     npm run band-zero -- track remove <id> --track <trackId> --json
     ```
   - Revise specific bars of a track (1-based inclusive bar numbers):
     ```bash
     npm run band-zero -- track patch <id> --track <trackId> --mode replace-bars --bars 17-24 --file /tmp/patch.json --json
     ```
   - Adjust metadata, BPM, sections, or tempoMap:
     ```bash
     npm run band-zero -- score update-meta <id> --bpm 110 --json
     ```
4. **Validate & clean up**:
   - Inspect the changed bars again, checking held notes, pedal releases and automation across both boundaries.
   ```bash
   npm run band-zero -- score validate <id> --json
   ```
