import { useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import type { Monitor, MonitorMode } from '../../audio/monitor';
import { DRUM_BY_ID, INSTRUMENT_BY_ID } from '../../shared/instruments';
import { beatToBarInfo, midiToNoteName } from '../../shared/musicTheory';
import type { Score } from '../../shared/schema';
import type { CompiledTimeline } from '../../shared/timeline';
import { InstrumentIcon } from '../icons/InstrumentIcon';
import { type HoveredNoteInfo, TrackLaneCanvas } from './TrackLaneCanvas';

interface ScoreViewerProps {
  monitor: Monitor;
  silent: ReadonlySet<string>;
  onMonitor: (id: string, mode: MonitorMode) => void;
  onResetMonitor: () => void;
  score: Score;
  timeline: CompiledTimeline;
  currentTimeSec: number;
  isPlaying: boolean;
  pxPerBeat: number;
  autoFollow: boolean;
  onManualScroll: () => void;
  onViewportWidthChange?: (width: number) => void;
  onSeekSec: (sec: number) => void;
}


const RULER_HEIGHT = 48;

export function ScoreViewer({
  score, monitor, silent, onMonitor, onResetMonitor,
  timeline,
  currentTimeSec,
  isPlaying,
  pxPerBeat,
  autoFollow,
  onManualScroll,
  onViewportWidthChange,
  onSeekSec,
}: ScoreViewerProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const lastScrollLeft = useRef(0);
  const [headerWidth, setHeaderWidth] = useState(256);
  const [height, setHeight] = useState(600);
  const [scrollLeft, setScrollLeft] = useState(0);
  const [viewportWidth, setViewportWidth] = useState(900);
  const [hovered, setHovered] = useState<HoveredNoteInfo | null>(null);

  const playheadBeat = useMemo(() => timeline.secToBeat(currentTimeSec), [timeline, currentTimeSec]);
  const timelineWidthPx = Math.max(viewportWidth, Math.ceil(timeline.totalBeats * pxPerBeat) + 12);

  // Measure visible timeline width
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;

    const update = () => {
      const column = el.clientWidth < 650 ? 132 : el.clientWidth < 960 ? 212 : 256;
      setHeaderWidth(column);
      setHeight(el.clientHeight);
      const w = Math.max(1, el.clientWidth - column);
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
      lastScrollLeft.current = el.scrollLeft;
      setScrollLeft(el.scrollLeft);
    }
  }, [isPlaying, autoFollow, playheadBeat, pxPerBeat, viewportWidth]);

  // Beat order may differ from actual onset order after microtiming adjustments.
  const activeTrackIds = useMemo(() => {
    const active = new Set<string>();
    if (!isPlaying) return active;
    for (const ct of timeline.tracks) {
      if (silent.has(ct.track.id)) continue;
      const drums = INSTRUMENT_BY_ID.get(ct.track.instrument)?.isPercussion;
      if (ct.notes.some(n => currentTimeSec >= n.startSec &&
          currentTimeSec <= (drums ? n.startSec + 0.14 : n.endSec))) {
        active.add(ct.track.id);
      }
    }
    return active;
  }, [isPlaying, timeline.tracks, currentTimeSec, silent]);

  // Visible bar ticks for the top ruler
  const barTicks = useMemo(() => {
    const startBar = Math.max(0, Math.floor(scrollLeft / pxPerBeat / timeline.beatsPerBar) - 1);
    const endBar = Math.min(
      timeline.totalBars,
      Math.ceil((scrollLeft + viewportWidth) / pxPerBeat / timeline.beatsPerBar) + 1
    );
    const barPx = timeline.beatsPerBar * pxPerBeat;
    const step = 2 ** Math.max(0, Math.ceil(Math.log2(24 / barPx)));

    const list: Array<{ bar: number; x: number; showLabel: boolean }> = [];
    for (let bar = startBar; bar <= endBar && bar < timeline.totalBars; bar++) {
      if (barPx < 7 && bar % step !== 0) continue;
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
    <div className="relative flex flex-1 flex-col overflow-hidden bg-[#15171b]">
      <div
        ref={scrollRef}
        onScroll={e => {
          const left = e.currentTarget.scrollLeft;
          if (left === lastScrollLeft.current) return;
          lastScrollLeft.current = left;
          setScrollLeft(left);
          if (isPlaying && autoFollow && timelineWidthPx > viewportWidth) onManualScroll();
        }}
        className="relative flex-1 overflow-auto overscroll-contain"
      >
        <div style={{ width: `${headerWidth + timelineWidthPx}px` }} className="min-h-full">
          {/* Sticky Top Timeline Ruler Row */}
          <div
            style={{ height: `${RULER_HEIGHT}px` }}
            className="sticky top-0 z-30 flex border-b border-white/10 bg-[#202228]/95 backdrop-blur"
          >
            {/* Corner Sticky Cell */}
            <div
              style={{ width: `${headerWidth}px` }}
              className="sticky left-0 z-40 flex shrink-0 items-center justify-between border-r border-white/10 bg-[#202228] px-3"
            >
              <span className="text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">
                乐器
              </span>
              {monitor.size ? <button className="reset-monitor" onClick={onResetMonitor} title="清除所有静音和独奏">
                重置 M/S
              </button> : <span className="text-[11px] text-zinc-400">只读谱面</span>}
            </div>

            {/* Interactive Timeline Ruler */}
            <div
              style={{ width: `${timelineWidthPx}px` }}
              onClick={handleRulerSeek}
              className="relative cursor-pointer select-none"
            >
              {/* Sections Colored Strip */}
              <div className="relative h-5 border-b border-white/6 bg-[#14161a]">
                {(score.sections ?? []).map((sec, index) => {
                  const left = sec.startBeat * pxPerBeat;
                  const width = Math.max(4, (sec.endBeat - sec.startBeat) * pxPerBeat);
                  const shortName = sec.name.split(' · ')[0];
                  const label = width < 48 ? index + 1 : width < sec.name.length * 7 + 20 ? shortName : sec.name;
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
                      title={`${sec.name} · 点击定位`}
                      className="absolute inset-y-0 flex items-center overflow-hidden px-1"
                    >
                      <span className="truncate text-[10px] font-semibold text-zinc-200">
                        {label}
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
                <div className="h-0 w-0 border-x-[5px] border-t-[7px] border-x-transparent border-t-[#54efb0]" />
                <div className="mx-auto h-full w-[1.5px] bg-[#54efb0]" />
              </div>
            </div>
          </div>

          {/* Vertically Stacked Instrument Lanes */}
          <div className="divide-y divide-white/8">
            {timeline.tracks.map((ct) => {
              const spec = INSTRUMENT_BY_ID.get(ct.track.instrument)!;
              const isActive = activeTrackIds.has(ct.track.id);
              const minimum = Math.max(headerWidth === 132 ? 110 : 96, ct.usedDrums.length * 14);
              const isSilent = silent.has(ct.track.id);
              const mode = monitor.get(ct.track.id);
              const laneHeight = Math.max(minimum, Math.floor((height - RULER_HEIGHT) / timeline.tracks.length) - 1);

              const rangeSummary = spec.isPercussion
                ? `${ct.usedDrums.length} 鼓件`
                : ct.notes.length > 0
                  ? `${midiToNoteName(ct.minMidi)}–${midiToNoteName(ct.maxMidi)}`
                  : '空轨';

              return (
                <div key={ct.track.id} className="flex">
                  <div
                    style={{ width: headerWidth, height: laneHeight, '--tone': spec.color } as CSSProperties}
                    className={'lane-title sticky left-0 z-20 shrink-0' + (isActive ? ' sounding' : '') + (isSilent ? ' silent' : '')}
                    title={[ct.track.name, spec.zhName, rangeSummary, ct.notes.length + ' 音符'].join(' · ')}
                  >
                    <InstrumentIcon instrument={ct.track.instrument} size={48} />
                    <div className="lane-name">{ct.track.name}</div>
                    <div className="lane-spec">{spec.zhName} · {rangeSummary}</div>
                    <div className="lane-controls">
                      <button aria-pressed={mode === 'mute'} title={'静音 · ' + ct.track.name}
                        aria-label={'静音 · ' + ct.track.name} onClick={() => onMonitor(ct.track.id, 'mute')}>M</button>
                      <button aria-pressed={mode === 'solo'} title={'独奏 · ' + ct.track.name}
                        aria-label={'独奏 · ' + ct.track.name} onClick={() => onMonitor(ct.track.id, 'solo')}>S</button>
                      <span>{ct.notes.length} 音符</span>
                    </div>
                  </div>

                  <div
                    style={{ width: timelineWidthPx, height: laneHeight }}
                    className={'relative bg-[#15171b]' + (isSilent ? ' opacity-40' : '')}
                  >
                    <TrackLaneCanvas
                      sections={score.sections}
                      compiledTrack={ct}
                      beatsPerBar={timeline.beatsPerBar}
                      totalBeats={timeline.totalBeats}
                      pxPerBeat={pxPerBeat}
                      laneHeight={laneHeight}
                      viewportWidth={viewportWidth}
                      headerWidth={headerWidth}
                      scrollLeft={scrollLeft}
                      playheadBeat={playheadBeat}
                      currentTimeSec={currentTimeSec}
                      isPlaying={isPlaying && !isSilent}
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
    : note.targetMidi === undefined ? `${note.pitchName} · MIDI ${note.midi}`
    : `${note.pitchName} → ${midiToNoteName(note.targetMidi)}`;

  const left = Math.max(4, Math.min(window.innerWidth - 230, info.clientX + 14));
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
        {note.articulation !== 'normal' && <>
          <span>奏法</span><span className="text-right">{note.articulation}</span>
        </>}
        <span>力度</span>
        <span className="text-right">{Math.round(note.velocity * 100)}%</span>
      </div>
    </div>
  );
}
