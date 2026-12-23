import type { ProjectSummary, Score, TimeSignature } from '../shared/schema';

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export async function fetchProjects(): Promise<ProjectSummary[]> {
  const data = await requestJson<{ projects: ProjectSummary[] }>('/api/projects');
  return data.projects;
}

export async function fetchProjectDetail(id: string): Promise<{ project: Score; summary: ProjectSummary }> {
  return requestJson<{ project: Score; summary: ProjectSummary }>(
    `/api/projects/${encodeURIComponent(id)}`
  );
}

export interface CreateProjectPayload {
  id?: string;
  title: string;
  subtitle?: string;
  genre?: string;
  description?: string;
  bpm?: number;
  timeSignature?: TimeSignature;
  keySignature?: string;
}

export async function createProject(
  payload: CreateProjectPayload
): Promise<{ project: Score; summary: ProjectSummary }> {
  return requestJson<{ project: Score; summary: ProjectSummary }>('/api/projects', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function renameOrUpdateProject(
  id: string,
  patch: { title?: string; subtitle?: string; genre?: string; description?: string }
): Promise<{ project: Score; summary: ProjectSummary }> {
  return requestJson<{ project: Score; summary: ProjectSummary }>(
    `/api/projects/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }
  );
}

export async function duplicateProjectApi(
  id: string,
  options?: { id?: string; title?: string }
): Promise<{ project: Score; summary: ProjectSummary }> {
  return requestJson<{ project: Score; summary: ProjectSummary }>(
    `/api/projects/${encodeURIComponent(id)}/duplicate`,
    {
      method: 'POST',
      body: JSON.stringify(options ?? {}),
    }
  );
}

export async function deleteProjectApi(id: string): Promise<void> {
  await requestJson<{ deleted: boolean }>(`/api/projects/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}
