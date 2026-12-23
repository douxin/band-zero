import { memo, useEffect, useMemo, useState } from 'react';
import {
  ArrowUpDown, BookOpen, ChevronDown, Copy, Ellipsis, LayoutGrid, List, Loader2, Music2,
  Pause, Pencil, Piano, Play, Search, Trash2, X,
} from 'lucide-react';
import { Cover } from '../components/projects/Cover';
import { usePreview } from '../hooks/usePreview';
import { AgentGuide } from '../components/projects/AgentGuide';
import { InstrumentCatalog } from '../components/projects/InstrumentCatalog';
import type { SyncConnectionState } from '../hooks/useProjectSync';
import { INSTRUMENT_BY_ID } from '../shared/instruments';
import { formatClock } from '../shared/musicTheory';
import type { ProjectSummary } from '../shared/schema';
import { InstrumentIcon } from '../components/icons/InstrumentIcon';
import {
  DeleteProjectModal,
  RenameProjectModal,
} from '../components/projects/ProjectModals';

interface ProjectsPageProps {
  projects: ProjectSummary[];
  loading: boolean;
  syncStatus: SyncConnectionState;
  onOpenProject: (id: string) => void;
  onRenameProject: (id: string, patch: { title: string; subtitle?: string; genre?: string }) => Promise<void>;
  onDuplicateProject: (id: string) => Promise<void>;
  onDeleteProject: (id: string) => Promise<void>;
}

type SortKey = 'updatedAt' | 'title' | 'duration';

function formatRelativeDate(iso: string): string {
  const date = new Date(iso);
  const minutes = Math.floor((Date.now() - date.getTime()) / 60000);
  if (minutes < 1) return '刚刚';
  if (minutes < 60) return minutes + ' 分钟前';
  if (minutes < 1440) return Math.floor(minutes / 60) + ' 小时前';
  return date.toLocaleDateString('zh-CN', { month: 'short', day: 'numeric' });
}

const Dynamics = memo(function Dynamics({ values }: { values: number[] }) {
  return <svg viewBox="0 0 288 32" preserveAspectRatio="none" aria-hidden="true">
    {values.map((v, i) => {
      const height = 2 + v * 0.3;
      return <rect key={i} x={i * 3} y={16 - height / 2} width="1.75" rx=".87" height={height} />;
    })}
  </svg>;
});

