import { useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  AudioLines, Drum, Guitar, LayoutGrid, Loader2, Megaphone, MicVocal, Music2,
  Piano, Play, Square, Waves, Wind, X,
} from 'lucide-react';
import { SoundBankPicker } from './SoundBankPicker';
import { useAudition } from '../../hooks/useAudition';
import type { SyncConnectionState } from '../../hooks/useProjectSync';
import {
  DRUM_BY_ID, INSTRUMENT_CATEGORIES, INSTRUMENT_REGISTRY,
  type InstrumentCategory, type InstrumentSpec,
} from '../../shared/instruments';
import { InstrumentIcon } from '../icons/InstrumentIcon';
import { LibraryHeader, ViewSwitch } from './LibraryHeader';

const categories = { all: '全部乐器', ...INSTRUMENT_CATEGORIES };
type Filter = keyof typeof categories;
const filters = Object.keys(categories) as Filter[];
const symbols = {
  all: LayoutGrid, keyboard: Piano, plucked: Guitar, bass: Waves, percussion: Drum,
  strings: Music2, woodwind: Wind, brass: Megaphone, vocal: MicVocal, synth: AudioLines, chinese: Music2, cinematic: AudioLines,
};
const instruments = Object.keys(INSTRUMENT_CATEGORIES).flatMap(key =>
  INSTRUMENT_REGISTRY.filter(spec => spec.category === key)
);

const tips: Record<InstrumentCategory, string> = {
  cinematic: '按音符长度控制过渡。将上升音效的结尾和下一个重拍对齐。',
  keyboard: '左手低音拉开间距，右手用和弦转位衔接旋律，给主唱或独奏留出中音区。',
  plucked: '把和弦拆成错落的拨弦，句尾留半拍，让余音自然衰减。',
  bass: '让根音和底鼓落在同一拍，换和弦前用短经过音引向下一小节。',
  percussion: '先写重拍，再加入轻击。用力度差区分主节奏和填充音。',
  strings: '让相邻声部反向移动，长句用渐强推向高点，再逐步收弱。',
  woodwind: '在旋律句尾留出换气的空隙，让另一件木管接续答句。',
  brass: '低声部用八度或五度支撑，密集和弦留给中高音区，重音后留出换气时间。',
  vocal: '把和弦拆给不同声部，保持共同音，让其他声部尽量级进。',
  synth: '和原声乐器叠奏时先降低音量，避开主旋律最密集的音区。',
  chinese: '先用五声音阶写出骨干旋律，句尾留白，再用短倚音或重复音点缀。',
};
const sources = {
  'piano-physical': 'Band Zero 钢琴物理建模',
  'pipe-organ': 'Band Zero 管风琴合成',
  'synth-pad': 'Band Zero 合成器 · Pad',
  'synth-lead': 'Band Zero 合成器 · Lead',
  cinematic: 'Band Zero 影视音效合成',
  soundfont: '本地 SoundFont · TimGM6mb',
};

