import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  FileAudio,
  FileMusic,
  Loader2,
  Sparkles,
  Terminal,
} from 'lucide-react';
import { fetchProjectDetail } from '../api/client';
import { BandAudioEngine, type PlaybackStatus } from '../audio/BandAudioEngine';
import { exportScoreToMidiBlob } from '../audio/export/midiExporter';
import { exportScoreToWav } from '../audio/export/wavExporter';
import type { ProjectSyncMessage, SyncConnectionState } from '../hooks/useProjectSync';
import { beatToBarInfo } from '../shared/musicTheory';
import type { Score } from '../shared/schema';
import { compileTimeline } from '../shared/timeline';
import { ScoreViewer } from '../components/score/ScoreViewer';
import { TransportBar } from '../components/score/TransportBar';
import { SyncBadge } from './ProjectsPage';

interface ProjectDetailPageProps {
  projectId: string;
  syncStatus: SyncConnectionState;
  lastSyncEvent: ProjectSyncMessage | null;
  onBack: () => void;
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function ProjectDetailPage({
  projectId,
  syncStatus,
  lastSyncEvent,
  onBack,
}: ProjectDetailPageProps) {
  const [score, setScore] = useState<Score | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [playbackStatus, setPlaybackStatus] = useState<PlaybackStatus>('stopped');
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [loopEnabled, setLoopEnabled] = useState(false);
  const [volume, setVolume] = useState(0.88);
  const [pxPerBeat, setPxPerBeat] = useState(32);
  const [autoFollow, setAutoFollow] = useState(true);
  const [viewportWidth, setViewportWidth] = useState(960);

  const [exportingWavStage, setExportingWavStage] = useState<string | null>(null);
  const [copiedHint, setCopiedHint] = useState(false);

  const engineRef = useRef<BandAudioEngine | null>(null);
  const rafRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4200);
  }, []);

  const timeline = useMemo(() => (score ? compileTimeline(score) : null), [score]);

  // Initialize audio engine once per project page lifecycle
  useEffect(() => {
    const engine = new BandAudioEngine({
      onStatusChange: (status) => setPlaybackStatus(status),
      onTimeUpdate: (t) => setCurrentTimeSec(t),
      onEnded: () => setCurrentTimeSec(0),
      onError: (err) => showToast(`音频播放错误：${err.message}`),
    });
    engineRef.current = engine;

    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      engine.dispose();
      engineRef.current = null;
    };
  }, [showToast]);

  // Load initial score
  const loadProject = useCallback(
    async (isLiveUpdate = false) => {
      try {
        if (!isLiveUpdate) setLoading(true);
        setError(null);
        const { project } = await fetchProjectDetail(projectId);
        const wasPlaying = engineRef.current?.getStatus() === 'playing';
        setScore(project);
        engineRef.current?.loadScore(project);

        if (isLiveUpdate) {
          const noteCount = project.tracks.reduce((sum, t) => sum + t.notes.length, 0);
          showToast(
            wasPlaying
              ? `作品已由 Agent 更新（${project.tracks.length} 轨 · ${noteCount} 音符），请点击播放试听最新版本`
              : `谱面已实时同步（${project.tracks.length} 轨 · ${noteCount} 音符）`
          );
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : '加载作品失败');
      } finally {
        setLoading(false);
      }
    },
    [projectId, showToast]
  );

  useEffect(() => {
    void loadProject(false);
  }, [loadProject]);

  // React to live SSE events for this project
  useEffect(() => {
    if (!lastSyncEvent || lastSyncEvent.projectId !== projectId) return;
    if (lastSyncEvent.type === 'project:deleted') {
      engineRef.current?.stop();
      onBack();
      return;
    }
    if (lastSyncEvent.type === 'project:updated' || lastSyncEvent.type === 'project:created') {
      void loadProject(true);
    }
  }, [lastSyncEvent, projectId, loadProject, onBack]);

  // 60fps smooth playhead sync while playing
  useEffect(() => {
    if (playbackStatus !== 'playing') {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    const tick = () => {
      if (engineRef.current) {
        setCurrentTimeSec(engineRef.current.getCurrentTimeSec());
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [playbackStatus]);

  // Playback handlers
  const handleTogglePlay = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (engine.getStatus() === 'playing') {
      engine.pause();
    } else {
      void engine.play();
    }
  }, []);

  const handleStop = useCallback(() => {
    engineRef.current?.stop();
  }, []);

  const handleSeek = useCallback((sec: number) => {
    engineRef.current?.seek(sec);
  }, []);

  const handleToggleLoop = useCallback(() => {
    setLoopEnabled((prev) => {
      const next = !prev;
      engineRef.current?.setLoop(next);
      return next;
    });
  }, []);

  const handleVolumeChange = useCallback((vol: number) => {
    setVolume(vol);
    engineRef.current?.setMasterVolume(vol);
  }, []);

  // Listening hotkeys (Space = play/pause, Escape = stop)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.code === 'Escape') {
        handleStop();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleTogglePlay, handleStop]);

  // Zoom controls
  const handleZoomIn = () => setPxPerBeat((p) => Math.min(96, Math.round(p * 1.3)));
  const handleZoomOut = () => setPxPerBeat((p) => Math.max(6, Math.round(p / 1.3)));
  const handleZoomFit = () => {
    if (!timeline) return;
    const fitPx = Math.max(6, Math.min(72, Math.floor((viewportWidth - 48) / Math.max(16, timeline.totalBeats))));
    setPxPerBeat(fitPx);
  };

  // Export handlers
  const handleExportMidi = () => {
    if (!score) return;
    try {
      const blob = exportScoreToMidiBlob(score);
      triggerDownload(blob, `${score.id}.mid`);
      showToast(`已导出 MIDI 文件：${score.id}.mid`);
    } catch (err) {
      showToast(`导出 MIDI 失败：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleExportWav = async () => {
    if (!score || exportingWavStage) return;
    try {
      const blob = await exportScoreToWav(score, (stage) => setExportingWavStage(stage));
      triggerDownload(blob, `${score.id}.wav`);
      showToast(`已导出 WAV 音频：${score.id}.wav`);
    } catch (err) {
      showToast(`导出 WAV 失败：${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setExportingWavStage(null);
    }
  };

  const currentBeat = timeline ? timeline.secToBeat(currentTimeSec) : 0;
  const barInfo = score
    ? beatToBarInfo(currentBeat, score.timing.timeSignature.numerator, score.timing.timeSignature.denominator)
    : { bar: 1, beatInBar: 1, beatsPerBar: 4 };
  const activeSection = timeline?.sectionAtBeat(currentBeat);
  const totalNotes = score ? score.tracks.reduce((sum, t) => sum + t.notes.length, 0) : 0;
  const hasNotes = totalNotes > 0;

  const bpmDisplay = timeline
    ? timeline.bpmRange[0] !== timeline.bpmRange[1]
      ? `${timeline.bpmRange[0]}–${timeline.bpmRange[1]} BPM`
      : `${Math.round(score?.timing.bpm ?? 120)} BPM`
    : '';

  const agentPromptHint = `请使用 band CLI 为项目 "${projectId}" 创作一首多乐器编曲并推送保存。`;

  const copyHint = () => {
    void navigator.clipboard?.writeText(agentPromptHint);
    setCopiedHint(true);
    window.setTimeout(() => setCopiedHint(false), 2000);
  };

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#0a0c11] text-zinc-400">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-indigo-400" />
        <span className="text-sm">正在加载作品谱面...</span>
      </div>
    );
  }

  if (error || !score || !timeline) {
    return (
      <div className="flex h-screen flex-col items-center justify-center bg-[#0a0c11] p-6 text-center">
        <p className="text-sm text-rose-300">{error || '未找到该作品'}</p>
        <button
          type="button"
          onClick={onBack}
          className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-xs text-zinc-200 hover:bg-white/10"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          返回作品库
        </button>
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#0a0c11] text-zinc-100">
      {/* Top Bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/8 bg-[#0e111a] px-5 py-3">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={() => {
              engineRef.current?.stop();
              onBack();
            }}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/4 text-zinc-300 transition hover:bg-white/10 hover:text-white"
            title="返回作品库"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-sm font-semibold text-zinc-100 sm:text-base">
                {score.meta.title}
              </h1>
              {score.meta.genre && (
                <span className="rounded-md border border-white/8 bg-white/5 px-2 py-0.5 text-[10px] font-medium text-zinc-300">
                  {score.meta.genre}
                </span>
              )}
              <span className="hidden rounded-md bg-white/4 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400 md:inline">
                {score.id}
              </span>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
              {score.meta.subtitle && <span className="truncate max-w-xs">{score.meta.subtitle}</span>}
              <span className="text-zinc-600">·</span>
              <span className="font-mono text-zinc-300">{bpmDisplay}</span>
              <span className="text-zinc-600">·</span>
              <span className="font-mono">
                {score.timing.timeSignature.numerator}/{score.timing.timeSignature.denominator}
              </span>
              <span className="text-zinc-600">·</span>
              <span>{score.timing.keySignature}</span>
              <span className="text-zinc-600">·</span>
              <span className="font-mono">
                {score.tracks.length} 乐器 / {totalNotes} 音符
              </span>
            </div>
          </div>
        </div>

        {/* Export Actions & Live Sync Status */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!hasNotes || Boolean(exportingWavStage)}
            onClick={() => void handleExportWav()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {exportingWavStage ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-300" />
                <span className="max-w-[140px] truncate">{exportingWavStage}</span>
              </>
            ) : (
              <>
                <FileAudio className="h-3.5 w-3.5 text-sky-400" />
                <span>导出 WAV</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={!hasNotes}
            onClick={handleExportMidi}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <FileMusic className="h-3.5 w-3.5 text-amber-400" />
            <span>导出 MIDI</span>
          </button>

          <SyncBadge status={syncStatus} />
        </div>
      </header>

      {/* Minimal Transport & Read-Only View Bar */}
      <TransportBar
        status={playbackStatus}
        currentTimeSec={currentTimeSec}
        totalSeconds={timeline.totalSeconds}
        currentBar={Math.min(timeline.totalBars, barInfo.bar)}
        totalBars={timeline.totalBars}
        currentSectionName={activeSection?.name}
        loopEnabled={loopEnabled}
        volume={volume}
        pxPerBeat={pxPerBeat}
        autoFollow={autoFollow}
        disabled={!hasNotes}
        onTogglePlay={handleTogglePlay}
        onStop={handleStop}
        onSeek={handleSeek}
        onToggleLoop={handleToggleLoop}
        onVolumeChange={handleVolumeChange}
        onZoomIn={handleZoomIn}
        onZoomOut={handleZoomOut}
        onZoomFit={handleZoomFit}
        onToggleAutoFollow={() => setAutoFollow((f) => !f)}
      />

      {/* Main Read-Only Multi-Track Score Area */}
      {score.tracks.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
          <div className="max-w-lg rounded-2xl border border-dashed border-white/12 bg-[#111520]/80 p-8">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-500/15 text-indigo-300">
              <Sparkles className="h-6 w-6" />
            </div>
            <h2 className="mt-4 text-base font-semibold text-zinc-100">等待 Agent 谱写乐曲</h2>
            <p className="mt-2 text-xs leading-relaxed text-zinc-400">
              当前项目尚未包含任何乐器轨道。本页面为只读审听视图，请在外部 Agent（如{' '}
              <span className="text-zinc-200">pi / codex / antigravity</span>
              ）中打开本仓库目录并下达作曲指令，生成结果将自动同步呈现在这里。
            </p>

            <div className="mt-5 rounded-xl border border-white/8 bg-[#0a0d14] p-3 text-left">
              <div className="flex items-center justify-between text-[11px] text-zinc-500">
                <span className="inline-flex items-center gap-1.5">
                  <Terminal className="h-3.5 w-3.5 text-indigo-400" />
                  示例 Agent 指令
                </span>
                <button
                  type="button"
                  onClick={copyHint}
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-indigo-300 transition hover:bg-white/6"
                >
                  {copiedHint ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  {copiedHint ? '已复制' : '复制'}
                </button>
              </div>
              <p className="mt-1.5 font-mono text-xs text-zinc-200">{agentPromptHint}</p>
            </div>

            <div className="mt-4 inline-flex items-center gap-1.5 font-mono text-[11px] text-zinc-500">
              <Download className="h-3 w-3" />
              <span>projects/{score.id}/score.json</span>
            </div>
          </div>
        </div>
      ) : (
        <ScoreViewer
          score={score}
          timeline={timeline}
          currentTimeSec={currentTimeSec}
          isPlaying={playbackStatus === 'playing'}
          pxPerBeat={pxPerBeat}
          autoFollow={autoFollow}
          onViewportWidthChange={setViewportWidth}
          onSeekSec={handleSeek}
        />
      )}

      {/* Live Sync / Export Toast */}
      {toast && (
        <div className="fixed right-5 bottom-5 z-50 flex items-center gap-2 rounded-xl border border-indigo-400/30 bg-[#151a2a]/95 px-4 py-2.5 text-xs font-medium text-indigo-100 shadow-2xl backdrop-blur">
          <span className="h-2 w-2 rounded-full bg-indigo-400" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
