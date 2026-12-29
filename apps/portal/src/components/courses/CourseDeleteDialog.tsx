'use client';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/Dialog';
import { notify } from '@/lib/notify';
import api from '@/lib/api';

interface Check {
  canDelete: boolean; reason: string | null; status: string; title: string;
  content: { modules: number; lessons: number; questions: number; files: number }; learners: string[];
}
const n = (k: number, one: string, many = `${one}s`) => `${k} ${k === 1 ? one : many}`;

/**
 * Deleting a course: the server says first whether it can go and what it would remove. A course a student has
 * had is never deleted; the dialog says why and what to do instead (withdraw, archive, ask an admin).
 */
export function CourseDeleteDialog({ courseId, onClose, onDeleted, onAskAdmin }: {
  courseId: string | null; onClose: () => void; onDeleted: () => void; onAskAdmin?: () => void;
}) {
  const [check, setCheck] = useState<Check | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setCheck(null);
    if (!courseId) return;
    api.get<Check>(`/platform-courses/${courseId}/delete-check`).then(r => setCheck(r.data)).catch(err => { notify.error(err?.response?.data?.message ?? 'Could not check this course'); onClose(); });
  }, [courseId, onClose]);

  async function remove() {
    if (!courseId) return;
    setBusy(true);
    try { await api.delete(`/platform-courses/${courseId}`); notify.success('Course deleted'); onDeleted(); }
    catch (err: any) { notify.error(err?.response?.data?.message ?? 'Could not delete the course'); }
    finally { setBusy(false); }
  }

  const c = check?.content;
  return (
    <Dialog open={!!courseId} onOpenChange={o => !o && onClose()}>
      {courseId && (
        <DialogContent title={check ? (check.canDelete ? `Delete “${check.title}”?` : 'This course can’t be deleted') : 'Checking…'}
          description={check?.canDelete ? 'This removes the course and everything in it. It can’t be undone.' : undefined}>
          {!check ? <div className="h-20 animate-pulse rounded-lg bg-subtle" /> : check.canDelete ? (
            <div className="flex flex-col gap-3 text-[13.5px] text-ink2">
              <ul className="list-disc space-y-0.5 pl-5">
                <li>{n(c!.lessons, 'lesson')} in {n(c!.modules, 'module')}</li>
                <li>{n(c!.questions, 'question')}</li>
                {c!.files > 0 && <li>{n(c!.files, 'attached file')}</li>}
              </ul>
              <p className="rounded-lg bg-accent-soft px-3 py-2 font-semibold text-azure-strong">No student has opened, bought or joined this course.</p>
            </div>
          ) : (
            <p className="rounded-lg bg-[#FDECEA] px-3 py-2.5 text-[13.5px] text-[#8C1D18]">{check.reason}</p>
          )}
          <DialogFooter>
            <Button size="sm" variant="secondary" onClick={onClose}>{check?.canDelete ? 'Keep it' : 'Close'}</Button>
            {check?.canDelete && <Button size="sm" variant="danger" loading={busy} onClick={remove}>Delete course</Button>}
            {check && !check.canDelete && onAskAdmin && check.status !== 'PENDING_REVIEW' && check.status !== 'ARCHIVED' && (
              <Button size="sm" onClick={() => { onClose(); onAskAdmin(); }}>Ask an admin</Button>
            )}
          </DialogFooter>
        </DialogContent>
      )}
    </Dialog>
  );
}
