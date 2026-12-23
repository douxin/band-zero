import { useRef } from 'react';
import { Loader2, Minus, Pause, Play, Plus, Repeat, Square, Volume2, VolumeX } from 'lucide-react';
import type { PlaybackStatus } from '../../audio/BandZeroAudioEngine';
import { formatClock } from '../../shared/musicTheory';

interface TransportBarProps {
  fit: number; count: number; projectId: string;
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
  fit, count, projectId,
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
  const savedVolume = useRef(volume);
  const sliderStyle = (pct: number) => ({
    background: 'linear-gradient(to right, var(--mint) ' + pct + '%, #494e56 ' + pct + '%)',
  });

  return (
    <>
      <section className="transport" aria-label="播放控制">
        <button className="play-btn" disabled={disabled || isLoading} onClick={onTogglePlay}
          title={isPlaying ? '暂停 (Space)' : '播放 (Space)'}>
          {isLoading ? <Loader2 size={19} className="animate-spin" /> : isPlaying ?
            <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" className="ml-0.5" />}
        </button>
        <button className="icon-btn" disabled={disabled || status === 'stopped' && !currentTimeSec}
          onClick={onStop} title="停止并回到起点 (Esc)"><Square size={14} fill="currentColor" /></button>
        <button className="icon-btn" disabled={disabled} onClick={onToggleLoop}
          aria-pressed={loopEnabled} title="循环播放"><Repeat size={17} /></button>
        <span className="divider" />
        <time>{formatClock(currentTimeSec)} <span>/　{formatClock(totalSeconds)}</span></time>
        <input type="range" min={0} max={Math.max(.1, totalSeconds)} step={.01}
          value={currentTimeSec} disabled={disabled} className="seek" style={sliderStyle(progressPct)}
          aria-label="播放进度跳转" onChange={e => onSeek(Number(e.target.value))} />
        <span className="divider" />
        <button title={volume ? '静音' : '恢复音量'} className="mute" onClick={() => {
          if (volume) savedVolume.current = volume;
          onVolumeChange(volume ? 0 : savedVolume.current);
        }}>{volume ? <Volume2 size={20} /> : <VolumeX size={20} />}</button>
        <input type="range" min={0} max={110} value={Math.round(volume * 100)}
          aria-label="总音量" className="volume" style={sliderStyle(volume / 1.1 * 100)}
          onChange={e => onVolumeChange(Number(e.target.value) / 100)} />
      </section>
      <section className="view-options" aria-label="谱面显示">
        <b>音轨 {count}</b>
        <code title="项目 ID">{projectId}</code>
        <span className="position">{currentBar} / {totalBars} 小节</span>
        <span className="section-name">{currentSectionName}</span>
        <button className="follow" role="switch" aria-checked={autoFollow} onClick={onToggleAutoFollow}>跟随播放<i /></button>
        <button className="icon-btn" title="缩小时间轴" onClick={onZoomOut} disabled={pxPerBeat <= fit}><Minus size={16} /></button>
        <button className="icon-btn" title="放大时间轴" onClick={onZoomIn} disabled={pxPerBeat >= 96}><Plus size={16} /></button>
        <button className="outline-btn" title="适配全曲总览" onClick={onZoomFit}>全曲</button>
      </section>
    </>
  );
}
