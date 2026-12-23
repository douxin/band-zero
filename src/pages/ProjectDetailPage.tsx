import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Download,
  Loader2,
  Sparkles,
  Terminal,
} from 'lucide-react';
import { Cover } from '../components/projects/Cover';
import { fetchProjectDetail } from '../api/client';
import { BandZeroAudioEngine, type PlaybackStatus } from '../audio/BandZeroAudioEngine';
import { silentTracks, type Monitor, type MonitorMode } from '../audio/monitor';
import { exportScoreToMidiBlob, midiPortCount } from '../audio/export/midiExporter';
import { exportScoreToWav } from '../audio/export/wavExporter';
import type { ProjectSyncMessage, SyncConnectionState } from '../hooks/useProjectSync';
import { beatToBarInfo } from '../shared/musicTheory';
import type { Score } from '../shared/schema';
import { compileTimeline } from '../shared/timeline';
import { ScoreViewer } from '../components/score/ScoreViewer';
import { TransportBar } from '../components/score/TransportBar';
import { SyncBadge } from '../components/projects/LibraryHeader';

interface ProjectDetailPageProps {
  projectId: string;
  coverVersion?: string;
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
  coverVersion,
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
  const [monitor, setMonitor] = useState<Monitor>(() => new Map());
  const silent = useMemo(() => silentTracks(score?.tracks ?? [], monitor), [score, monitor]);
  const levelRef = useRef<HTMLMeterElement>(null);
  const [volume, setVolume] = useState(0.88);
  const [zoom, setZoom] = useState<number | null>(null);
  const [autoFollow, setAutoFollow] = useState(true);
  const [viewportWidth, setViewportWidth] = useState(960);

  const [exportingWavStage, setExportingWavStage] = useState<string | null>(null);
  const [copiedHint, setCopiedHint] = useState(false);

