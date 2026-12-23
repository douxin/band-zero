import { useEffect, useRef, useState } from 'react';
import { fetchProjectDetail } from '../api/client';
import { BandZeroAudioEngine, type PlaybackStatus } from '../audio/BandZeroAudioEngine';
import type { ProjectSummary } from '../shared/schema';

export function usePreview(projects: ProjectSummary[]) {
  const player = useRef<BandZeroAudioEngine | null>(null);
  const request = useRef(0);
  const [selected, select] = useState<ProjectSummary>();
  const [status, setStatus] = useState<PlaybackStatus>('stopped');
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => {
    const engine = new BandZeroAudioEngine({
      onStatusChange: setStatus,
      onTimeUpdate: setSeconds,
      onEnded: () => select(undefined),
      onError: err => { select(undefined); setError(err.message); },
    });
    player.current = engine;
    return () => {
      request.current++;
      engine.setCallbacks({});
      engine.dispose();
      player.current = null;
    };
  }, []);

  useEffect(() => {
    if (selected && !projects.some(p => p.id === selected.id && p.updatedAt === selected.updatedAt)) {
      request.current++;
      player.current?.stop();
      select(undefined);
    }
  }, [projects, selected]);

  useEffect(() => {
    if (status !== 'playing') return;
    const timer = window.setInterval(() => setSeconds(player.current?.getCurrentTimeSec() ?? 0), 100);
    return () => window.clearInterval(timer);
  }, [status]);

  async function toggle(project: ProjectSummary, position?: number) {
    const engine = player.current;
    if (!engine) return;
    setError('');
    if (selected?.id === project.id) {
      if (status === 'loading') {
        if (position !== undefined) return;
        request.current++;
        engine.stop();
        setStatus('stopped');
        select(undefined);
      } else if (position !== undefined) engine.seek(position);
      else if (status === 'playing') engine.pause();
      else await engine.play();
      return;
    }
    const token = ++request.current;
    engine.stop();
    select(project);
    setStatus('loading');
    try {
      const [{ project: score }] = await Promise.all([fetchProjectDetail(project.id), engine.prepare()]);
      if (token !== request.current) return;
      engine.loadScore(score);
      if (position !== undefined) engine.seek(position);
      await engine.play();
    } catch (err) {
      if (token !== request.current) return;
      select(undefined);
      setStatus('stopped');
      setError(err instanceof Error ? err.message : '无法试听作品');
    }
  }

  return { id: selected?.id, status, seconds, toggle, error, clearError: () => setError('') };
}
