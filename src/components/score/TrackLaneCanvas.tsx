import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { DRUM_BY_ID, INSTRUMENT_BY_ID, type DrumId } from '../../shared/instruments';
import { midiToNoteName } from '../../shared/musicTheory';
import type { Section } from '../../shared/schema';
import type { CompiledNoteEvent, CompiledTrack } from '../../shared/timeline';

export interface HoveredNoteInfo {
  note: CompiledNoteEvent;
  trackName: string;
  instrumentName: string;
  isPercussion: boolean;
  clientX: number;
  clientY: number;
}

interface TrackLaneCanvasProps {
  sections?: Section[];
  compiledTrack: CompiledTrack;
  beatsPerBar: number;
  totalBeats: number;
  pxPerBeat: number;
  laneHeight: number;
  viewportWidth: number;
  headerWidth: number;
  scrollLeft: number;
  playheadBeat: number;
  currentTimeSec: number;
  isPlaying: boolean;
  onHoverNote: (info: HoveredNoteInfo | null) => void;
  onSeekBeat: (beat: number) => void;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function TrackLaneCanvas({
  compiledTrack,
  sections,
  beatsPerBar,
  totalBeats,
  pxPerBeat,
  laneHeight,
  viewportWidth,
  headerWidth,
  scrollLeft,
  playheadBeat,
  currentTimeSec,
  isPlaying,
  onHoverNote,
  onSeekBeat,
}: TrackLaneCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const spec = INSTRUMENT_BY_ID.get(compiledTrack.track.instrument)!;

  // Adaptive vertical pitch window for melodic instruments
  const pitchBounds = useMemo(() => {
    if (spec.isPercussion) {
      return { minMidi: 35, maxMidi: 59, span: 24 };
    }
    const rawMin = compiledTrack.minMidi;
    const rawMax = compiledTrack.maxMidi;
    let lo = Math.max(0, rawMin - 2);
    let hi = Math.min(127, rawMax + 2);
    const minSpan = 14;
    if (hi - lo < minSpan) {
      const mid = (hi + lo) / 2;
      lo = Math.max(0, Math.floor(mid - minSpan / 2));
      hi = Math.min(127, lo + minSpan);
    }
    return { minMidi: lo, maxMidi: hi, span: Math.max(1, hi - lo) };
  }, [compiledTrack.minMidi, compiledTrack.maxMidi, spec.isPercussion]);

  const drumLanes: DrumId[] = useMemo(() => {
    if (!spec.isPercussion) return [];
    if (compiledTrack.usedDrums.length > 0) return compiledTrack.usedDrums;
    return spec.drumIds && spec.drumIds.length <= 4 ? [...spec.drumIds] : ['crash', 'hihat_closed', 'snare', 'kick'];
  }, [compiledTrack.usedDrums, spec.isPercussion, spec.drumIds]);

  const drumLaneIndexMap = useMemo(() => {
    const map = new Map<DrumId, number>();
    drumLanes.forEach((d, idx) => map.set(d, idx));
    return map;
  }, [drumLanes]);

  // Precompute sustain intervals for visual bottom indicator bar
  const sustainIntervals = useMemo(() => {
    const list: Array<{ startBeat: number; endBeat: number }> = [];
    let openStart: number | null = null;
    for (const ev of compiledTrack.sustain) {
      if (ev.down && openStart === null) {
        openStart = ev.beat;
      } else if (!ev.down && openStart !== null) {
        if (ev.beat > openStart) {
          list.push({ startBeat: openStart, endBeat: ev.beat });
        }
        openStart = null;
      }
    }
    if (openStart !== null && totalBeats > openStart) {
      list.push({ startBeat: openStart, endBeat: totalBeats });
    }
    return list;
  }, [compiledTrack.sustain, totalBeats]);

  const canvasWidth = Math.ceil(viewportWidth);
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    observer.observe(canvasRef.current!);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !visible) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const targetW = Math.round(canvasWidth * dpr);
    const targetH = Math.round(laneHeight * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    ctx.save();
    ctx.scale(dpr, dpr);

    // Clear lane background
    ctx.fillStyle = '#15171b';
    ctx.fillRect(0, 0, canvasWidth, laneHeight);

    const startBeatVis = Math.max(0, scrollLeft / pxPerBeat - 2);
    const endBeatVis = Math.min(totalBeats, (scrollLeft + canvasWidth) / pxPerBeat + 2);

    ctx.save();
    ctx.globalAlpha = .055;
    for (const section of sections ?? []) {
      if (section.endBeat < startBeatVis || section.startBeat > endBeatVis) continue;
      ctx.fillStyle = section.color ?? '#6366f1';
      ctx.fillRect(section.startBeat * pxPerBeat - scrollLeft, 0,
        (section.endBeat - section.startBeat) * pxPerBeat, laneHeight);
    }
    ctx.restore();

    // 1. Horizontal grid guides
    if (spec.isPercussion) {
      const rowH = laneHeight / Math.max(1, drumLanes.length);
      for (let i = 0; i < drumLanes.length; i++) {
        const y = i * rowH;
        if (i % 2 === 1) {
          ctx.fillStyle = 'rgba(255, 255, 255, 0.018)';
          ctx.fillRect(0, y, canvasWidth, rowH);
        }
        if (i > 0) {
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(0, y + 0.5);
          ctx.lineTo(canvasWidth, y + 0.5);
          ctx.stroke();
        }
      }
    } else {
      // Subtle horizontal octave C-note guides
      const padTop = 8;
      const padBottom = sustainIntervals.length > 0 ? 12 : 8;
      const usableH = laneHeight - padTop - padBottom;
      for (let midi = pitchBounds.minMidi; midi <= pitchBounds.maxMidi; midi++) {
        if (midi % 12 === 0) {
          const norm = (pitchBounds.maxMidi - midi) / pitchBounds.span;
          const y = Math.round(padTop + norm * usableH) + 0.5;
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.065)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(canvasWidth, y);
          ctx.stroke();

          ctx.fillStyle = 'rgba(148, 163, 184, 0.36)';
          ctx.font = '500 9px ui-monospace, SFMono-Regular, Menlo, monospace';
          ctx.fillText(midiToNoteName(midi), 6, y - 2);
        }
      }
    }

