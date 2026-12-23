import { useEffect, useRef, useState } from 'react';
import { SlidersHorizontal, X } from 'lucide-react';
import { bankMode, chooseBank, loadBank, type BankMode } from '../../audio/soundBanks';

const names = { standard: '内置', hq: 'HQ', studio: 'Studio' };

export function SoundBankPicker({ stop }: { stop: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState(bankMode);
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    loadBank(mode).then(b => { if (alive) setLabel(b.label); })
      .catch(e => { if (alive) setError(e.message); });
    return () => { alive = false; };
  }, [mode]);

  async function select(next: BankMode, files?: File[]) {
    stop();
    setError('');
    setBusy(true);
    try {
      setLabel(await chooseBank(next, files));
      setMode(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载失败，请检查音源格式');
    } finally { setBusy(false); }
  }

  return <>
    <button className="outline-btn bank-trigger" aria-haspopup="dialog" aria-label="音源设置"
      onClick={() => { stop(); dialog.current?.showModal(); }}>
      <SlidersHorizontal size={15}/><span>音源 · {names[mode]}</span>
    </button>
    <dialog className="instrument-dialog bank-dialog" ref={dialog} aria-labelledby="bank-heading">
      <button className="icon-btn close" aria-label="关闭音源设置" onClick={() => dialog.current?.close()}><X size={18}/></button>
      <h2 id="bank-heading">播放与导出音源</h2>
      <p role="status">{busy ? '正在读取音源…' : '当前使用 ' + names[mode] + ' · ' + label}</p>
      {(['standard','hq','studio'] as const).map(key => <section key={key}>
        <button disabled={busy} aria-pressed={mode === key} onClick={() => select(key)}>
          {key === 'standard' ? '标准 · TimGM6mb' : key === 'hq' ? 'HQ · 本地 SoundFont' : 'Studio · 独立采样'}
        </button>
        {key !== 'standard' && <label>导入 {key === 'hq' ? 'SF2' : 'WAV'}
          <input disabled={busy} type="file" accept={key === 'hq' ? '.sf2' : '.wav'} multiple={key === 'studio'}
            onChange={e => {
              const files = Array.from(e.target.files ?? []);
              if (files.length) void select(key, files);
              e.target.value = '';
            }} />
        </label>}
      </section>)}
      {error && <p role="alert">{error}</p>}
      <p>HQ 使用通用 MIDI 音色库，可从 <a className="text-emerald-300 underline" href="https://musescore.org/en/handbook/3/soundfonts-and-sfz-files" target="_blank" rel="noreferrer">MuseScore 音源目录</a> 选择 SF2。Studio 可一次选择多份采样，文件名如 <code>erhu__62__90.wav</code>，依次为乐器 ID、MIDI 键号和力度，可追加 <code>__vibrato</code> 等技法。</p>
      <p>导入会替换该模式之前的文件。文件仅保存在当前浏览器，缺失音色回退到内置音源。切换后对下一次试听、播放和 WAV 导出生效。</p>
    </dialog>
  </>;
}
