# Score Schema v2 & CLI Cheat Sheet

## Built-in Instrument IDs

| Instrument ID | Role | Recommended Range | Sustain? |
| :--- | :--- | :--- | :---: |
| `grand-piano` | Concert Grand Piano (Physical Modeling) | `A0–C8` (21–108) | Yes |
| `electric-piano` | Rhodes Electric Piano | `E1–E7` (28–100) | Yes |
| `acoustic-guitar` | Steel-String Acoustic Guitar | `E2–E6` (40–88) | No |
| `electric-guitar` | Clean / Lead Electric Guitar | `E2–E6` (40–88) | No |
| `electric-bass` | Fingered Electric Bass | `E1–G4` (28–67) | No |
| `drum-kit` | Acoustic Drum Kit (Percussion) | 11 Drum Pieces | No |
| `strings-ensemble` | Lush Strings Section | `C2–C7` (36–96) | No |
| `violin` | Solo Violin | `G3–E7` (55–100) | No |
| `cello` | Solo Cello | `C2–A5` (36–81) | No |
| `flute` | Concert Flute | `C4–D7` (60–98) | No |
| `synth-pad` | Analog Stereo Pad | `C2–C7` (36–96) | Yes |
| `synth-lead` | Analog Saw/Square Lead | `C3–C7` (48–96) | No |
| `viola` | Viola · 中提琴 | `C3–E6` (48–88) | No |
| `contrabass` | Contrabass · 低音提琴 | `E1–C4` (28–60) | No |
| `pizzicato-strings` | Pizzicato Strings · 拨弦弦乐 | `C2–E6` (36–88) | No |
| `harp` | Orchestral Harp · 竖琴 | `C1–G7` (24–103) | No |
| `french-horn` | French Horn · 圆号 | `A#1–F5` (34–77) | No |
| `trumpet` | Trumpet · 小号 | `F#3–A#5` (54–82) | No |
| `trombone` | Trombone · 长号 | `E2–C5` (40–72) | No |
| `tuba` | Tuba · 大号 | `E1–A#3` (28–58) | No |
| `oboe` | Oboe · 双簧管 | `A#3–G6` (58–91) | No |
| `clarinet` | Clarinet · 单簧管 | `D3–G6` (50–91) | No |
| `bassoon` | Bassoon · 大管 | `A#1–D#5` (34–75) | No |
| `timpani` | Timpani · 定音鼓 | `D2–A3` (38–57) | No |
| `tubular-bells` | Tubular Bells · 管钟 | `C4–F5` (60–77) | No |
| `glockenspiel` | Glockenspiel · 钟琴 | `G5–C8` (79–108) | No |
| `choir` | Choir Aahs · 合唱团 | `E2–C6` (40–84) | No |

Use `npm run band-zero -- instruments --json` for current ranges and mix defaults. Write concert pitches, including transposing instruments. The same instrument may appear on any number of tracks with unique IDs. Only the kit uses unpitched notes. Timpani, tubular bells and glockenspiel take `pitch`, for example `{"startBeat":0,"durationBeats":1,"pitch":"D2","velocity":0.68}` for timpani.

## Drum Piece IDs (`instrument: "drum-kit"`)
`kick`, `snare`, `rimshot`, `clap`, `hihat_closed`, `hihat_open`, `tom_low`, `tom_mid`, `tom_high`, `crash`, `ride`.

## Canonical Score v2 JSON Structure

```json
{
  "schemaVersion": 2,
  "id": "my-song",
  "meta": {
    "title": "Song Title",
    "subtitle": "Optional subtitle",
    "composer": "Band Zero",
    "genre": "City Pop",
    "description": "Short summary"
  },
  "timing": {
    "bpm": 108,
    "timeSignature": { "numerator": 4, "denominator": 4 },
    "keySignature": "C major",
    "tempoMap": [
      { "startBeat": 0, "endBeat": 128, "startBpm": 108, "endBpm": 108, "curve": "step" },
      { "startBeat": 128, "endBeat": 144, "startBpm": 108, "endBpm": 80, "curve": "linear" }
    ]
  },
  "sections": [
    { "id": "intro", "name": "Intro", "startBeat": 0, "endBeat": 16, "color": "#6366f1" }
  ],
  "tracks": [
    {
      "id": "track-piano",
      "instrument": "grand-piano",
      "name": "Grand Piano",
      "mix": { "volume": 0.85, "pan": -0.1, "reverbSend": 0.25 },
      "notes": [
        { "startBeat": 0, "durationBeats": 2, "pitch": "C4", "velocity": 0.78, "articulation": "normal" }
      ],
      "controls": {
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
      "mix": { "volume": 0.9, "pan": 0, "reverbSend": 0.14 },
      "notes": [
        { "startBeat": 0, "durationBeats": 0.25, "drum": "kick", "velocity": 0.9 }
      ]
    }
  ]
}
```

## Note Fields Reference
- `startBeat`: non-negative float (in quarter-note beats; bar `N` beat `1` in 4/4 is `(N - 1) * 4`).
- `durationBeats`: positive float (`> 0`).
- `pitch`: melodic tracks only — note name (`"C4"`, `"F#3"`, `"Bb5"`) or MIDI integer (`0..127`).
- `drum`: `drum-kit` track only — one of the 11 drum IDs above.
- `velocity`: `0.05..1.0` (0.35 = `pp`, 0.55 = `mp`, 0.72 = `mf`, 0.88 = `f`, 0.96 = `ff`).
- `articulation`: optional `"normal" | "legato" | "staccato" | "accent"`.
- `microOffsetSec`: optional `-0.15..0.15` subtle timing roll/humanization in seconds.
