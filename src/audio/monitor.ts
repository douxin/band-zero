import type { Track } from '../shared/schema';

export type MonitorMode = 'mute' | 'solo';
export type Monitor = ReadonlyMap<string, MonitorMode>;

export function silentTracks(tracks: Track[], monitor: Monitor) {
  const hasSolo = tracks.some(t => monitor.get(t.id) === 'solo');
  const silent = new Set<string>();
  for (const { id } of tracks) {
    const mode = monitor.get(id);
    if (mode === 'mute' || (hasSolo && mode !== 'solo')) silent.add(id);
  }
  return silent;
}