function InstrumentDetails({ spec, onClose, player }: {
  spec: InstrumentSpec; onClose: () => void; player: ReturnType<typeof useAudition>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return <dialog className="instrument-dialog" ref={dialog} aria-labelledby="voice-name"
    onCancel={onClose} style={{ '--tone': spec.color } as CSSProperties}>
    <button className="icon-btn close" aria-label="关闭详情" onClick={onClose}><X size={18} /></button>
    <InstrumentIcon instrument={spec.id} size={148} />
    <h2 id="voice-name">{spec.zhName}</h2>
    <p>{spec.name} · {spec.categoryLabel} · {spec.rangeLabel}</p>
    <AuditionButton spec={spec} player={player} expanded />
    {player.error && <p role="alert">{player.error}</p>}
    <dl>
      <dt>演奏特点</dt><dd>{spec.description}</dd>
      {spec.drumIds && <><dt>鼓件</dt><dd>{spec.drumIds.map(id => DRUM_BY_ID.get(id)?.zhName).join('、')}</dd></>}
      <dt>编配建议</dt><dd>{tips[spec.category]}{spec.supportsSustain && '支持延音踏板，可随和声变化换踏板。'}</dd>
      <dt>内置音源</dt><dd>{sources[spec.engine]}{spec.modeledFrom && ' · 模拟自 ' + spec.modeledFrom}</dd>
      <dt>乐器 ID</dt><dd><code>{spec.id}</code></dd>
    </dl>
  </dialog>;
}

function AuditionButton({ spec, player, expanded }: {
  spec: InstrumentSpec; player: ReturnType<typeof useAudition>; expanded?: boolean;
}) {
  const active = player.id === spec.id;
  const loading = active && player.loading;
  const label = loading ? '取消加载' : active ? '停止试听' : '试听';
  return <button className={expanded ? 'primary' : 'sample-button'} aria-pressed={active}
    title={label + ' · ' + spec.zhName} aria-label={label + ' · ' + spec.zhName} onClick={() => player.toggle(spec)}>
    {loading ? <Loader2 size={15} className="animate-spin" /> : active
      ? <Square size={12} fill="currentColor" /> : <Play size={13} fill="currentColor" className="ml-0.5" />}
    {expanded && label}
  </button>;
}

export function InstrumentCatalog({ syncStatus }: { syncStatus: SyncConnectionState }) {
  const [category, setCategory] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [list, setList] = useState(() => typeof window !== 'undefined' && localStorage.getItem('band-zero.catalog') === 'list');
  const [selected, setSelected] = useState<InstrumentSpec>();
  const player = useAudition();
  const search = query.trim().toLowerCase();
  const results = instruments.filter(spec =>
    [spec.zhName, spec.name, spec.id, spec.categoryLabel,
      ...(spec.drumIds?.map(id => DRUM_BY_ID.get(id)!.zhName) ?? []), ...(spec.drumIds ?? [])].some(value => value.toLowerCase().includes(search))
  );
  const matches = category === 'all' ? results : results.filter(spec => spec.category === category);

  function filter(key: Filter, value: string) {
    player.stop();
    setCategory(key);
    setQuery(value);
    window.scrollTo(0, 0);
  }

  return <div className="library">
    <LibraryHeader catalog status={syncStatus} query={query} onQuery={value => filter(category, value)} />
    <main className="wrap">
      <div className="library-tools">
        <h1>乐器库</h1><span className="count" role="status">共 {matches.length} 种乐器</span>
        <SoundBankPicker stop={player.stop} />
        <ViewSwitch list={list} onChange={value => {
          setList(value);
          localStorage.setItem('band-zero.catalog', value ? 'list' : 'grid');
        }} />
      </div>
      <div className="catalog">
        <div className="catalog-filters" role="group" aria-label="乐器分类">
          {filters.map(key => {
            const Icon = symbols[key];
            const count = key === 'all' ? results.length : results.filter(spec => spec.category === key).length;
            return <button key={key} aria-pressed={category === key} onClick={() => filter(key, query)}>
              <Icon size={19} strokeWidth={1.7} />{categories[key]}<span>{count}</span>
            </button>;
          })}
        </div>
        {matches.length ? <ul className={'voices' + (list ? ' compact' : '')} aria-label="乐器列表">
          {matches.map(spec => (
            <li key={spec.id} style={{ '--tone': spec.color } as CSSProperties}>
              <button className="voice" aria-haspopup="dialog" onClick={() => {
                if (player.id !== spec.id) player.stop();
                setSelected(spec);
              }}>
                <InstrumentIcon instrument={spec.id} size={96} />
                <span className="voice-name">{spec.zhName}<small>{spec.name}</small></span>
                <span className="voice-range">{spec.rangeLabel}</span>
              </button>
              <AuditionButton spec={spec} player={player} />
            </li>
          ))}
        </ul> : <div className="empty">
          <p>没有找到匹配的乐器</p>
          <button className="outline-btn" onClick={() => filter('all', '')}>查看全部乐器</button>
        </div>}
      </div>
    </main>
    {selected && <InstrumentDetails spec={selected} player={player} onClose={() => {
      player.stop();
      setSelected(undefined);
    }} />}
    {!selected && player.error && <button role="alert" className="notification" onClick={player.stop}>{player.error}<X size={16} /></button>}
  </div>;
}
