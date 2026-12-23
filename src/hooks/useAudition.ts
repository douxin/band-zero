import { useEffect, useRef, useState } from 'react';
import { auditionScore } from '../audio/audition';
import { BandZeroAudioEngine } from '../audio/BandZeroAudioEngine';
import type { InstrumentSpec } from '../shared/instruments';

export function useAudition() {
  const engine = useRef<BandZeroAudioEngine | null>(null);
  const [id, setId] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const player = new BandZeroAudioEngine({
      onStatusChange: state => setLoading(state === 'loading'),
      onEnded: () => setId(undefined),
      onError: err => { setId(undefined); setError('试听失败 · ' + err.message); },
    });
    engine.current = player;
    return () => {
      player.setCallbacks({});
      player.dispose();
      engine.current = null;
    };
  }, []);

  function stop() {
    engine.current?.stop();
    setId(undefined);
    setError('');
  }

  function toggle(spec: InstrumentSpec) {
    if (id === spec.id) return stop();
    setError('');
    setId(spec.id);
    engine.current?.loadScore(auditionScore(spec));
    void engine.current?.play();
  }

  return { id, loading, error, toggle, stop };
}