export function ProjectsPage({
  projects, loading, syncStatus, onOpenProject, onRenameProject,
  onDuplicateProject, onDeleteProject, loadError, onRetry,
}: ProjectsPageProps & { loadError: string; onRetry: () => void }) {
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('updatedAt');
  const [list, setList] = useState(
    () => typeof window !== 'undefined' && window.localStorage.getItem('band-zero.view') === 'list'
  );
  const [guideOpen, setGuideOpen] = useState(false);
  const [catalogOpen, setCatalogOpen] = useState(false);
  const hasProjects = projects.length > 0;
  useEffect(() => {
    if (!hasProjects) {
      setQuery('');
      setGuideOpen(false);
    }
  }, [hasProjects]);
  const [renaming, setRenaming] = useState<ProjectSummary | null>(null);
  const [deleting, setDeleting] = useState<ProjectSummary | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [message, setMessage] = useState('');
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
  const preview = usePreview(filtered);
  useEffect(() => {
    if (!message) return;
    const id = window.setTimeout(() => setMessage(''), 4000);
    return () => window.clearTimeout(id);
  }, [message]);

  useEffect(() => {
    const dismiss = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenuId(null);
    };
    const outside = (e: PointerEvent) => {
      if (!(e.target as Element).closest('.project-actions')) setOpenMenuId(null);
    };
    document.addEventListener('keydown', dismiss);
    document.addEventListener('pointerdown', outside);
    return () => {
      document.removeEventListener('keydown', dismiss);
      document.removeEventListener('pointerdown', outside);
    };
  }, []);

  const changeView = (asList: boolean) => {
    setList(asList);
    localStorage.setItem('band-zero.view', asList ? 'list' : 'grid');
  };

  async function duplicate(id: string) {
    setOpenMenuId(null);
    try {
      await onDuplicateProject(id);
      setQuery('');
      setMessage('已复制项目');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : '复制失败');
    }
  }

  return (
    <div className="library">
      <header className="masthead">
        <div className="wrap">
          <div className="brand"><img src="/band-zero.svg" alt="" />Band Zero</div>
          {hasProjects && (
            <label className="search-box">
              <Search size={18} />
              <input type="search" value={query} onChange={e => setQuery(e.target.value)}
                aria-label="搜索作品、曲风、调性或乐器" placeholder="搜索作品、曲风或乐器…" />
            </label>
          )}
          <SyncBadge status={syncStatus} />
          <button className="outline-btn" aria-haspopup="dialog" onClick={() => setCatalogOpen(true)}>
            <Piano size={16} />乐器库
          </button>
          {hasProjects && (
            <button className="outline-btn" aria-haspopup="dialog" onClick={() => setGuideOpen(true)}>
              <BookOpen size={16} />创作指南
            </button>
          )}
        </div>
      </header>
      <main className="wrap">
        {hasProjects && <div className="library-tools">
          <h1>作品库</h1><span className="count">{filtered.length}</span>
          <label className="sort">
            <ArrowUpDown size={16} />
            {({ updatedAt: '最近更新', title: '作品名称', duration: '曲目时长' })[sortBy]}
            <ChevronDown size={15} />
            <select aria-label="排序方式" value={sortBy} onChange={e => setSortBy(e.target.value as SortKey)}>
              <option value="updatedAt">最近更新</option>
              <option value="title">作品名称</option>
              <option value="duration">曲目时长</option>
            </select>
          </label>
          <span className="divider" />
          <button className="icon-btn" title="网格视图" aria-pressed={!list} onClick={() => changeView(false)}><LayoutGrid size={18} /></button>
          <button className="icon-btn" title="列表视图" aria-pressed={list} onClick={() => changeView(true)}><List size={20} /></button>
        </div>}

        {loadError && <div role="alert" className="error-line">{loadError}<button onClick={onRetry}>重新加载</button></div>}
        {loading ? <div className="empty"><Loader2 className="animate-spin" />正在加载作品…</div>
          : !hasProjects ? (!loadError && <AgentGuide />)
          : !filtered.length ? (
            <div className="empty">
              <Music2 size={32} /><h2>没有找到匹配的作品</h2>
              <p>试试其他标题、曲风或乐器。</p>
              <button className="primary" onClick={() => setQuery('')}>清空搜索</button>
            </div>
          ) : (
            <div className={list ? 'collection as-list' : 'collection'}>
              {filtered.map(p => {
                const active = preview.id === p.id;
                const playing = active && preview.status === 'playing';
                const busy = active && preview.status === 'loading';
                const seconds = active ? preview.seconds : 0;
                const menu = p.id === openMenuId;
                const bpm = p.bpmRange?.join('–') ?? Math.round(p.bpm);
                const meter = p.timeSignature.numerator + '/' + p.timeSignature.denominator;
                const metadata = [p.genre, bpm + ' BPM', meter, p.keySignature].filter(Boolean).join('   ·   ');
                return (
                  <article key={p.id} className={'piece' + (active ? ' current' : '')}>
                    <div className="art">
                      <Cover id={p.id} version={p.coverVersion} />
                      {p.noteCount > 0 && <div className="audition">
                        <button className="audition-btn" title={(busy ? '取消加载' : playing ? '暂停' : '试听') + ' · ' + p.title}
                          onClick={() => void preview.toggle(p)}>
                          {busy ? <Loader2 className="animate-spin" size={18} /> : playing ?
                            <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" className="ml-0.5" />}
                        </button>
                        {p.dynamics && <div className="wave" title="按音符力度分布定位试听">
                          <Dynamics values={p.dynamics} />
                          {active && <div style={{ clipPath: 'inset(0 ' + (100 - 100 * seconds / p.durationSec) + '% 0 0)' }}>
                            <Dynamics values={p.dynamics} />
                          </div>}
                          <input aria-label={p.title + ' 试听进度'} type="range" min={0} max={p.durationSec} step={0.1}
                            value={seconds} onChange={e => void preview.toggle(p, Number(e.target.value))} />
                        </div>}
                        <time>{formatClock(active ? seconds : p.durationSec)}</time>
                      </div>}
                    </div>
                    <div className="details">
                      <div className="title-line">
                        <h2><button title={[p.title, p.subtitle, p.id].filter(Boolean).join(' · ')}
                          onClick={() => onOpenProject(p.id)}>{p.title}</button></h2>
                        <div className="project-actions">
                          <button className="dots" title={'项目操作 · ' + p.title} aria-expanded={menu}
                            onClick={() => setOpenMenuId(menu ? null : p.id)}><Ellipsis size={20} /></button>
                          {menu && <div className="popup">
                            <button onClick={() => { setOpenMenuId(null); setRenaming(p); }}><Pencil />编辑作品信息</button>
                            <button onClick={() => void duplicate(p.id)}><Copy />复制项目</button>
                            <button className="danger" onClick={() => { setOpenMenuId(null); setDeleting(p); }}><Trash2 />删除项目</button>
                          </div>}
                        </div>
                      </div>
                      <p title={metadata + ' · ' + p.totalBars + ' 小节'}>{metadata}</p>
                      <footer>
                        <div className="instruments">
                          {p.instruments.slice(0, 6).map(id => {
                            const name = INSTRUMENT_BY_ID.get(id)?.zhName ?? id;
                            return <span className="project-instrument" key={id} title={name}>
                              <InstrumentIcon instrument={id} size={28} alt={name} />
                            </span>;
                          })}
                          {p.instruments.length > 6 && <span
                            title={p.instruments.slice(6).map(id => INSTRUMENT_BY_ID.get(id)?.zhName).join('、')}
                            aria-label={`另有 ${p.instruments.length - 6} 种乐器`}
                          >+{p.instruments.length - 6}</span>}
                        </div>
                        <span title={p.totalBars + ' 小节 · ' + p.noteCount + ' 音符'}>{p.trackCount ? p.trackCount + ' 轨' : '等待编配'}</span>
                        <time dateTime={p.updatedAt} title={new Date(p.updatedAt).toLocaleString()}>{formatRelativeDate(p.updatedAt)}</time>
                      </footer>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
      </main>
      {(message || preview.error) && <button className="notification" role="status"
        onClick={() => { setMessage(''); preview.clearError(); }}>{preview.error || message}<X size={15} /></button>}
      {hasProjects && guideOpen && <AgentGuide onClose={() => setGuideOpen(false)} />}
      {catalogOpen && <InstrumentCatalog onClose={() => setCatalogOpen(false)} />}
      <RenameProjectModal project={renaming} onClose={() => setRenaming(null)} onSave={onRenameProject} />
      <DeleteProjectModal project={deleting} onClose={() => setDeleting(null)} onConfirm={onDeleteProject} />
    </div>
  );
}

export function SyncBadge({ status }: { status: SyncConnectionState }) {
  const label = status === 'connected' ? '已同步' : status === 'connecting' ? '连接中' : '重连中';
  return <span className={'sync ' + status} title={'实时同步 · ' + label} role="status"><i />{label}</span>;
}
