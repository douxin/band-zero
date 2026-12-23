# Multi-Instrument Arrangement & Mixing Guide

## 1. Frequency & Register Separation (Avoid Muddy Mixes)
Assign every instrument a clear vertical lane so tracks complement rather than mask each other:
- **Sub / Low Foundation (`E1–G2`)**: `electric-bass` or low `cello` + `drum-kit` (`kick`). Keep piano/guitar left hands above `C2` when a bass track is playing!
- **Warm Mid Harmony (`C3–C5`)**: `grand-piano`, `electric-piano`, `acoustic-guitar`, `electric-guitar`, `synth-pad`, `strings-ensemble`. Pan opposing comping instruments symmetrically (e.g., `electric-piano` `pan: -0.22`, `electric-guitar` `pan: +0.26`).
- **Lead / Counter-Melody (`G4–E6`)**: `flute`, `violin`, `synth-lead`, or upper-register piano melody. Leave breathing rests between phrases so the listener feels cadence and space.

## 2. Dynamic Arc & Song Form
- **Contrast between sections**:
  - **Intro**: sparse texture (2–3 instruments, velocity 0.52–0.68).
  - **Verse**: tight rhythmic pocket, lighter drums (`rimshot` or softer `snare`), restrained pad/strings.
  - **Chorus**: lift energy with `crash` on downbeat, richer chord voicings (add 9ths/7ths or octaves), `strings-ensemble` or `synth-pad` swell, fuller bass syncopation.
  - **Bridge**: shift harmony or feature a solo instrument (`flute`, `violin`, `cello`, or `synth-lead`).
  - **Outro**: thin out instruments over the final 4–8 bars and optionally add a `linear` ritardando in `tempoMap`.

## 3. Expressive Realism Tips
- **Sustain Pedal Hygiene**: Always lift sustain (`down: false`) ~0.08–0.15 beats before chord changes, then press (`down: true`) on the new chord beat to prevent muddy harmonic bleed.
- **Velocity Contour**: Shape melodies like a human singer — rise toward the highest note of a phrase, taper softly at phrase endings. On hi-hats, alternate stronger on-beats (`0.65`) and lighter off-beats (`0.42`).
- **Drum Fills**: Add a brief 1–2 beat fill (`tom_high` → `tom_mid` → `tom_low` or `snare` pickup) at the last bar of Verse/Bridge leading into `crash` on beat 1 of Chorus.
- **Mix Headroom**: Keep individual track `mix.volume` around `0.65–0.90` and `reverbSend` low on bass/kick (`0.05–0.14`) and spacious on strings/flute/pad (`0.30–0.42`).