  const lastSeen = useRef(lastSyncEvent);
  const request = useRef(0);
  const loaded = useRef<Score | null>(null);
  const engineRef = useRef<BandZeroAudioEngine | null>(null);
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
    const engine = new BandZeroAudioEngine({
      onStatusChange: (status) => setPlaybackStatus(status),
      onTimeUpdate: (t) => setCurrentTimeSec(t),
      onEnded: () => setCurrentTimeSec(0),
      onError: (err) => showToast(`音频播放错误：${err.message}`),
    });
    engineRef.current = engine;

    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      request.current++;
      engine.setCallbacks({});
      engine.dispose();
      engineRef.current = null;
    };
  }, [showToast]);

  // Load initial score
  const loadProject = useCallback(
    async (isLiveUpdate = false) => {
      const token = ++request.current;
      try {
        if (!isLiveUpdate) setLoading(true);
        setError(null);
        const { project } = await fetchProjectDetail(projectId);
        if (token !== request.current) return;
        if (isLiveUpdate && JSON.stringify(project) === JSON.stringify(loaded.current)) return;
        loaded.current = project;
        const wasPlaying = engineRef.current?.getStatus() === 'playing';
        setScore(project);
        setMonitor(new Map());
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
        if (token !== request.current) return;
        const msg = err instanceof Error ? err.message : '加载作品失败';
        if (isLiveUpdate && loaded.current) showToast('同步失败，保留上次的谱面。' + msg);
        else setError(msg);
      } finally {
        if (token === request.current) setLoading(false);
      }
    },
    [projectId, showToast]
  );

  useEffect(() => {
    void loadProject(false);
  }, [loadProject]);

  // React to live SSE events for this project
  useEffect(() => {
    if (lastSeen.current === lastSyncEvent) return;
    lastSeen.current = lastSyncEvent;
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

  useEffect(() => {
    engineRef.current?.setSilentTracks(silent);
  }, [silent]);

  const toggleMonitor = useCallback((id: string, mode: MonitorMode) => {
    setMonitor(prev => {
      const next = new Map(prev);
      if (next.get(id) === mode) next.delete(id);
      else next.set(id, mode);
      return next;
    });
  }, []);

  // 60fps smooth playhead sync while playing
  useEffect(() => {
    if (playbackStatus !== 'playing') {
      if (levelRef.current) levelRef.current.value = 0;
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    const tick = () => {
      if (engineRef.current) {
        setCurrentTimeSec(engineRef.current.getCurrentTimeSec());
        const meter = levelRef.current;
        if (meter) {
          const db = 20 * Math.log10(engineRef.current.readPeak());
          meter.value = Math.max(meter.value - .035, 1 + db / 60, 0);
        }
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
    if (!engine || !engine.getTimeline()?.tracks.some(t => t.notes.length)) return;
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
      if (target && (target.matches('input, textarea') || target.isContentEditable ||
        (e.code === 'Space' && target.matches('summary, button:focus-visible')))) {
        return;
      }
      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.code === 'Escape' && !e.defaultPrevented) {
        handleStop();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleTogglePlay, handleStop]);

  // Zoom controls
  const fit = Math.min(96, Math.max(1, viewportWidth - 12) / (timeline?.totalBeats || 16));
  const pxPerBeat = zoom ?? fit;
  const handleZoomIn = () => setZoom(Math.min(96, pxPerBeat * 1.5));
  const handleZoomOut = () => setZoom(Math.max(fit, pxPerBeat / 1.5));
  const handleZoomFit = () => setZoom(null);

  // Export handlers
  const handleExportMidi = () => {
    if (!score) return;
    try {
      const blob = exportScoreToMidiBlob(score);
      triggerDownload(blob, `${score.id}.mid`);
      const ports = midiPortCount(score);
      showToast(ports > 1
        ? `已导出 ${ports} 端口 MIDI。播放器若忽略端口，音色可能冲突，建议使用 WAV 试听。`
        : `已导出 MIDI 文件：${score.id}.mid`);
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

  const agentPromptHint = `请阅读 .agents/skills/band-zero/SKILL.md，使用 band-zero CLI 为项目 "${projectId}" 创作并保存一首多乐器作品。完成后执行 npm run band-zero -- score validate ${projectId} --json 校验乐谱。`;

  const copyHint = async () => {
    try {
      await navigator.clipboard.writeText(agentPromptHint);
      setCopiedHint(true);
      window.setTimeout(() => setCopiedHint(false), 2000);
    } catch {
      showToast('无法访问剪贴板，请选中指令后手动复制。');
    }
  };

  if (loading) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#101114] text-zinc-400">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-[#54efb0]" />
        <span className="text-sm">正在加载作品谱面...</span>
      </div>
    );
  }

  if (error || !score || !timeline) {
    return (
      <div className="flex h-screen flex-col items-center justify-center bg-[#101114] p-6 text-center">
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
    <div className="studio">
      <header className="studio-head">
        <button className="icon-btn" onClick={onBack} title="返回作品库"><ArrowLeft size={19} /></button>
        <div className="thumbnail"><Cover id={score.id} version={coverVersion} /></div>
        <div className="identity">
          <h1 title={score.meta.subtitle}>{score.meta.title}</h1>
          <p>{bpmDisplay}　·　{score.timing.keySignature}　·　{timeline.totalBars} 小节</p>
        </div>
        <SyncBadge status={syncStatus} />
      </header>
      {exportingWavStage && <div className="notification" role="status">{exportingWavStage}</div>}
      <TransportBar
        bpm={Math.round(timeline.bpmAtBeat(currentBeat))}
        meter={score.timing.timeSignature.numerator + '/' + score.timing.timeSignature.denominator}
        levelRef={levelRef}
        onExportWav={handleExportWav}
        onExportMidi={handleExportMidi}
        exporting={!!exportingWavStage}
        count={score.tracks.length}
        projectId={score.id}
        fit={fit}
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
      {!hasNotes ? (
        <div className="flex flex-1 flex-col items-center justify-center p-8 text-center">
          <div className="max-w-lg rounded-2xl border border-dashed border-white/12 bg-[#1c1e23] p-8">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/10 text-[#54efb0]">
              <Sparkles className="h-6 w-6" />
            </div>
            <h2 className="mt-4 text-base font-semibold text-zinc-100">等待 Agent 谱写乐曲</h2>
            <p className="mt-2 text-xs leading-relaxed text-zinc-400">
              当前项目尚未包含音符。本页面为只读审听视图，请在外部 Agent（如{' '}
              <span className="text-zinc-200">pi / codex / antigravity</span>
              ）中打开本仓库目录并下达作曲指令，生成结果将自动同步呈现在这里。
            </p>

            <div className="mt-5 rounded-xl border border-white/8 bg-[#101114] p-3 text-left">
              <div className="flex items-center justify-between text-[11px] text-zinc-500">
                <span className="inline-flex items-center gap-1.5">
                  <Terminal className="h-3.5 w-3.5 text-[#54efb0]" />
                  示例 Agent 指令
                </span>
                <button
                  type="button"
                  onClick={copyHint}
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-[#54efb0] transition hover:bg-white/6"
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
          monitor={monitor}
          silent={silent}
          onMonitor={toggleMonitor}
          onResetMonitor={() => setMonitor(new Map())}
          score={score}
          timeline={timeline}
          currentTimeSec={currentTimeSec}
          isPlaying={playbackStatus === 'playing'}
          pxPerBeat={pxPerBeat}
          autoFollow={autoFollow}
          onManualScroll={() => setAutoFollow(false)}
          onViewportWidthChange={setViewportWidth}
          onSeekSec={handleSeek}
        />
      )}

      {/* Live Sync / Export Toast */}
      {toast && <div role="status" className="notification">{toast}</div>}
    </div>
  );
}
