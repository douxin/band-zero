import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';
import { DRUM_BY_ID, INSTRUMENT_CATEGORIES, INSTRUMENT_REGISTRY, type InstrumentSpec } from '../../shared/instruments';
import { InstrumentIcon } from '../icons/InstrumentIcon';

const filters = Object.entries({ all: '全部', ...INSTRUMENT_CATEGORIES });

function InstrumentEntry({ spec }: { spec: InstrumentSpec }) {
  return (
    <li>
      <details>
        <summary>
          <span className="catalog-icon" style={{ background: spec.accentBg }}>
            <InstrumentIcon instrument={spec.id} size={24} aria-hidden="true" />
          </span>
          <span className="catalog-name">{spec.zhName}<small>{spec.name}</small></span>
          <span className="catalog-range">{spec.rangeLabel}</span>
          <ChevronDown size={15} />
        </summary>
        <div className="catalog-info">
          <p>{spec.description}</p>
          {spec.drumIds && spec.drumIds.length > 1 &&
            <p>{spec.drumIds.map(id => DRUM_BY_ID.get(id)?.zhName).join('、')}</p>}
          {spec.modeledFrom && <p>模拟音源 · {spec.modeledFrom}</p>}
          <code>{spec.id}</code>
        </div>
      </details>
    </li>
  );
}

export function InstrumentCatalog({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [category, setCategory] = useState('all');
  const [query, setQuery] = useState('');
  const search = query.trim().toLowerCase();
  const matches = INSTRUMENT_REGISTRY.filter(spec =>
    (category === 'all' || category === spec.category) &&
    [spec.zhName, spec.name, spec.id, spec.categoryLabel].some(value => value.toLowerCase().includes(search))
  );

  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);

  return (
    <dialog className="catalog" ref={dialog} aria-labelledby="catalog-title" onCancel={onClose}>
      <header>
        <h2 id="catalog-title">乐器库</h2>
        <span role="status">{matches.length} 种音色</span>
        <button className="icon-btn" aria-label="关闭乐器库" onClick={onClose}><X size={19} /></button>
        <label className="search-box">
          <Search size={17} />
          <input type="search" aria-label="搜索乐器" placeholder="乐器名称或 ID"
            value={query} onChange={e => setQuery(e.target.value)} />
        </label>
        <select aria-label="乐器分类" value={category} onChange={e => setCategory(e.target.value)}>
          {filters.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </header>
      <div className="catalog-filters" role="group" aria-label="乐器分类">
        {filters.map(([key, label]) => (
          <button key={key} aria-pressed={category === key} onClick={() => setCategory(key)}>{label}</button>
        ))}
      </div>
      <div className="catalog-results" key={category + ':' + search} tabIndex={0} role="region" aria-label="乐器列表">
        {Object.entries(INSTRUMENT_CATEGORIES).map(([key, label]) => {
          const group = matches.filter(spec => spec.category === key);
          return group.length > 0 && (
            <section key={key}>
              <h3>{label}<span>{group.length}</span></h3>
              <ul>{group.map(spec => <InstrumentEntry key={spec.id} spec={spec} />)}</ul>
            </section>
          );
        })}
        {!matches.length && <div className="empty">
          <p>没有找到匹配的乐器</p>
          <button className="outline-btn" onClick={() => { setQuery(''); setCategory('all'); }}>查看全部乐器</button>
        </div>}
      </div>
    </dialog>
  );
}
