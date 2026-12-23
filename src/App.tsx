import { useCallback, useEffect, useRef, useState } from 'react';
import {
  deleteProjectApi,
  duplicateProjectApi,
  fetchProjects,
  renameOrUpdateProject,
} from './api/client';
import { type ProjectSyncMessage, useProjectSync } from './hooks/useProjectSync';
import { ProjectDetailPage } from './pages/ProjectDetailPage';
import { InstrumentCatalog } from './components/projects/InstrumentCatalog';
import { ProjectsPage } from './pages/ProjectsPage';
import type { ProjectSummary } from './shared/schema';

function parseProjectIdFromPath(pathname: string): string | null {
  const match = /^\/projects\/([^/]+)\/?$/.exec(pathname);
  try { return match ? decodeURIComponent(match[1]) : null; } catch { return null; }
}

export function App() {
  const [path, setPath] = useState(() => window.location.pathname);
  const activeProjectId = parseProjectIdFromPath(path);
  const catalog = /^\/instruments\/?$/.test(path);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [loadError, setLoadError] = useState('');
  const latestList = useRef(0);
  const [lastSyncEvent, setLastSyncEvent] = useState<ProjectSyncMessage | null>(null);

  const refreshProjects = useCallback(async (silent = false) => {
    const token = ++latestList.current;
    try {
      if (!silent) setLoadingProjects(true);
      const list = await fetchProjects();
      if (token !== latestList.current) return;
      setLoadError('');
      setProjects(list);
    } catch {
      if (token === latestList.current) setLoadError('无法加载作品库，请检查本地服务。');
    } finally {
      if (token === latestList.current) setLoadingProjects(false);
    }
  }, []);

  useEffect(() => {
    if (!catalog) void refreshProjects(false);
  }, [refreshProjects, catalog]);

  // Browser back/forward navigation
  useEffect(() => {
    const onPopState = () => {
      setPath(window.location.pathname);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateToProject = useCallback((id: string | null) => {
    const nextPath = id ? `/projects/${encodeURIComponent(id)}` : '/';
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setPath(nextPath);
  }, []);

  // Live SSE synchronization from Agent CLI / filesystem changes
  const syncStatus = useProjectSync(
    useCallback(
      (event) => {
        if (catalog) return;
        if (event.type !== 'cover:updated' && event.projectId === activeProjectId) setLastSyncEvent(event);
        void refreshProjects(true);
      },
      [refreshProjects, activeProjectId, catalog]
    )
  );

  const wasOffline = useRef(false);
  useEffect(() => {
    if (syncStatus === 'disconnected') wasOffline.current = true;
    if (syncStatus === 'connected' && wasOffline.current) {
      wasOffline.current = false;
      if (!catalog) void refreshProjects(true);
      if (activeProjectId) setLastSyncEvent({
        type: 'project:updated', projectId: activeProjectId, timestamp: new Date().toISOString(),
      });
    }
  }, [syncStatus, activeProjectId, refreshProjects, catalog]);

  const backToLibrary = useCallback(() => {
    navigateToProject(null);
    void refreshProjects(true);
  }, [navigateToProject, refreshProjects]);

  const handleRenameProject = async (
    id: string,
    patch: { title: string; subtitle?: string; genre?: string }
  ) => {
    await renameOrUpdateProject(id, patch);
    await refreshProjects(true);
  };

  const handleDuplicateProject = async (id: string) => {
    await duplicateProjectApi(id);
    await refreshProjects(true);
  };

  const handleDeleteProject = async (id: string) => {
    await deleteProjectApi(id);
    await refreshProjects(true);
    if (activeProjectId === id) {
      navigateToProject(null);
    }
  };

  if (catalog) return <InstrumentCatalog syncStatus={syncStatus} />;

  if (activeProjectId) {
    return (
      <ProjectDetailPage
        key={activeProjectId}
        projectId={activeProjectId}
        coverVersion={projects.find(p => p.id === activeProjectId)?.coverVersion}
        syncStatus={syncStatus}
        lastSyncEvent={lastSyncEvent}
        onBack={backToLibrary}
      />
    );
  }

  return (
    <ProjectsPage
      projects={projects}
      loading={loadingProjects}
      loadError={loadError}
      onRetry={() => void refreshProjects()}
      syncStatus={syncStatus}
      onOpenProject={(id) => navigateToProject(id)}
      onRenameProject={handleRenameProject}
      onDuplicateProject={handleDuplicateProject}
      onDeleteProject={handleDeleteProject}
    />
  );
}
