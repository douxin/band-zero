import { useState } from 'react';
import { BookOpen, LayoutGrid, List, Search } from 'lucide-react';
import type { SyncConnectionState } from '../../hooks/useProjectSync';
import { AgentGuide } from './AgentGuide';

export function SyncBadge({ status }: { status: SyncConnectionState }) {
  const label = status === 'connected' ? '已同步' : status === 'connecting' ? '连接中' : '重连中';
  return <span className={'sync ' + status} aria-label={label} title={'实时同步 · ' + label} role="status"><i />{label}</span>;
}

interface HeaderProps {
  catalog?: boolean;
  status: SyncConnectionState;
  query?: string;
  onQuery: (value: string) => void;
}

export function LibraryHeader({ catalog, status, query, onQuery }: HeaderProps) {
  const [guide, setGuide] = useState(false);
  return <>
    <header className="masthead">
      <div className="wrap">
        <a className="brand" href="/"><img src="/band-zero.svg" alt="" />Band Zero</a>
        <nav aria-label="主导航">
          <a href="/" aria-current={!catalog ? 'page' : undefined}>作品库</a>
          <a href="/instruments" aria-current={catalog ? 'page' : undefined}>乐器库</a>
        </nav>
        {query !== undefined && <label className="search-box">
          <Search size={17} />
          <input type="search" value={query} onChange={e => onQuery(e.target.value)}
            aria-label={catalog ? '搜索乐器' : '搜索作品、曲风、调性或乐器'}
            placeholder={catalog ? '搜索乐器、分类或 ID' : '搜索作品、曲风或乐器'} />
        </label>}
        <SyncBadge status={status} />
        <button className="guide-link" aria-label="创作指南" aria-haspopup="dialog" onClick={() => setGuide(true)}>
          <BookOpen size={18} /><span>创作指南</span>
        </button>
      </div>
    </header>
    {guide && <AgentGuide onClose={() => setGuide(false)} />}
  </>;
}

export function ViewSwitch({ list, onChange }: { list: boolean; onChange: (list: boolean) => void }) {
  return <div className="view-switch" role="group" aria-label="视图切换">
    <button title="网格视图" aria-label="网格视图" aria-pressed={!list} onClick={() => onChange(false)}>
      <LayoutGrid size={16} /><span>网格</span>
    </button>
    <button title="列表视图" aria-label="列表视图" aria-pressed={list} onClick={() => onChange(true)}>
      <List size={18} /><span>列表</span>
    </button>
  </div>;
}
