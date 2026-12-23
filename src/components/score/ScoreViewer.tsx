import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { DRUM_BY_ID, INSTRUMENT_BY_ID } from '../../shared/instruments';
import { beatToBarInfo, midiToNoteName } from '../../shared/musicTheory';
import type { Score } from '../../shared/schema';
import type { CompiledTimeline } from '../../shared/timeline';
import { InstrumentIcon } from '../icons/InstrumentIcon';
import { type HoveredNoteInfo, TrackLaneCanvas } from './TrackLaneCanvas';

interface ScoreViewerProps {
  score: Score;
  timeline: CompiledTimeline;
  currentTimeSec: number;
  isPlaying: boolean;
  pxPerBeat: number;
  autoFollow: boolean;
  onViewportWidthChange?: (width: number) => void;
  onSeekSec: (sec: number) => void;
}

const LEFT_HEADER_WIDTH = 224;
const RULER_HEIGHT = 48;

export function ScoreViewer({
  score,
  timeline,
  currentTimeSec,
  isPlaying,
  pxPerBeat,
  autoFollow,
  onViewportWidthChange,
  onSeekSec,
}: ScoreViewerProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [scrollLeft, setScrollLeft] = useState(0);
  const [viewportWidth, setViewportWidth] = useState(900);
  const [hovered, setHovered] = useState<HoveredNoteInfo | null>(null);

  const playheadBeat = useMemo(() => timeline.secToBeat(currentTimeSec), [timeline, currentTimeSec]);
  const timelineWidthPx = Math.max(viewportWidth, Math.ceil(timeline.totalBeats * pxPerBeat) + 48);

  // Measure visible timeline width
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    const update = () => {
      const w = Math.max(320, el.clientWidth - LEFT_HEADER_WIDTH);
      setViewportWidth(w);
      onViewportWidthChange?.(w);
    };

    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [onViewportWidthChange]);

  // Auto-follow playhead while playing
  useEffect(() => {
    if (!isPlaying || !autoFollow || !scrollRef.current) return;
    const el = scrollRef.current;
    const playheadPx = playheadBeat * pxPerBeat;
    const visibleStart = el.scrollLeft;
    const visibleEnd = visibleStart + viewportWidth;

    if (playheadPx > visibleEnd - viewportWidth * 0.2 || playheadPx < visibleStart) {
      const target = Math.max(0, playheadPx - viewportWidth * 0.25);
      el.scrollLeft = target;
      setScrollLeft(target);
    }
  }, [isPlaying, autoFollow, playheadBeat, pxPerBeat, viewportWidth]);

  // Compute active track set for subtle left-header icon pulse during playback
  const activeTrackIds = useMemo(() => {
    const active = new Set<string>();
    if (!isPlaying) return active;

    for (const ct of timeline.tracks) {
      const spec = INSTRUMENT_BY_ID.get(ct.track.instrument);
      const isPerc = spec?.isPercussion ?? false;
      // Binary search around currentTimeSec
      const notes = ct.notes;
      let lo = 0;
      let hi = notes.length - 1;
      while (lo <= hi) {
        const mid = (lo + hi) >>> 1;
        if (notes[mid].startSec <= currentTimeSec) {
          lo = mid + 1;
        } else {
          hi = mid - 1;
        }
      }
      // Scan backwards briefly to catch any overlapping sounding notes
      const startCheck = Math.max(0, hi - 14);
      for (let i = hi; i >= startCheck; i--) {
        const n = notes[i];
        const endCheck = isPerc ? n.startSec + 0.14 : n.endSec;
        if (currentTimeSec >= n.startSec - 0.01 && currentTimeSec <= endCheck) {
          active.add(ct.track.id);
          break;
        }
      }
    }
    return active;
  }, [isPlaying, timeline.tracks, currentTimeSec]);

  // Visible bar ticks for the top ruler
  const barTicks = useMemo(() => {
    const startBar = Math.max(0, Math.floor(scrollLeft / pxPerBeat / timeline.beatsPerBar) - 1);
    const endBar = Math.min(
      timeline.totalBars,
      Math.ceil((scrollLeft + viewportWidth) / pxPerBeat / timeline.beatsPerBar) + 1
    );
    const barPx = timeline.beatsPerBar * pxPerBeat;
    const step = barPx < 22 ? 4 : barPx < 42 ? 2 : 1;

    const list: Array<{ bar: number; x: number; showLabel: boolean }> = [];
    for (let bar = startBar; bar <= endBar; bar++) {
      list.push({
        bar: bar + 1,
        x: bar * timeline.beatsPerBar * pxPerBeat,
        showLabel: bar % step === 0,
      });
    }
    return list;
  }, [scrollLeft, pxPerBeat, timeline.beatsPerBar, timeline.totalBars, viewportWidth]);

  const handleRulerSeek = (e: MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const beat = Math.max(0, Math.min(timeline.totalBeats, x / pxPerBeat));
    onSeekSec(timeline.beatToSec(beat));
  };

  const handleSeekBeat = (beat: number) => {
    onSeekSec(timeline.beatToSec(beat));
  };

  return (
    <div className="relative flex flex-1 flex-col overflow-hidden bg-[#0a0c11]">
      <div
        ref={scrollRef}
        onScroll={(e) => setScrollLeft(e.currentTarget.scrollLeft)}
        className="relative flex-1 overflow-auto"
      >
        <div style={{ width: `${LEFT_HEADER_WIDTH + timelineWidthPx}px` }} className="min-h-full">
          {/* Sticky Top Timeline Ruler Row */}
          <div
            style={{ height: `${RULER_HEIGHT}px` }}
            className="sticky top-0 z-30 flex border-b border-white/10 bg-[#10141e]/95 backdrop-blur"
          >
            {/* Corner Sticky Cell */}
            <div
              style={{ width: `${LEFT_HEADER_WIDTH}px` }}
              className="sticky left-0 z-40 flex shrink-0 items-center justify-between border-r border-white/10 bg-[#10141e] px-4"
            >
              <span className="text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">
                乐器编配 ({timeline.tracks.length})
              </span>
              <span className="rounded bg-white/6 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                只读谱面
              </span>
            </div>

            {/* Interactive Timeline Ruler */}
            <div
              style={{ width: `${timelineWidthPx}px` }}
              onClick={handleRulerSeek}
              className="relative cursor-pointer select-none"
            >
              {/* Sections Colored Strip */}
              <div className="relative h-5 border-b border-white/6 bg-[#0d1018]">
                {(score.sections ?? []).map((sec) => {
                  const left = sec.startBeat * pxPerBeat;
                  const width = Math.max(4, (sec.endBeat - sec.startBeat) * pxPerBeat);
                  const color = sec.color ?? '#6366f1';
                  return (
                    <div
                      key={sec.id}
                      style={{
                        left: `${left}px`,
                        width: `${width}px`,
                        backgroundColor: `${color}26`,
                        borderLeft: `2px solid ${color}`,
                      }}
                      title={`${sec.name} (click to jump)`}
                      className="absolute inset-y-0 flex items-center overflow-hidden px-2"
                    >
                      <span className="truncate text-[10px] font-semibold text-zinc-200">
                        {sec.name}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Bar Number Ticks */}
              <div className="relative h-7">
                {barTicks.map((tick) => (
                  <div
                    key={tick.bar}
                    style={{ left: `${tick.x}px` }}
                    className="absolute inset-y-0 flex items-center border-l border-white/12 pl-1.5"
                  >
                    {tick.showLabel && (
                      <span className="font-mono text-[10px] tabular-nums text-zinc-400">
                        {tick.bar}
                      </span>
                    )}
                  </div>
                ))}
              </div>

              {/* Playhead Cap Triangle on Ruler */}
              <div
                style={{ transform: `translateX(${playheadBeat * pxPerBeat - 5}px)` }}
                className="pointer-events-none absolute top-0 bottom-0 left-0 z-20"
              >
                <div className="h-0 w-0 border-x-[5px] border-t-[7px] border-x-transparent border-t-indigo-400" />
                <div className="mx-auto h-full w-[1.5px] bg-white/90" />
              </div>
            </div>
          </div>

          {/* Vertically Stacked Instrument Lanes */}
          <div className="divide-y divide-white/8">
            {timeline.tracks.map((ct) => {
              const spec = INSTRUMENT_BY_ID.get(ct.track.instrument)!;
              const isActive = activeTrackIds.has(ct.track.id);
              const laneHeight = spec.isPercussion
                ? Math.max(92, Math.min(180, Math.max(4, ct.usedDrums.length) * 20))
                : 112;

              const rangeSummary = spec.isPercussion
                ? `${ct.usedDrums.length} 鼓件`
                : ct.notes.length > 0
                  ? `${midiToNoteName(ct.minMidi)}–${midiToNoteName(ct.maxMidi)}`
                  : '空轨';

              return (
                <div key={ct.track.id} className="flex">
                  {/* Sticky Left Instrument Identity Column (strictly read-only, zero controls) */}
                  <div
                    style={{ width: `${LEFT_HEADER_WIDTH}px`, height: `${laneHeight}px` }}
                    className="sticky left-0 z-20 flex shrink-0 items-center gap-3 border-r border-white/10 bg-[#10131d] px-4 transition-colors"
                  >
                    <div
                      style={{
                        backgroundColor: isActive ? `${spec.color}33` : spec.accentBg,
                        borderColor: isActive ? spec.color : `${spec.color}40`,
                        boxShadow: isActive ? `0 0 18px ${spec.color}45` : 'none',
                      }}
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition-all duration-150"
                    >
                      <InstrumentIcon instrument={ct.track.instrument} size={20} />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-xs font-semibold text-zinc-100">
                          {ct.track.name}
                        </span>
                        {isActive && (
                          <span
                            style={{ backgroundColor: spec.color }}
                            className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full"
                          />
                        )}
                      </div>
                      <div className="mt-0.5 truncate text-[11px] text-zinc-400">
                        {spec.zhName}
                      </div>
                      <div className="mt-1 flex items-center gap-2 font-mono text-[10px] text-zinc-500">
                        <span>{rangeSummary}</span>
                        <span>·</span>
                        <span>{ct.notes.length} 音符</span>
                      </div>
                    </div>
                  </div>

                  {/* Synchronized Canvas Timeline Lane */}
                  <div
                    style={{ width: `${timelineWidthPx}px`, height: `${laneHeight}px` }}
                    className="relative bg-[#0c0f17]"
                  >
                    <TrackLaneCanvas
                      compiledTrack={ct}
                      beatsPerBar={timeline.beatsPerBar}
                      totalBeats={timeline.totalBeats}
                      pxPerBeat={pxPerBeat}
                      laneHeight={laneHeight}
                      viewportWidth={viewportWidth}
                      scrollLeft={scrollLeft}
                      playheadBeat={playheadBeat}
                      currentTimeSec={currentTimeSec}
                      isPlaying={isPlaying}
                      onHoverNote={setHovered}
                      onSeekBeat={handleSeekBeat}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Floating Read-Only Note Inspector Tooltip */}
      {hovered && (
        <NoteTooltip
          info={hovered}
          numerator={score.timing.timeSignature.numerator}
          denominator={score.timing.timeSignature.denominator}
        />
      )}
    </div>
  );
}

function NoteTooltip({
  info,
  numerator,
  denominator,
}: {
  info: HoveredNoteInfo;
  numerator: number;
  denominator: number;
}) {
  const { note } = info;
  const barInfo = beatToBarInfo(note.startBeat, numerator, denominator);
  const drumSpec = note.drum ? DRUM_BY_ID.get(note.drum) : undefined;
  const titleLabel = info.isPercussion && drumSpec
    ? `${drumSpec.zhName} (${drumSpec.name})`
    : `${note.pitchName} · MIDI ${note.midi}`;

  const left = Math.min(window.innerWidth - 230, info.clientX + 14);
  const top = Math.max(12, info.clientY - 76);

  return (
    <div
      style={{ left: `${left}px`, top: `${top}px` }}
      className="pointer-events-none fixed z-50 w-52 rounded-xl border border-white/15 bg-[#151926]/95 px-3 py-2 text-xs shadow-2xl backdrop-blur"
    >
      <div className="font-semibold text-zinc-100">{titleLabel}</div>
      <div className="mt-0.5 text-[11px] text-zinc-400">{info.trackName}</div>
      <div className="mt-1.5 grid grid-cols-2 gap-x-2 gap-y-0.5 border-t border-white/8 pt-1.5 font-mono text-[10px] text-zinc-300">
        <span>位置</span>
        <span className="text-right">
          Bar {barInfo.bar} · Beat {barInfo.beatInBar.toFixed(2)}
        </span>
        {!info.isPercussion && (
          <>
            <span>时值</span>
            <span className="text-right">
              {note.durationBeats.toFixed(2)} 拍 ({note.durationSec.toFixed(2)}s)
            </span>
          </>
        )}
        <span>力度</span>
        <span className="text-right">{Math.round(note.velocity * 100)}%</span>
      </div>
    </div>
  );
}
