import { useMemo, useState } from 'react';
import {
  Clock,
  Copy,
  Disc3,
  FolderPlus,
  MoreVertical,
  Music2,
  Pencil,
  Radio,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { CreateProjectPayload } from '../api/client';
import type { SyncConnectionState } from '../hooks/useProjectSync';
import { INSTRUMENT_BY_ID } from '../shared/instruments';
import { formatClock } from '../shared/musicTheory';
import type { ProjectSummary } from '../shared/schema';
import { InstrumentIcon } from '../components/icons/InstrumentIcon';
import {
  CreateProjectModal,
  DeleteProjectModal,
  RenameProjectModal,
} from '../components/projects/ProjectModals';

interface ProjectsPageProps {
  projects: ProjectSummary[];
  loading: boolean;
  syncStatus: SyncConnectionState;
  onOpenProject: (id: string) => void;
  onCreateProject: (payload: CreateProjectPayload) => Promise<void>;
  onRenameProject: (id: string, patch: { title: string; subtitle?: string; genre?: string }) => Promise<void>;
  onDuplicateProject: (id: string) => Promise<void>;
  onDeleteProject: (id: string) => Promise<void>;
}

type SortKey = 'updatedAt' | 'title' | 'duration';

function formatRelativeDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('zh-CN', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function ProjectsPage({
  projects,
  loading,
  syncStatus,
  onOpenProject,
  onCreateProject,
  onRenameProject,
  onDuplicateProject,
  onDeleteProject,
}: ProjectsPageProps) {
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('updatedAt');
  const [createOpen, setCreateOpen] = useState(false);
  const [renaming, setRenaming] = useState<ProjectSummary | null>(null);
  const [deleting, setDeleting] = useState<ProjectSummary | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = projects.filter((p) => {
      if (!q) return true;
      const instNames = p.instruments
        .map((id) => {
          const s = INSTRUMENT_BY_ID.get(id);
          return s ? `${s.id} ${s.name} ${s.zhName}` : id;
        })
        .join(' ');
      const haystack = `${p.id} ${p.title} ${p.subtitle ?? ''} ${p.genre ?? ''} ${p.keySignature} ${instNames}`.toLowerCase();
      return haystack.includes(q);
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'title') return a.title.localeCompare(b.title, 'zh-CN');
      if (sortBy === 'duration') return b.durationSec - a.durationSec;
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
  }, [projects, query, sortBy]);

  return (
    <div
      onClick={() => openMenuId && setOpenMenuId(null)}
      className="min-h-screen bg-[#0a0c11] text-zinc-100"
    >
      {/* Top Studio Header */}
      <header className="sticky top-0 z-30 border-b border-white/8 bg-[#0d1018]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-indigo-400/25 bg-gradient-to-br from-indigo-500/25 to-sky-500/15 text-indigo-300 shadow-inner">
              <Disc3 className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-semibold tracking-tight text-zinc-100">Agent Band</h1>
                <span className="rounded-full border border-indigo-400/25 bg-indigo-500/12 px-2 py-0.5 font-mono text-[10px] font-medium text-indigo-300">
                  v2.0
                </span>
              </div>
              <p className="text-xs text-zinc-400">
                数字乐队作品库 · Agent 作曲与多轨谱面试听工作台
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <SyncBadge status={syncStatus} />
            <button
              type="button"
              onClick={() => setCreateOpen(true)}
              className="flex items-center gap-1.5 rounded-xl bg-indigo-500 px-4 py-2 text-xs font-medium text-white shadow-md shadow-indigo-500/20 transition hover:bg-indigo-400 active:scale-[0.98]"
            >
              <FolderPlus className="h-4 w-4" />
              <span>新建项目</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-6 py-7">
        {/* Search & Filter Toolbar */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div className="relative min-w-[260px] flex-1 max-w-md">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-zinc-500" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索作品标题、曲风、调性或乐器..."
              className="w-full rounded-xl border border-white/10 bg-[#121620] py-2 pr-3.5 pl-10 text-xs text-zinc-100 placeholder-zinc-500 outline-none transition focus:border-indigo-500/50 focus:ring-2 focus:ring-indigo-500/15"
            />
          </div>

          <div className="flex items-center gap-3">
            <span className="font-mono text-xs text-zinc-500">
              共 <span className="text-zinc-300">{filtered.length}</span> 部作品
            </span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortKey)}
              className="rounded-xl border border-white/10 bg-[#121620] px-3 py-2 text-xs text-zinc-300 outline-none focus:border-indigo-500/50"
            >
              <option value="updatedAt">按最近更新</option>
              <option value="title">按作品名称</option>
              <option value="duration">按曲目时长</option>
            </select>
          </div>
        </div>

        {/* Projects Grid */}
        {loading ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <div
                key={n}
                className="h-52 animate-pulse rounded-2xl border border-white/6 bg-[#121620]/70"
              />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-[#11141e]/60 px-6 py-20 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-500/12 text-indigo-300">
              <Music2 className="h-6 w-6" />
            </div>
            <h2 className="mt-4 text-sm font-semibold text-zinc-200">
              {query ? '没有找到匹配的作品' : '还没有音乐作品项目'}
            </h2>
            <p className="mt-1.5 max-w-md text-xs leading-relaxed text-zinc-400">
              {query
                ? '尝试更换关键词，或清空搜索框查看全部项目。'
                : '点击右上角“新建项目”，或直接在本仓库目录下通过 Agent（pi / codex / antigravity）运行 band CLI 生成全新多乐器乐曲。'}
            </p>
            {!query && (
              <button
                type="button"
                onClick={() => setCreateOpen(true)}
                className="mt-5 flex items-center gap-1.5 rounded-xl bg-indigo-500 px-4 py-2 text-xs font-medium text-white transition hover:bg-indigo-400"
              >
                <FolderPlus className="h-3.5 w-3.5" />
                创建第一个项目
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filtered.map((project) => {
              const bpmLabel = project.bpmRange
                ? `${project.bpmRange[0]}–${project.bpmRange[1]} BPM`
                : `${Math.round(project.bpm)} BPM`;
              const meterLabel = `${project.timeSignature.numerator}/${project.timeSignature.denominator}`;
              const menuOpen = openMenuId === project.id;

              return (
                <div
                  key={project.id}
                  onClick={() => onOpenProject(project.id)}
                  className="group relative flex cursor-pointer flex-col justify-between rounded-2xl border border-white/8 bg-[#121621] p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-indigo-400/35 hover:bg-[#151a27] hover:shadow-xl hover:shadow-black/30"
                >
                  <div>
                    {/* Top Meta Row */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {project.genre && (
                            <span className="rounded-md border border-white/8 bg-white/5 px-2 py-0.5 text-[10px] font-medium text-zinc-300">
                              {project.genre}
                            </span>
                          )}
                          <span className="font-mono text-[10px] text-zinc-500">{project.id}</span>
                        </div>
                        <h3 className="mt-2 truncate text-base font-semibold text-zinc-100 transition group-hover:text-white">
                          {project.title}
                        </h3>
                        {project.subtitle && (
                          <p className="mt-0.5 line-clamp-1 text-xs text-zinc-400">
                            {project.subtitle}
                          </p>
                        )}
                      </div>

                      {/* Card Action Menu */}
                      <div
                        className="relative"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => setOpenMenuId(menuOpen ? null : project.id)}
                          aria-label="项目操作"
                          className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/8 hover:text-zinc-100"
                        >
                          <MoreVertical className="h-4 w-4" />
                        </button>

                        {menuOpen && (
                          <div className="absolute right-0 z-30 mt-1 w-36 overflow-hidden rounded-xl border border-white/12 bg-[#171c2b] py-1 shadow-2xl">
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null);
                                setRenaming(project);
                              }}
                              className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-zinc-200 transition hover:bg-white/8"
                            >
                              <Pencil className="h-3.5 w-3.5 text-zinc-400" />
                              重命名 / 信息
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null);
                                void onDuplicateProject(project.id);
                              }}
                              className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-zinc-200 transition hover:bg-white/8"
                            >
                              <Copy className="h-3.5 w-3.5 text-zinc-400" />
                              复制项目
                            </button>
                            <div className="my-1 h-px bg-white/8" />
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null);
                                setDeleting(project);
                              }}
                              className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs text-rose-400 transition hover:bg-rose-500/12"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                              删除项目
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Musical Stats Badges */}
                    <div className="mt-4 flex flex-wrap items-center gap-2 font-mono text-[11px] text-zinc-400">
                      <span className="inline-flex items-center gap-1 rounded-md bg-[#0b0e15] px-2 py-1 text-zinc-300">
                        <Clock className="h-3 w-3 text-indigo-400" />
                        {formatClock(project.durationSec)}
                      </span>
                      <span className="rounded-md bg-[#0b0e15] px-2 py-1">{bpmLabel}</span>
                      <span className="rounded-md bg-[#0b0e15] px-2 py-1">{meterLabel}</span>
                      <span className="rounded-md bg-[#0b0e15] px-2 py-1">{project.keySignature}</span>
                    </div>
                  </div>

                  {/* Instrument Lineup & Footer */}
                  <div className="mt-5 border-t border-white/6 pt-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {project.instruments.length === 0 ? (
                          <span className="inline-flex items-center gap-1 text-[11px] text-zinc-500">
                            <Sparkles className="h-3 w-3" />
                            等待 Agent 编配乐器
                          </span>
                        ) : (
                          project.instruments.map((instId) => {
                            const spec = INSTRUMENT_BY_ID.get(instId);
                            return (
                              <span
                                key={instId}
                                title={spec ? `${spec.zhName} (${spec.name})` : instId}
                                style={{
                                  backgroundColor: spec?.accentBg ?? 'rgba(255,255,255,0.06)',
                                  borderColor: spec ? `${spec.color}38` : 'rgba(255,255,255,0.1)',
                                }}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border"
                              >
                                <InstrumentIcon instrument={instId} size={15} />
                              </span>
                            );
                          })
                        )}
                      </div>

                      <div className="shrink-0 text-right font-mono text-[10px] text-zinc-500">
                        <div>
                          {project.trackCount} 轨 · {project.noteCount} 音符
                        </div>
                        <div className="mt-0.5">{formatRelativeDate(project.updatedAt)}</div>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Modals */}
      <CreateProjectModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreate={onCreateProject}
      />
      <RenameProjectModal
        project={renaming}
        onClose={() => setRenaming(null)}
        onSave={onRenameProject}
      />
      <DeleteProjectModal
        project={deleting}
        onClose={() => setDeleting(null)}
        onConfirm={onDeleteProject}
      />
    </div>
  );
}

export function SyncBadge({ status }: { status: SyncConnectionState }) {
  const config =
    status === 'connected'
      ? { dot: 'bg-emerald-400', text: '实时同步已连接', cls: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-300' }
      : status === 'connecting'
        ? { dot: 'bg-amber-400 animate-pulse', text: '同步连接中', cls: 'border-amber-500/25 bg-amber-500/10 text-amber-300' }
        : { dot: 'bg-rose-400', text: '同步重连中', cls: 'border-rose-500/25 bg-rose-500/10 text-rose-300' };

  return (
    <div className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium ${config.cls}`}>
      <Radio className="h-3 w-3 opacity-80" />
      <span className={`h-1.5 w-1.5 rounded-full ${config.dot}`} />
      <span className="hidden sm:inline">{config.text}</span>
    </div>
  );
}
