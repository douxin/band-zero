import { useCallback, useEffect, useState } from 'react';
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
  return match ? decodeURIComponent(match[1]) : null;
}

export function App() {
  const [activeProjectId, setActiveProjectId] = useState<string | null>(() =>
    parseProjectIdFromPath(window.location.pathname)
  );
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [lastSyncEvent, setLastSyncEvent] = useState<ProjectSyncMessage | null>(null);

  const refreshProjects = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoadingProjects(true);
      const list = await fetchProjects();
      setProjects(list);
    } finally {
      setLoadingProjects(false);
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
        setLastSyncEvent(event);
        void refreshProjects(true);
      },
      [refreshProjects]
    )
  );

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
        projectId={activeProjectId}
        syncStatus={syncStatus}
        lastSyncEvent={lastSyncEvent}
        onBack={() => {
          navigateToProject(null);
          void refreshProjects(true);
        }}
      />
    );
  }

  return (
    <ProjectsPage
      projects={projects}
      loading={loadingProjects}
      syncStatus={syncStatus}
      onOpenProject={(id) => navigateToProject(id)}
      onCreateProject={handleCreateProject}
      onRenameProject={handleRenameProject}
      onDuplicateProject={handleDuplicateProject}
      onDeleteProject={handleDeleteProject}
    />
  );
}
