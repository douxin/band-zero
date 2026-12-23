# Score Schema v2 & CLI Cheat Sheet

## Instrument IDs and note types

Read `docs/instruments.md` at the repository root for the full catalog. Run `npm run band-zero -- instruments --json` for current IDs, ranges, mix defaults and pedal support. Tracks may share a sound with unique track IDs.

- For `isPercussion: false`, use `pitch` at concert pitch, including transposing instruments, taiko, timpani and bells.
- For `isPercussion: true`, use exactly one `drum` from the instrument's `drumIds`. Never mix `pitch` and `drum`.

| Instrument | Allowed `drum` IDs |
| --- | --- |
| `drum-kit`, `electronic-drum-kit` | `kick`, `snare`, `rimshot`, `clap`, `hihat_closed`, `hihat_open`, `tom_low`, `tom_mid`, `tom_high`, `crash`, `ride` |
| `orchestral-bass-drum` | `concert_bass` |
| `orchestral-cymbals` | `concert_crash` |
| `gong` | `gong` |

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
- `drum`: unpitched tracks only — one of the IDs allowed for the selected instrument.
- `velocity`: `0.05..1.0` (0.35 = `pp`, 0.55 = `mp`, 0.72 = `mf`, 0.88 = `f`, 0.96 = `ff`).
- `articulation`: optional `"normal" | "legato" | "staccato" | "accent"`.
- `microOffsetSec`: optional `-0.15..0.15` subtle timing roll/humanization in seconds.
