import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Terminal, X } from 'lucide-react';

const prompt = '请使用 band-zero Skill 创作一首新曲《夜行列车》。用钢琴模拟车轮的节奏，让大提琴在第 5 小节加入，最后只留下钢琴。全曲 16 小节，4/4 拍，80 BPM。请选用未占用的项目 ID，用 band-zero CLI 保存并校验乐谱。';

function GuideContent({ first }: { first: boolean }) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'manual'>('idle');
  const example = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (status !== 'copied') return;
    const timer = window.setTimeout(() => setStatus('idle'), 2500);
    return () => window.clearTimeout(timer);
  }, [status]);

  async function copyPrompt() {
    try {
      await navigator.clipboard.writeText(prompt);
      setStatus('copied');
    } catch {
      if (example.current) window.getSelection()?.selectAllChildren(example.current);
      setStatus('manual');
    }
  }

  return (
    <section className="agent-guide" aria-labelledby="guide-title">
      {first && (
        <svg className="guide-roll" viewBox="0 0 400 96" fill="none" aria-hidden="true">
          <defs>
            <pattern id="beats" width="24" height="12" patternUnits="userSpaceOnUse">
              <path d="M0 12V0H24" stroke="#393f48" />
            </pattern>
          </defs>
          <rect width="400" height="96" fill="url(#beats)" />
          <g strokeWidth="6" strokeLinecap="round">
            <path stroke="#679cea" d="M4 54h32 M52 42h12 M76 30h34 M124 42h12 M148 30h12 M172 18h58 M244 30h12 M268 18h12 M292 30h32 M340 42h44" />
            <path stroke="#ab94f9" d="M28 66h36 M76 54h58 M148 54h36 M196 42h36 M244 54h36 M292 66h12 M316 54h58" />
            <path stroke="#54efb0" d="M4 90h60 M76 78h12 M100 78h36 M148 66h84 M244 78h60 M316 90h60" />
          </g>
          <path d="M192 4v92" stroke="#54efb0" strokeWidth="1.5" />
          <path d="M185 0h14l-7 9z" fill="#54efb0" />
        </svg>
      )}
      <h1 id="guide-title">{first ? '用 Agent 创作第一首作品' : '用 Agent 创作新作品'}</h1>
      <p>用 <strong>pi</strong>、<strong>Codex</strong> 等 Agent 打开当前 Band Zero 仓库的根目录（包含 <code>AGENTS.md</code> 的文件夹），把你的创作想法发给它。</p>
      <div className="guide-example">
        <div className="guide-example-head">
          <Terminal size={17} />示例指令
          <button className="primary" onClick={() => void copyPrompt()} aria-live="polite">
            {status === 'copied' ? <><Check size={16} />已复制</> : <><Copy size={16} />复制指令</>}
          </button>
        </div>
        <p ref={example}>{prompt}</p>
        {status === 'manual' && <p role="status">请手动复制上面的指令，粘贴到 Agent 对话框。</p>}
      </div>
      <p className="guide-note">Agent 保存乐谱后，作品会自动出现在作品库。点击标题即可查看谱面、试听或导出。</p>
    </section>
  );
}

export function AgentGuide({ onClose }: { onClose?: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    el.showModal();
    return () => el.close();
  }, []);

  if (!onClose) return <GuideContent first />;
  return (
    <dialog className="guide-dialog" ref={dialog} aria-labelledby="guide-title" onCancel={onClose}>
      <button className="icon-btn" aria-label="关闭创作指南" onClick={onClose}><X size={17} /></button>
      <GuideContent first={false} />
    </dialog>
  );
}
