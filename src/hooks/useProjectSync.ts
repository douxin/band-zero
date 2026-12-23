import { useEffect, useRef, useState } from 'react';

export interface ProjectSyncMessage {
  type: 'project:created' | 'project:updated' | 'project:deleted' | 'cover:updated';
  projectId: string;
  timestamp: string;
}

export type SyncConnectionState = 'connecting' | 'connected' | 'disconnected';

export function useProjectSync(onEvent: (event: ProjectSyncMessage) => void): SyncConnectionState {
  const [status, setStatus] = useState<SyncConnectionState>('connecting');
  const callbackRef = useRef(onEvent);
  callbackRef.current = onEvent;

  useEffect(() => {
    let closed = false;
    let source: EventSource | null = null;
    let retryTimer: number | null = null;

    const connect = () => {
      if (closed) return;
      setStatus('connecting');
      source = new EventSource('/api/events');

      source.addEventListener('connected', () => {
        if (!closed) setStatus('connected');
      });

      source.onopen = () => {
        if (!closed) setStatus('connected');
      };

      source.addEventListener('project', (ev: MessageEvent) => {
        try {
          const parsed = JSON.parse(ev.data) as ProjectSyncMessage;
          callbackRef.current(parsed);
        } catch {
          // ignore malformed SSE payload
        }
      });

      source.onerror = () => {
        if (closed) return;
        setStatus('disconnected');
        source?.close();
        source = null;
        retryTimer = window.setTimeout(connect, 2200);
      };
    };

    connect();

    return () => {
      closed = true;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      source?.close();
    };
  }, []);

  return status;
}
