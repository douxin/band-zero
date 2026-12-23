import { useCallback, useEffect, useRef, useState } from 'react';
import {
  type CreateProjectPayload,
  createProject,
  deleteProjectApi,
  duplicateProjectApi,
  fetchProjects,
  renameOrUpdateProject,
} from './api/client';
import { type ProjectSyncMessage, useProjectSync } from './hooks/useProjectSync';
import { ProjectDetailPage } from './pages/ProjectDetailPage';
import { ProjectsPage } from './pages/ProjectsPage';
import type { ProjectSummary } from './shared/schema';

function parseProjectIdFromPath(pathname: string): string | null {
  const match = /^\/projects\/([^/]+)\/?$/.exec(pathname);
  try { return match ? decodeURIComponent(match[1]) : null; } catch { return null; }
}

export function App() {
  const [activeProjectId, setActiveProjectId] = useState<string | null>(() =>
    parseProjectIdFromPath(window.location.pathname)
  );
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
    void refreshProjects(false);
  }, [refreshProjects]);

  // Browser back/forward navigation
  useEffect(() => {
    const onPopState = () => {
      setActiveProjectId(parseProjectIdFromPath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateToProject = useCallback((id: string | null) => {
    const nextPath = id ? `/projects/${encodeURIComponent(id)}` : '/';
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setActiveProjectId(id);
  }, []);

  // Live SSE synchronization from Agent CLI / filesystem changes
  const syncStatus = useProjectSync(
    useCallback(
      (event) => {
        if (event.type !== 'cover:updated' && event.projectId === activeProjectId) setLastSyncEvent(event);
        void refreshProjects(true);
      },
      [refreshProjects, activeProjectId]
    )
  );

  const wasOffline = useRef(false);
  useEffect(() => {
    if (syncStatus === 'disconnected') wasOffline.current = true;
    if (syncStatus === 'connected' && wasOffline.current) {
      wasOffline.current = false;
      void refreshProjects(true);
      if (activeProjectId) setLastSyncEvent({
        type: 'project:updated', projectId: activeProjectId, timestamp: new Date().toISOString(),
      });
    }
  }, [syncStatus, activeProjectId, refreshProjects]);

  const backToLibrary = useCallback(() => {
    navigateToProject(null);
    void refreshProjects(true);
  }, [navigateToProject, refreshProjects]);

  const handleCreateProject = async (payload: CreateProjectPayload) => {
    const { project } = await createProject(payload);
    await refreshProjects(true);
    navigateToProject(project.id);
  };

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
      onCreateProject={handleCreateProject}
      onRenameProject={handleRenameProject}
      onDuplicateProject={handleDuplicateProject}
      onDeleteProject={handleDeleteProject}
    />
  );
}
