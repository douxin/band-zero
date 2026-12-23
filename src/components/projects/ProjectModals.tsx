import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { X, AlertTriangle } from 'lucide-react';
import type { ProjectSummary } from '../../shared/schema';

function Dialog({ children, onClose, busy }: { children: ReactNode; onClose: () => void; busy: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    dialog.querySelector('input')?.focus();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} className="project-dialog" onCancel={event => {
      event.preventDefault();
      if (!busy) onClose();
    }}>
      {children}
    </dialog>
  );
}

interface RenameProjectModalProps {
  project: ProjectSummary | null;
  onClose: () => void;
  onSave: (id: string, patch: { title: string; subtitle?: string; genre?: string }) => Promise<void>;
}

export function RenameProjectModal({ project, onClose, onSave }: RenameProjectModalProps) {
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [genre, setGenre] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (project) {
      setTitle(project.title);
      setSubtitle(project.subtitle ?? '');
      setGenre(project.genre ?? '');
      setError(null);
      setSaving(false);
    }
  }, [project]);

  if (!project) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('作品标题不能为空');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave(project.id, {
        title: title.trim(),
        subtitle: subtitle.trim(),
        genre: genre.trim(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog onClose={onClose} busy={saving}>
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[var(--raised)] shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/8 px-6 py-4">
          <h2 className="text-base font-semibold text-zinc-100">编辑作品信息</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-white/6 hover:text-zinc-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-300">作品标题 *</label>
            <input
              type="text"
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-lg border border-white/10 bg-[#101114] px-3.5 py-2 text-sm text-zinc-100 outline-none focus:border-emerald-400/70"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-300">副标题</label>
            <input
              type="text"
              value={subtitle}
              onChange={(e) => setSubtitle(e.target.value)}
              className="w-full rounded-lg border border-white/10 bg-[#101114] px-3.5 py-2 text-sm text-zinc-100 outline-none focus:border-emerald-400/70"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-zinc-300">曲风标签</label>
            <input
              type="text"
              value={genre}
              onChange={(e) => setGenre(e.target.value)}
              className="w-full rounded-lg border border-white/10 bg-[#101114] px-3.5 py-2 text-sm text-zinc-100 outline-none focus:border-emerald-400/70"
            />
          </div>

          {error && (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-white/10 px-4 py-2 text-xs font-medium text-zinc-300 transition hover:bg-white/6"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={saving}
              className="primary"
            >
              {saving ? '保存中...' : '保存修改'}
            </button>
          </div>
        </form>
      </div>
    </Dialog>
  );
}

interface DeleteProjectModalProps {
  project: ProjectSummary | null;
  onClose: () => void;
  onConfirm: (id: string) => Promise<void>;
}

export function DeleteProjectModal({ project, onClose, onConfirm }: DeleteProjectModalProps) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => setError(''), [project]);

  if (!project) return null;

  const handleConfirm = async () => {
    setDeleting(true);
    try {
      await onConfirm(project.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "删除失败，请重试");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Dialog onClose={onClose} busy={deleting}>
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[var(--raised)] p-6 shadow-2xl">
        <div className="flex items-start gap-3.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-500/15 text-rose-400">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-zinc-100">确认删除作品？</h2>
            <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
              即将永久删除项目 <span className="font-semibold text-zinc-200">{project.title}</span>（
              <code className="rounded bg-white/6 px-1.5 py-0.5 font-mono text-[11px] text-zinc-300">
                projects/{project.id}
              </code>
              ）。此操作无法撤销。
            </p>
          </div>
        </div>

        {error && <p role="alert" className="error-line">{error}</p>}
        <div className="mt-6 flex justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-white/10 px-4 py-2 text-xs font-medium text-zinc-300 transition hover:bg-white/6"
          >
            取消
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={handleConfirm}
            className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-medium text-white transition hover:bg-rose-500 disabled:opacity-50"
          >
            {deleting ? '删除中...' : '确认删除'}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
