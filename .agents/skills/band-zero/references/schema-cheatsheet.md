# Score Schema v2 & CLI Cheat Sheet

## Instrument IDs and note types

Read `docs/instruments.md` at the repository root for the full catalog. Run `npm run band-zero -- instruments --json` for current IDs, ranges, mix defaults and pedal support. Tracks may share a sound with unique track IDs.

- For `isPercussion: false`, use `pitch` at concert pitch, including transposing instruments, taiko, timpani and bells.
- For `isPercussion: true`, use exactly one `drum` from the instrument's `drumIds`. Never mix `pitch` and `drum`.

| Instrument | Allowed `drum` IDs |
| --- | --- |
| `drum-kit` | `kick`, `snare`, `rimshot`, `clap`, `hihat_closed`, `hihat_open`, `tom_low`, `tom_mid`, `tom_high`, `crash`, `ride` |
| `orchestral-snare` | `concert_snare` |
| `tambourine` | `tambourine` |
| `triangle` | `triangle_mute`, `triangle_open` |
| `maracas` | `maracas` |
| `congas` | `conga_mute`, `conga_open`, `conga_low` |
| `bongos` | `bongo_high`, `bongo_low` |
| `wood-block` | `block_high`, `block_low` |
| `bangu` | `bangu` |
| `chinese-drum` | `chinese_drum` |
| `bangzi` | `bangzi` |
| `orchestral-bass-drum` | `concert_bass` |
| `orchestral-cymbals` | `concert_crash` |
| `gong` | `gong` |
| `electronic-drum-kit` | `kick`, `snare`, `rimshot`, `clap`, `hihat_closed`, `hihat_open`, `tom_low`, `tom_mid`, `tom_high`, `crash`, `ride` |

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
- `articulation` is optional. Pick one value from the table below.
- `targetPitch` uses the same notation as `pitch`. It is required for `glissando` and `portamento` and invalid for other techniques. Both endpoints must be pitched notes.
- `microOffsetSec`: optional `-0.15..0.15` subtle timing roll/humanization in seconds.

## Articulations

| Value | How to write the gesture |
| --- | --- |
| `normal`, `legato`, `staccato`, `accent` | Default, connected, detached or accented notes |
| `spiccato`, `pizzicato`, `marcato` | Bouncing bow, plucked strings or marked attack |
| `tremolo`, `tremolo-picking`, `roll` | One sustained event for repeated bow strokes, picking or drum hits. The renderer alternates strengths automatically |
| `glissando`, `portamento` | Chromatic steps or a continuous slide to `targetPitch` over the written duration |
| `vibrato`, `harmonics` | Vibrato or an approximate octave harmonic written at the fundamental |

Unpitched drums reject slides, spiccato, pizzicato, vibrato and harmonics. For an exact rhythmic subdivision or a non-chromatic run, write the individual attacks instead of applying a repeat or slide articulation.

## Track controls

Each continuous lane is an array of `{"beat": number, "value": number}` in `track.controls`. Use unique, increasing, nonnegative absolute beats per lane. Between points the engine interpolates linearly in elapsed seconds. A late first point ramps from the default at beat zero. The last value holds until changed, including after a rest. Add a return point when the change is temporary.

| Lane | Values | Purpose |
| --- | --- | --- |
| `expression` | 0–1, initially 1 | Crescendo or diminuendo within a phrase, multiplied by volume |
| `volume` | 0–1 | Absolute track level |
| `pan` | −1 to 1 | Left to right |
| `reverbSend` | 0–1 | Send level |
| `pitchBend` | −12 to 12 semitones | Continuous pitch offset, return to 0 for unbent notes |
| `vibratoDepth` | 0–100 cents | Vibrato depth, 0 for a straight tone |
| `vibratoRate` | 1–12 Hz | Vibrato speed, use with depth or `vibrato` |

Volume, pan and reverb start from the track mix. The separate `sustain` lane uses `{"beat": number, "down": boolean}`. Check `supportsSustain` before using it.

Example for `track add --instrument erhu` at the start of a piece. One bow stroke swells, slides to A4 and recedes.

```json
{
  "notes": [
    {"pitch":"D4","targetPitch":"A4","articulation":"portamento","startBeat":0,"durationBeats":4,"velocity":0.72}
  ],
  "controls": {
    "expression": [{"beat":0,"value":0.24},{"beat":2.5,"value":0.94},{"beat":4,"value":0.3}],
    "vibratoDepth": [{"beat":0,"value":0},{"beat":3,"value":16},{"beat":4,"value":0}]
  }
}
```

## Safe edits with `track patch`

- Input is a notes array or `{"notes":[...],"controls":{...}}`. Always include `notes`. In replacement modes, an empty notes array clears the selected note onsets.
- `replace-bars` uses inclusive 1-based bar numbers and absolute quarter-note beats. For bars 17–24 in 4/4 use `64 ≤ beat < 96`. A pedal-up at the end boundary is accepted. A curve point at beat 96 belongs to bar 25.
- Restore all desired notes and pedal events in the window, even when editing only dynamics. An omitted continuous lane stays intact. Supplying a lane replaces its in-window points, and `[]` clears those points. `remove-bars` also removes in-window control points.
- `append` adds events. Avoid duplicate beats on one continuous lane. `replace` replaces all notes and only the supplied control lanes. After writing, inspect the affected bars and validate the project.