    // 2. Vertical bar & beat grid lines
    const firstBar = Math.floor(startBeatVis / beatsPerBar);
    const lastBar = Math.ceil(endBeatVis / beatsPerBar);
    const showBeatLines = pxPerBeat >= 10;

    const gridStep = 2 ** Math.max(0, Math.ceil(Math.log2(7 / (beatsPerBar * pxPerBeat))));
    for (let bar = firstBar; bar <= lastBar; bar++) {
      if (bar % gridStep !== 0) continue;
      const barBeat = bar * beatsPerBar;
      const xBar = Math.round(barBeat * pxPerBeat - scrollLeft) + 0.5;

      if (xBar >= -1 && xBar <= canvasWidth + 1) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.065)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(xBar, 0);
        ctx.lineTo(xBar, laneHeight);
        ctx.stroke();
      }

      if (showBeatLines) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.023)';
        ctx.lineWidth = 1;
        for (let b = 1; b < beatsPerBar; b++) {
          const xBeat = Math.round((barBeat + b) * pxPerBeat - scrollLeft) + 0.5;
          if (xBeat >= 0 && xBeat <= canvasWidth) {
            ctx.beginPath();
            ctx.moveTo(xBeat, 0);
            ctx.lineTo(xBeat, laneHeight);
            ctx.stroke();
          }
        }
      }
    }

    // 3. Sustain pedal luminous ribbon at lane bottom (piano / EP)
    if (sustainIntervals.length > 0) {
      for (const seg of sustainIntervals) {
        if (seg.endBeat < startBeatVis || seg.startBeat > endBeatVis) continue;
        const x0 = Math.max(0, seg.startBeat * pxPerBeat - scrollLeft);
        const x1 = Math.min(canvasWidth, seg.endBeat * pxPerBeat - scrollLeft);
        if (x1 > x0) {
          ctx.fillStyle = hexToRgba(spec.color, 0.24);
          ctx.fillRect(x0, laneHeight - 5, Math.max(2, x1 - x0), 3);
        }
      }
    }

    // 4. Draw notes (melodic piano-roll OR percussion drum symbols)
    const notes = compiledTrack.notes;
    if (spec.isPercussion) {
      const rowH = laneHeight / Math.max(1, drumLanes.length);
      const radius = Math.min(6, Math.max(3.2, rowH * 0.28));

      for (let i = 0; i < notes.length; i++) {
        const note = notes[i];
        if (note.startBeat + 0.5 < startBeatVis) continue;
        if (note.startBeat > endBeatVis) break;
        if (!note.drum) continue;

        const laneIdx = drumLaneIndexMap.get(note.drum);
        if (laneIdx === undefined) continue;
        const drumSpec = DRUM_BY_ID.get(note.drum);
        const cx = note.startBeat * pxPerBeat - scrollLeft;
        const cy = (laneIdx + 0.5) * rowH;

        const isActive =
          isPlaying &&
          currentTimeSec >= note.startSec - 0.015 &&
          currentTimeSec <= note.startSec + 0.14;
        const alpha = isActive ? 1 : 0.45 + note.velocity * 0.52;
        const baseColor = drumSpec?.color ?? spec.color;
        const r = isActive ? radius * 1.38 : radius * (0.78 + note.velocity * 0.32);

        ctx.save();
        if (isActive) {
          ctx.shadowColor = baseColor;
          ctx.shadowBlur = 10;
        }
        ctx.fillStyle = isActive ? '#ffffff' : hexToRgba(baseColor, alpha);
        ctx.strokeStyle = isActive ? '#ffffff' : hexToRgba(baseColor, Math.min(1, alpha + 0.2));
        ctx.lineWidth = isActive ? 2 : 1.5;

        const shape = drumSpec?.shape ?? 'circle';
        if (shape === 'circle') {
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.fill();
        } else if (shape === 'diamond') {
          ctx.beginPath();
          ctx.moveTo(cx, cy - r * 1.15);
          ctx.lineTo(cx + r * 1.15, cy);
          ctx.lineTo(cx, cy + r * 1.15);
          ctx.lineTo(cx - r * 1.15, cy);
          ctx.closePath();
          ctx.fill();
        } else if (shape === 'triangle') {
          ctx.beginPath();
          ctx.moveTo(cx, cy - r * 1.1);
          ctx.lineTo(cx + r * 1.1, cy + r * 0.9);
          ctx.lineTo(cx - r * 1.1, cy + r * 0.9);
          ctx.closePath();
          ctx.fill();
        } else {
          // Cross (Hi-hat / Crash / Ride)
          ctx.beginPath();
          ctx.moveTo(cx - r, cy - r);
          ctx.lineTo(cx + r, cy + r);
          ctx.moveTo(cx + r, cy - r);
          ctx.lineTo(cx - r, cy + r);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Draw sticky compact left drum-piece labels over subtle gradient backing
      const labelGrad = ctx.createLinearGradient(0, 0, 34, 0);
      labelGrad.addColorStop(0, 'rgba(12, 15, 23, 0.94)');
      labelGrad.addColorStop(1, 'rgba(12, 15, 23, 0)');
      ctx.fillStyle = labelGrad;
      ctx.fillRect(0, 0, 34, laneHeight);

      ctx.font = '600 9px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textBaseline = 'middle';
      for (let i = 0; i < drumLanes.length; i++) {
        const dSpec = DRUM_BY_ID.get(drumLanes[i]);
        if (!dSpec) continue;
        ctx.fillStyle = hexToRgba(dSpec.color, 0.85);
        ctx.fillText(dSpec.shortLabel, 6, (i + 0.5) * rowH);
      }
    } else {
      const padTop = 8;
      const padBottom = sustainIntervals.length > 0 ? 12 : 8;
      const usableH = laneHeight - padTop - padBottom;
      const noteH = Math.max(4, Math.min(15, (usableH / (pitchBounds.span + 1)) * 1.15));

      // Reuse the vertical shading for every note on the same pitch.
      const gradients = new Map<number, CanvasGradient>();
      ctx.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textBaseline = 'middle';

      for (let i = 0; i < notes.length; i++) {
        const note = notes[i];
        const noteEndBeat = note.startBeat + note.durationBeats;
        if (noteEndBeat < startBeatVis) continue;
        if (note.startBeat > endBeatVis) break;

        const x = note.startBeat * pxPerBeat - scrollLeft;
        const w = Math.max(2.5, note.durationBeats * pxPerBeat - 1);
        const norm = (pitchBounds.maxMidi - note.midi) / pitchBounds.span;
        const y = padTop + norm * (usableH - noteH);

        const isActive =
          isPlaying &&
          currentTimeSec >= note.startSec - 0.01 &&
          currentTimeSec <= note.endSec + 0.03;

        const fillAlpha = isActive ? 0.98 : 0.53 + note.velocity * 0.45;

        ctx.save();
        if (isActive) {
          ctx.shadowColor = spec.color;
          ctx.shadowBlur = 10;
        }
        let gradient = gradients.get(note.midi);
        if (!gradient) {
          gradient = ctx.createLinearGradient(0, y, 0, y + noteH);
          gradient.addColorStop(0, spec.color);
          gradient.addColorStop(1, hexToRgba(spec.color, .72));
          gradients.set(note.midi, gradient);
        }
        ctx.globalAlpha = fillAlpha;
        ctx.fillStyle = isActive ? '#ffffff' : gradient;
        const r = Math.min(3, noteH / 2, w / 2);
        ctx.beginPath();
        ctx.roundRect(x, y, w, noteH, r);
        ctx.fill();

        if (isActive) {
          ctx.strokeStyle = spec.color;
          ctx.lineWidth = 1.25;
          ctx.stroke();
        }

        // Inline note pitch name when zoomed cleanly
        if (w >= 26 && noteH >= 10) {
          ctx.shadowBlur = 0;
          ctx.fillStyle = isActive ? '#0a0c11' : 'rgba(10, 12, 17, 0.9)';
          const label = note.pitchName;
          ctx.fillText(label, x + 3.5, y + noteH / 2 + 0.5, w - 6);
        }
        ctx.restore();
      }
    }

    const expression = compiledTrack.track.controls?.expression;
    if (expression?.length) {
      ctx.save();
      ctx.beginPath();
      ctx.strokeStyle = '#76e6ca';
      ctx.globalAlpha = .85;
      ctx.lineWidth = 1.3;
      ctx.moveTo(-scrollLeft, laneHeight - 16);
      for (const p of expression) ctx.lineTo(p.beat * pxPerBeat - scrollLeft, laneHeight - 3 - p.value * 13);
      ctx.lineTo(totalBeats * pxPerBeat - scrollLeft, laneHeight - 3 - expression.at(-1)!.value * 13);
      ctx.stroke();
      ctx.restore();
    }

    // 5. Vertical Playhead Line
    const playheadX = playheadBeat * pxPerBeat - scrollLeft;
    if (playheadX >= -2 && playheadX <= canvasWidth + 2) {
      ctx.shadowBlur = 7;
      ctx.shadowColor = '#54efb0';
      ctx.strokeStyle = '#54efb0';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(playheadX, 0);
      ctx.lineTo(playheadX, laneHeight);
      ctx.stroke();
    }

    ctx.restore();
  }, [
    compiledTrack,
    sections,
    visible,
    beatsPerBar,
    totalBeats,
    pxPerBeat,
    laneHeight,
    canvasWidth,
    scrollLeft,
    playheadBeat,
    currentTimeSec,
    isPlaying,
    pitchBounds,
    drumLanes,
    drumLaneIndexMap,
    sustainIntervals,
    spec,
  ]);

  const findNoteAtPoint = (clientX: number, clientY: number, rect: DOMRect): CompiledNoteEvent | null => {
    const localX = clientX - rect.left;
    const localY = clientY - rect.top;
    const beatAtX = (localX + scrollLeft) / pxPerBeat;

    if (spec.isPercussion) {
      const rowH = laneHeight / Math.max(1, drumLanes.length);
      const laneIdx = Math.floor(localY / rowH);
      const targetDrum = drumLanes[laneIdx];
      if (!targetDrum) return null;
      const toleranceBeats = Math.max(0.18, 10 / pxPerBeat);

      let closest: CompiledNoteEvent | null = null;
      let bestDist = toleranceBeats;
      for (const note of compiledTrack.notes) {
        if (note.drum !== targetDrum) continue;
        const dist = Math.abs(note.startBeat - beatAtX);
        if (dist < bestDist) {
          bestDist = dist;
          closest = note;
        }
      }
      return closest;
    }

    const padTop = 8;
    const padBottom = sustainIntervals.length > 0 ? 12 : 8;
    const usableH = laneHeight - padTop - padBottom;
    const noteH = Math.max(4, Math.min(15, (usableH / (pitchBounds.span + 1)) * 1.15));

    // Check matching notes intersecting pointer X and Y
    let best: CompiledNoteEvent | null = null;
    let bestYDist = Infinity;
    for (const note of compiledTrack.notes) {
      if (note.startBeat > beatAtX + 0.08) break;
      const endBeat = Math.max(note.startBeat + note.durationBeats, note.startBeat + 6 / pxPerBeat);
      if (beatAtX >= note.startBeat - 4 / pxPerBeat && beatAtX <= endBeat) {
        const norm = (pitchBounds.maxMidi - note.midi) / pitchBounds.span;
        const cy = padTop + norm * (usableH - noteH) + noteH / 2;
        const dy = Math.abs(localY - cy);
        if (dy <= Math.max(noteH * 0.75, 8) && dy < bestYDist) {
          bestYDist = dy;
          best = note;
        }
      }
    }
    return best;
  };

  const handleMouseMove = (e: MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const hit = findNoteAtPoint(e.clientX, e.clientY, rect);
    if (hit) {
      onHoverNote({
        note: hit,
        trackName: compiledTrack.track.name,
        instrumentName: spec.zhName,
        isPercussion: spec.isPercussion,
        clientX: e.clientX,
        clientY: e.clientY,
      });
    } else {
      onHoverNote(null);
    }
  };

  const handleClick = (e: MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const localX = e.clientX - rect.left;
    const beat = Math.max(0, Math.min(totalBeats, (localX + scrollLeft) / pxPerBeat));
    onSeekBeat(beat);
  };

  return (
    <canvas
      ref={canvasRef}
      style={{ left: headerWidth, width: `${canvasWidth}px`, height: `${laneHeight}px` }}
      onMouseMove={handleMouseMove}
      onMouseLeave={() => onHoverNote(null)}
      onClick={handleClick}
      className="sticky block cursor-crosshair select-none"
    />
  );
}
