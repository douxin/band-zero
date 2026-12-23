import { useRef, type RefObject } from 'react';
import { ChevronDown, Download, SkipBack, Loader2, Minus, Pause, Play, Plus, Repeat, Square, Volume2, VolumeX } from 'lucide-react';
import type { PlaybackStatus } from '../../audio/BandZeroAudioEngine';
import { formatClock } from '../../shared/musicTheory';

interface TransportBarProps {
  fit: number; count: number; projectId: string;
  bpm: number;
  meter: string;
  levelRef: RefObject<HTMLMeterElement | null>;
  onExportWav: () => void;
  onExportMidi: () => void;
  exporting: boolean;
  status: PlaybackStatus;
  currentTimeSec: number;
  totalSeconds: number;
  currentBar: number;
  totalBars: number;
  currentSectionName?: string;
  loopEnabled: boolean;
  volume: number;
  pxPerBeat: number;
  autoFollow: boolean;
  disabled?: boolean;
  onTogglePlay: () => void;
  onStop: () => void;
  onSeek: (sec: number) => void;
  onToggleLoop: () => void;
  onVolumeChange: (vol: number) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onZoomFit: () => void;
  onToggleAutoFollow: () => void;
}

export function TransportBar({
  fit, count, projectId, bpm, meter, levelRef, onExportMidi, onExportWav, exporting,
  status,
  currentTimeSec,
  totalSeconds,
  currentBar,
  totalBars,
  currentSectionName,
  loopEnabled,
  volume,
  pxPerBeat,
  autoFollow,
  disabled,
  onTogglePlay,
  onStop,
  onSeek,
  onToggleLoop,
  onVolumeChange,
  onZoomIn,
  onZoomOut,
  onZoomFit,
  onToggleAutoFollow,
}: TransportBarProps) {
  const isPlaying = status === 'playing';
  const isLoading = status === 'loading';
  const progressPct = totalSeconds > 0 ? Math.min(100, (currentTimeSec / totalSeconds) * 100) : 0;
  const savedVolume = useRef(volume || .88);
  const exportsRef = useRef<HTMLDetailsElement>(null);
  const sliderStyle = (pct: number) => ({
    background: 'linear-gradient(to right, var(--mint) ' + pct + '%, #494e56 ' + pct + '%)',
  });

  return (
    <>
      <section className="transport" aria-label="播放控制">
        <div className="playback">
          <button className="icon-btn" disabled={disabled} onClick={() => onSeek(0)} title="回到起点">
            <SkipBack size={17} fill="currentColor" />
          </button>
          <button className="play-btn" disabled={disabled || isLoading} onClick={onTogglePlay}
            title={isPlaying ? '暂停 (Space)' : '播放 (Space)'}>
            {isLoading ? <Loader2 size={19} className="animate-spin" /> : isPlaying ?
              <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" className="ml-0.5" />}
          </button>
          <button className="icon-btn" disabled={disabled || status === 'stopped' && !currentTimeSec}
            onClick={onStop} title="停止并回到起点 (Esc)"><Square size={15} fill="currentColor" /></button>
          <button className="icon-btn" disabled={disabled} onClick={onToggleLoop}
            aria-pressed={loopEnabled} title="循环播放"><Repeat size={18} /></button>
        </div>
        <div className="readout">
          <time>{formatClock(currentTimeSec)} <span>/ {formatClock(totalSeconds)}</span></time>
          <span>{bpm} <small>BPM</small></span>
          <span title="节拍">{meter}</span>
          <span>{currentBar}<small> / {totalBars} 小节</small></span>
        </div>
        <div className="output">
          <button title={volume ? '静音' : '恢复音量'} className="mute" onClick={() => {
            if (volume) savedVolume.current = volume;
            onVolumeChange(volume ? 0 : savedVolume.current);
          }}>{volume ? <Volume2 size={20} /> : <VolumeX size={20} />}</button>
          <div className="master">
            <input type="range" min={0} max={110} value={Math.round(volume * 100)}
              aria-label="总音量" className="volume" style={sliderStyle(volume / 1.1 * 100)}
              onChange={e => onVolumeChange(Number(e.target.value) / 100)} />
            <meter ref={levelRef} aria-label="实时输出电平" title="输出峰值 · −60 至 0 dBFS" min={0} max={1} value={0} />
          </div>
          <details className="exports" ref={exportsRef}
            onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) e.currentTarget.open = false; }}
            onKeyDown={e => {
              if (e.key === 'Escape' && e.currentTarget.open) {
                e.preventDefault();
                e.currentTarget.open = false;
                e.currentTarget.querySelector('summary')?.focus();
              }
            }}>
            <summary className="outline-btn" aria-label="导出">
              {exporting ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
              <span>导出</span><ChevronDown size={14} />
            </summary>
            <div className="popup">
              <button disabled={disabled || exporting} onClick={() => { exportsRef.current!.open = false; onExportWav(); }}>导出 WAV</button>
              <button disabled={disabled} onClick={() => { exportsRef.current!.open = false; onExportMidi(); }}>导出 MIDI</button>
              <p>导出全部音轨，不受静音和独奏影响</p>
            </div>
          </details>
        </div>
        <input type="range" min={0} max={Math.max(.1, totalSeconds)} step={.01}
          value={currentTimeSec} disabled={disabled} className="seek" style={sliderStyle(progressPct)}
          aria-label="播放进度跳转" onChange={e => onSeek(Number(e.target.value))} />
      </section>
      <section className="view-options" aria-label="谱面显示">
        <b>音轨 {count}</b>
        <code title="项目 ID">{projectId}</code>
        <span className="section-name">{currentSectionName}</span>
        <button className="follow" role="switch" aria-checked={autoFollow} onClick={onToggleAutoFollow}>跟随播放<i /></button>
        <button className="icon-btn" title="缩小时间轴" onClick={onZoomOut} disabled={pxPerBeat <= fit}><Minus size={16} /></button>
        <button className="icon-btn" title="放大时间轴" onClick={onZoomIn} disabled={pxPerBeat >= 96}><Plus size={16} /></button>
        <button className="outline-btn" title="适配全曲总览" onClick={onZoomFit}>全曲</button>
      </section>
    </>
  );
}
