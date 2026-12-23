import {
  Loader2,
  Maximize2,
  Pause,
  Play,
  Repeat,
  Square,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
  LocateFixed,
} from 'lucide-react';
import type { PlaybackStatus } from '../../audio/BandAudioEngine';
import { formatClock } from '../../shared/musicTheory';

interface TransportBarProps {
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

  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-white/8 bg-[#10131c]/95 px-5 py-2.5 backdrop-blur">
      {/* Primary Transport Buttons */}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={disabled || isLoading}
          onClick={onTogglePlay}
          title={isPlaying ? '暂停 (Space)' : '播放 (Space)'}
          className="flex h-9 w-9 items-center justify-center rounded-full bg-indigo-500 text-white shadow-md shadow-indigo-500/25 transition hover:bg-indigo-400 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {isLoading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : isPlaying ? (
            <Pause className="h-4 w-4 fill-current" />
          ) : (
            <Play className="ml-0.5 h-4 w-4 fill-current" />
          )}
        </button>

        <button
          type="button"
          disabled={disabled || status === 'stopped'}
          onClick={onStop}
          title="停止并回到起点 (Esc)"
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/8 bg-white/4 text-zinc-300 transition hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-35"
        >
          <Square className="h-3.5 w-3.5 fill-current" />
        </button>

        <button
          type="button"
          disabled={disabled}
          onClick={onToggleLoop}
          title={loopEnabled ? '已开启循环播放' : '开启循环播放'}
          className={`flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition disabled:opacity-35 ${
            loopEnabled
              ? 'border-indigo-400/40 bg-indigo-500/20 text-indigo-200'
              : 'border-white/8 bg-white/4 text-zinc-400 hover:bg-white/8 hover:text-zinc-200'
          }`}
        >
          <Repeat className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">循环</span>
        </button>
      </div>

      {/* Timecode + Bar/Section Readout */}
      <div className="flex items-center gap-2.5 rounded-lg border border-white/8 bg-[#0b0e15] px-3 py-1.5">
        <span className="font-mono text-xs font-semibold tabular-nums text-zinc-100">
          {formatClock(currentTimeSec)}
          <span className="mx-1 text-zinc-600">/</span>
          <span className="text-zinc-400">{formatClock(totalSeconds)}</span>
        </span>
        <span className="h-3.5 w-px bg-white/10" />
        <span className="font-mono text-[11px] tabular-nums text-zinc-400">
          Bar <span className="text-zinc-200">{currentBar}</span>/{totalBars}
        </span>
        {currentSectionName && (
          <>
            <span className="h-3.5 w-px bg-white/10" />
            <span className="max-w-[130px] truncate text-[11px] font-medium text-indigo-300">
              {currentSectionName}
            </span>
          </>
        )}
      </div>

      {/* Interactive Progress Scrubber */}
      <div className="relative flex min-w-[160px] flex-1 items-center px-1">
        <div className="relative h-2 w-full rounded-full bg-white/8">
          <div
            className="pointer-events-none absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-indigo-500 to-sky-400"
            style={{ width: `${progressPct}%` }}
          />
          <input
            type="range"
            min={0}
            max={Math.max(0.1, totalSeconds)}
            step={0.05}
            value={Math.min(totalSeconds, currentTimeSec)}
            disabled={disabled}
            onChange={(e) => onSeek(Number(e.target.value))}
            aria-label="播放进度跳转"
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
          />
        </div>
      </div>

      {/* Global Master Volume (listening control only) */}
      <div className="flex items-center gap-2 rounded-lg border border-white/8 bg-white/3 px-2.5 py-1.5">
        <button
          type="button"
          onClick={() => onVolumeChange(volume > 0 ? 0 : 0.88)}
          title={volume > 0 ? '静音' : '恢复音量'}
          className="text-zinc-400 transition hover:text-zinc-200"
        >
          {volume <= 0.01 ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
        </button>
        <input
          type="range"
          min={0}
          max={110}
          value={Math.round(volume * 100)}
          onChange={(e) => onVolumeChange(Number(e.target.value) / 100)}
          aria-label="总音量"
          className="h-1 w-20 cursor-pointer accent-indigo-400"
        />
      </div>

      {/* View Zoom & Auto-Follow (read-only score inspection aids) */}
      <div className="flex items-center gap-1 rounded-lg border border-white/8 bg-white/3 p-1">
        <button
          type="button"
          onClick={onZoomOut}
          title="缩小时间轴"
          className="rounded p-1 text-zinc-400 transition hover:bg-white/8 hover:text-zinc-100"
        >
          <ZoomOut className="h-3.5 w-3.5" />
        </button>
        <span className="min-w-[44px] text-center font-mono text-[11px] tabular-nums text-zinc-400">
          {Math.round(pxPerBeat)}px
        </span>
        <button
          type="button"
          onClick={onZoomIn}
          title="放大时间轴（看清单个音名）"
          className="rounded p-1 text-zinc-400 transition hover:bg-white/8 hover:text-zinc-100"
        >
          <ZoomIn className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onZoomFit}
          title="适配全曲总览"
          className="rounded p-1 text-zinc-400 transition hover:bg-white/8 hover:text-zinc-100"
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </button>
        <span className="mx-0.5 h-3.5 w-px bg-white/10" />
        <button
          type="button"
          onClick={onToggleAutoFollow}
          title={autoFollow ? '播放头自动跟随已开启' : '播放头自动跟随已关闭'}
          className={`rounded p-1 transition ${
            autoFollow
              ? 'bg-indigo-500/20 text-indigo-300'
              : 'text-zinc-500 hover:bg-white/8 hover:text-zinc-300'
          }`}
        >
          <LocateFixed className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
