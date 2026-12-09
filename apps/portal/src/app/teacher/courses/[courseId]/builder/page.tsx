'use client';
import { useEffect, useState, useCallback } from 'react';
import { useDropzone } from 'react-dropzone';
import { useParams, useRouter, usePathname } from 'next/navigation';
import { clsx } from 'clsx';
import Link from 'next/link';
import { notify } from '@/lib/notify';
import {
  DndContext, closestCenter, PointerSensor, useSensor, useSensors,
  DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext, verticalListSortingStrategy,
  useSortable, arrayMove,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Topbar } from '@/components/layout/Topbar';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { SkeletonTopbar } from '@/components/ui/Skeleton';
import { RichTextEditor } from '@/components/ui/RichTextEditor';
import { LessonFiles } from '@/components/courses/LessonFiles';
import api from '@/lib/api';
import { CourseChecklistPanel, useCourseChecklist } from '@/components/learning/CourseChecklist';
import { LessonVideoUpload } from '@/components/learning/LessonVideoUpload';

interface Attachment { id: string; name: string; url: string; fileType: string | null; }
interface Lesson {
  id: string; title: string; type: string; videoUrl: string | null;
  /** Optional smaller copy for students on Data saver */
  videoUrlLow?: string | null;
  content: string | null; sortOrder: number; isFree: boolean; durationSecs: number | null;
  passMark: number | null; timeLimitSecs: number | null; maxAttempts: number;
  attachments: Attachment[];
  chapters?: { startSec: number; title: string }[] | null;
  transcript?: string | null;
  /** Editor-only: the chapters textarea while editing */
  chaptersText?: string;
}
interface Module { id: string; title: string; sortOrder: number; lessons: Lesson[]; }

function fmtTime(s: number) {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
}
const chaptersToText = (c?: Lesson['chapters']) => (c ?? []).map(x => `${fmtTime(x.startSec)} ${x.title}`).join('\n');

/** "2:15 Factorising" per line (YouTube-style). Returns the chapters, or the first line it couldn't read. */
function parseChapters(text: string): { chapters: { startSec: number; title: string }[] } | { error: string } {
  const chapters: { startSec: number; title: string }[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const m = line.match(/^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\s*[-–:]?\s*(.+)$/);
    if (!m) return { error: line };
    chapters.push({ startSec: (+(m[1] ?? 0)) * 3600 + +m[2] * 60 + +m[3], title: m[4].trim() });
  }
  return { chapters };
}
interface Course {
  id: string; title: string; description: string | null;
  shortDescription: string | null; coverUrl: string | null; status: string; outcomes?: string[]; source?: string;
  programme: { name: string; shortName: string | null } | null;
  subject: { name: string } | null;
  modules: Module[];
}

const LESSON_TYPES = [
  { value: 'VIDEO', label: 'Video' },
  { value: 'TEXT',  label: 'Text / Article' },
  { value: 'QUIZ',  label: 'Quiz' },
  { value: 'LIVE',  label: 'Live Session' },
];

/* ── Sortable lesson row ──────────────────────────────── */
function SortableLesson({
  lesson, lessonIdx, modId, courseId,
  editLesson, setEditLesson, acting,
  onUpdate, onDelete,
}: {
  lesson: Lesson; lessonIdx: number; modId: string; courseId: string;
  editLesson: Lesson | null; setEditLesson: (l: Lesson | null) => void;
  acting: string | null;
  onUpdate: (lesson: Lesson, moduleId: string) => void;
  onDelete: (moduleId: string, lessonId: string) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: lesson.id });
  // Admins use this builder at /admin/courses/…: their links stay there (the teacher area turns admins away)
  const area = (usePathname() ?? '').startsWith('/admin') ? '/admin/courses' : '/teacher/courses';

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : 1 }}
      className="px-4 py-3 border-b border-cloud last:border-0 bg-white"
    >
      {editLesson?.id === lesson.id ? (
        <div className="space-y-3">
          <input value={editLesson.title}
            onChange={e => setEditLesson({ ...editLesson, title: e.target.value })}
            className="w-full rounded-xl border border-azure bg-white px-3 py-2 text-sm text-navy outline-none" />
          {editLesson.type === 'VIDEO' && (
            <input value={editLesson.videoUrl ?? ''}
              onChange={e => setEditLesson({ ...editLesson, videoUrl: e.target.value })}
              placeholder="Video URL (YouTube, Vimeo, direct…) or upload a file below"
              className="w-full rounded-xl border border-cloud bg-white px-3 py-2 text-sm text-navy outline-none focus:border-azure placeholder:text-royal/40" />
          )}
          {editLesson.type === 'VIDEO' && (
            <div className="flex flex-wrap items-start gap-4">
              <LessonVideoUpload
                label="Upload video"
                hint="MP4, up to 500 MB. Uploaded videos are only playable by students with access."
                onUploaded={url => setEditLesson({ ...editLesson, videoUrl: url })} />
              <div className="space-y-1">
                <LessonVideoUpload
                  label={editLesson.videoUrlLow ? 'Replace data-saver version' : 'Add data-saver version'}
                  hint="Optional smaller copy (e.g. 360p) for students on mobile data."
                  onUploaded={url => setEditLesson({ ...editLesson, videoUrlLow: url })} />
                {editLesson.videoUrlLow && (
                  <button type="button" onClick={() => setEditLesson({ ...editLesson, videoUrlLow: null })}
                    className="text-[10px] font-semibold text-red-500 hover:underline">Remove data-saver version</button>
                )}
              </div>
            </div>
          )}
          {editLesson.type === 'VIDEO' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-[11px] font-semibold text-navy">Chapters <span className="font-normal text-royal/40">(optional · one per line)</span></span>
                <textarea
                  value={editLesson.chaptersText ?? chaptersToText(editLesson.chapters)}
                  onChange={e => setEditLesson({ ...editLesson, chaptersText: e.target.value })}
                  placeholder={'0:00 Introduction\n2:15 Factorising\n9:40 Worked example'}
                  rows={4}
                  className="w-full rounded-xl border border-cloud bg-white px-3 py-2 font-mono text-xs text-navy outline-none focus:border-azure placeholder:text-royal/40" />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-semibold text-navy">Transcript <span className="font-normal text-royal/40">(optional · [mm:ss] lines are clickable)</span></span>
                <textarea
                  value={editLesson.transcript ?? ''}
                  onChange={e => setEditLesson({ ...editLesson, transcript: e.target.value })}
                  placeholder={'[0:00] Welcome to this lesson…\n[0:42] First, recall the formula…'}
                  rows={4}
                  className="w-full rounded-xl border border-cloud bg-white px-3 py-2 text-xs text-navy outline-none focus:border-azure placeholder:text-royal/40" />
              </label>
            </div>
          )}
          {editLesson.type === 'TEXT' && (
            <RichTextEditor
              value={editLesson.content ?? ''}
              onChange={html => setEditLesson({ ...editLesson, content: html })}
              placeholder="Lesson content…"
              minHeight={160}
              media
            />
          )}
          {editLesson.type !== 'QUIZ' && (
            <LessonFiles courseId={courseId} moduleId={modId} lessonId={lesson.id} initial={lesson.attachments ?? []} />
          )}
          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs text-navy cursor-pointer">
              <input type="checkbox" checked={editLesson.isFree}
                onChange={e => setEditLesson({ ...editLesson, isFree: e.target.checked })}
                className="rounded" />
              Free preview
            </label>
            <div className="ml-auto flex gap-2">
              <Button size="sm" loading={acting === 'edit-' + lesson.id}
                onClick={() => onUpdate(lesson, modId)}>Save</Button>
              <Button size="sm" variant="secondary" onClick={() => setEditLesson(null)}>Cancel</Button>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-3">
          <button {...listeners} {...attributes}
            className="cursor-grab active:cursor-grabbing text-royal/20 hover:text-royal/50 transition flex-shrink-0 touch-none p-1">
            <svg width="10" height="16" viewBox="0 0 10 16" fill="currentColor">
              <circle cx="2" cy="2" r="1.5"/><circle cx="8" cy="2" r="1.5"/>
              <circle cx="2" cy="8" r="1.5"/><circle cx="8" cy="8" r="1.5"/>
              <circle cx="2" cy="14" r="1.5"/><circle cx="8" cy="14" r="1.5"/>
            </svg>
          </button>
          <span className="text-[10px] font-bold text-royal/30 w-4 text-center flex-shrink-0">{lessonIdx + 1}</span>
          <div className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-md bg-cloud">
            <Icon name={lesson.type === 'VIDEO' ? 'live' : lesson.type === 'TEXT' ? 'file' : 'assignments'} size={12} className="text-azure" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold text-navy truncate">{lesson.title}</p>
            <p className="text-[10px] text-royal/40">
              {lesson.type}{lesson.isFree ? ' · Free preview' : ''}{lesson.attachments?.length ? ` · ${lesson.attachments.length} file${lesson.attachments.length === 1 ? '' : 's'}` : ''}
              {lesson.type === 'QUIZ' && lesson.passMark ? ` · Pass: ${lesson.passMark}%` : ''}
              {lesson.type === 'QUIZ' && lesson.timeLimitSecs ? ` · ${Math.round(lesson.timeLimitSecs/60)}min` : ''}
            </p>
          </div>
          <div className="flex items-center gap-1.5 flex-shrink-0">
            {lesson.type === 'QUIZ' && (
              <Link
                href={`${area}/${courseId}/quiz/${lesson.id}`}
                className="rounded-lg border border-azure/40 bg-azure/10 px-2 py-1 text-[10px] font-bold text-azure hover:bg-azure hover:text-white transition">
                Questions
              </Link>
            )}
            {(lesson.type === 'VIDEO' || lesson.type === 'TEXT') && (
              <Link
                href={`${area}/${courseId}/quiz/${lesson.id}`}
                title="Auto-marked practice questions shown under this lesson"
                className="rounded-lg border border-cloud px-2 py-1 text-[10px] font-bold text-royal/70 hover:border-azure hover:text-azure transition">
                Practice
              </Link>
            )}
            <button onClick={() => setEditLesson(lesson)}
              className="rounded-lg border border-cloud p-1.5 text-royal/40 hover:text-navy hover:bg-cloud transition">
              <Icon name="edit" size={11} />
            </button>
            <button onClick={() => onDelete(modId, lesson.id)}
              className="rounded-lg border border-cloud p-1.5 text-royal/40 hover:text-red-500 hover:border-red-200 transition">
              <Icon name="trash" size={11} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ── Sortable module ──────────────────────────────────── */
function SortableModule({
  mod, modIdx, acting, courseId,
  editModuleId, editModuleTitle, setEditModuleId, setEditModuleTitle,
  editLesson, setEditLesson,
  addingLessonTo, setAddingLessonTo, lessonForm, setLessonForm,
  onRename, onDelete, onAddLesson, onUpdateLesson, onDeleteLesson, onLessonsReorder,
}: {
  mod: Module; modIdx: number; acting: string | null; courseId: string;
  editModuleId: string | null; editModuleTitle: string;
  setEditModuleId: (id: string | null) => void; setEditModuleTitle: (t: string) => void;
  editLesson: Lesson | null; setEditLesson: (l: Lesson | null) => void;
  addingLessonTo: string | null; setAddingLessonTo: (id: string | null) => void;
  lessonForm: any; setLessonForm: (f: any) => void;
  onRename: (id: string) => void; onDelete: (id: string) => void;
  onAddLesson: (moduleId: string, e: React.FormEvent) => void;
  onUpdateLesson: (lesson: Lesson, moduleId: string) => void;
  onDeleteLesson: (moduleId: string, lessonId: string) => void;
  onLessonsReorder: (moduleId: string, oldIndex: number, newIndex: number) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: mod.id });
  const lessonSensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

  function handleLessonDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIdx = mod.lessons.findIndex(l => l.id === active.id);
    const newIdx = mod.lessons.findIndex(l => l.id === over.id);
    if (oldIdx !== -1 && newIdx !== -1) onLessonsReorder(mod.id, oldIdx, newIdx);
  }

  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.4 : 1 }}>
      <Card padding="none" className="overflow-hidden">
        {/* Header */}
        <div className="flex items-center gap-3 bg-navy/[0.03] px-4 py-3 border-b border-cloud">
          <button {...listeners} {...attributes}
            className="cursor-grab active:cursor-grabbing text-royal/20 hover:text-royal/50 transition flex-shrink-0 touch-none p-1">
            <svg width="10" height="16" viewBox="0 0 10 16" fill="currentColor">
              <circle cx="2" cy="2" r="1.5"/><circle cx="8" cy="2" r="1.5"/>
              <circle cx="2" cy="8" r="1.5"/><circle cx="8" cy="8" r="1.5"/>
              <circle cx="2" cy="14" r="1.5"/><circle cx="8" cy="14" r="1.5"/>
            </svg>
          </button>
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-navy/10 text-xs font-black text-navy flex-shrink-0">
            {modIdx + 1}
          </div>
          {editModuleId === mod.id ? (
            <div className="flex-1 flex items-center gap-2">
              <input value={editModuleTitle} onChange={e => setEditModuleTitle(e.target.value)}
                className="flex-1 rounded-lg border border-azure bg-white px-3 py-1.5 text-sm text-navy outline-none" autoFocus />
              <Button size="sm" loading={acting === mod.id} onClick={() => onRename(mod.id)}>Save</Button>
              <Button size="sm" variant="secondary" onClick={() => setEditModuleId(null)}>Cancel</Button>
            </div>
          ) : (
            <>
              <p className="flex-1 text-sm font-bold text-navy">{mod.title}</p>
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] text-royal/40">{mod.lessons.length} lessons</span>
                <button onClick={() => { setEditModuleId(mod.id); setEditModuleTitle(mod.title); }}
                  className="rounded-lg border border-cloud p-1.5 text-royal/40 hover:text-navy hover:bg-cloud transition">
                  <Icon name="edit" size={12} />
                </button>
                <button onClick={() => onDelete(mod.id)}
                  className="rounded-lg border border-cloud p-1.5 text-royal/40 hover:text-red-500 hover:border-red-200 transition">
                  <Icon name="trash" size={12} />
                </button>
              </div>
            </>
          )}
        </div>

        {/* Lessons */}
        <DndContext sensors={lessonSensors} collisionDetection={closestCenter} onDragEnd={handleLessonDragEnd}>
          <SortableContext items={mod.lessons.map(l => l.id)} strategy={verticalListSortingStrategy}>
            {mod.lessons.map((lesson, lessonIdx) => (
              <SortableLesson key={lesson.id}
                lesson={lesson} lessonIdx={lessonIdx} modId={mod.id} courseId={courseId}
                editLesson={editLesson} setEditLesson={setEditLesson}
                acting={acting} onUpdate={onUpdateLesson} onDelete={onDeleteLesson} />
            ))}
          </SortableContext>
        </DndContext>

        {/* Add lesson form */}
        {addingLessonTo === mod.id ? (
          <form onSubmit={e => onAddLesson(mod.id, e)} className="border-t border-cloud bg-azure/5 p-4 space-y-3">
            <input value={lessonForm.title}
              onChange={e => setLessonForm((f: any) => ({ ...f, title: e.target.value }))}
              placeholder="Lesson title *" required
              className="w-full rounded-xl border border-cloud bg-white px-3 py-2 text-sm text-navy outline-none focus:border-azure placeholder:text-royal/40" />
            <div className="flex gap-2">
              {LESSON_TYPES.map(t => (
                <button key={t.value} type="button"
                  onClick={() => setLessonForm((f: any) => ({ ...f, type: t.value }))}
                  className={`flex-1 rounded-xl border py-2 text-xs font-semibold transition ${
                    lessonForm.type === t.value ? 'border-azure bg-azure/10 text-azure' : 'border-cloud text-navy/60 hover:bg-cloud'
                  }`}>
                  {t.label}
                </button>
              ))}
            </div>
            {lessonForm.type === 'VIDEO' && (
              <input value={lessonForm.videoUrl}
                onChange={e => setLessonForm((f: any) => ({ ...f, videoUrl: e.target.value }))}
                placeholder="Video URL (YouTube, Vimeo, R2…)"
                className="w-full rounded-xl border border-cloud bg-white px-3 py-2 text-sm text-navy outline-none focus:border-azure placeholder:text-royal/40" />
            )}
            {lessonForm.type === 'TEXT' && (
              <RichTextEditor
                value={lessonForm.content}
                onChange={html => setLessonForm((f: any) => ({ ...f, content: html }))}
                placeholder="Lesson content…"
                minHeight={120}
                media
              />
            )}
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-1.5 text-xs text-navy cursor-pointer">
                <input type="checkbox" checked={lessonForm.isFree}
                  onChange={e => setLessonForm((f: any) => ({ ...f, isFree: e.target.checked }))}
                  className="rounded" />
                Free preview
              </label>
              <div className="flex gap-2">
                <Button type="submit" size="sm" loading={acting === 'lesson-' + mod.id}>Add Lesson</Button>
                <Button type="button" size="sm" variant="secondary" onClick={() => setAddingLessonTo(null)}>Cancel</Button>
              </div>
            </div>
          </form>
        ) : (
          <button onClick={() => setAddingLessonTo(mod.id)}
            className="flex w-full items-center gap-2 px-4 py-3 text-xs font-semibold text-azure hover:bg-azure/5 transition border-t border-cloud">
            <Icon name="add" size={13} /> Add lesson
          </button>
        )}
      </Card>
    </div>
  );
}

/* ── Page ─────────────────────────────────────────────── */
export default function CourseBuilderPage() {
  const { courseId } = useParams<{ courseId: string }>();
  const [course, setCourse] = useState<Course | null>(null);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState<string | null>(null);
  // The same builder serves admins at /admin/courses/[id]/builder
  const isAdmin = (usePathname() ?? '').startsWith('/admin');
  const [review, setReview] = useState<{ reviewStatus: string; reviewNotes: string | null; reviewedAt: string | null; submittedAt: string | null; checklist: Record<string, string> | null; reviewer: string | null; teacher: string | null } | null>(null);
  const [sendBack, setSendBack] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<{ type: 'module' | 'lesson' | 'review'; moduleId?: string; lessonId?: string } | null>(null);

  // Cover image + short description
  const [shortDesc, setShortDesc] = useState('');
  const [fullDesc, setFullDesc] = useState('');
  const [outcomes, setOutcomes] = useState<string[]>([]);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [savingMeta, setSavingMeta] = useState(false);

  const uploadCover = useCallback(async (file: File) => {
    setUploadingCover(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const r = await api.post('/files/upload?folder=covers', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const url = r.data?.url ?? r.data?.fileUrl ?? r.data;
      await api.patch(`/platform-courses/${courseId}`, { coverUrl: url });
      setCourse(c => c ? { ...c, coverUrl: url } : c);
      notify.success('Cover image updated');
    } catch { notify.error('Upload failed'); }
    finally { setUploadingCover(false); }
  }, [courseId]);

  const { getRootProps: getCoverRootProps, getInputProps: getCoverInputProps, isDragActive: isCoverDrag } = useDropzone({
    accept: { 'image/*': ['.jpg', '.jpeg', '.png', '.webp'] },
    maxSize: 5 * 1024 * 1024,
    multiple: false,
    onDropAccepted: ([file]) => uploadCover(file),
  });

  async function saveMeta() {
    setSavingMeta(true);
    try {
      const clean = outcomes.map(o => o.trim()).filter(Boolean);
      const description = fullDesc.trim();
      await api.patch(`/platform-courses/${courseId}`, { shortDescription: shortDesc || null, description, outcomes: clean });
      setCourse(c => c ? { ...c, shortDescription: shortDesc || null, description, outcomes: clean } : c);
      setOutcomes(clean);
      notify.success('Course details saved');
    } catch { notify.error('Failed to save'); }
    finally { setSavingMeta(false); }
  }

  const [addingModule, setAddingModule] = useState(false);
  const [moduleTitle, setModuleTitle] = useState('');
  const [editModuleId, setEditModuleId] = useState<string | null>(null);
  const [editModuleTitle, setEditModuleTitle] = useState('');

  const [addingLessonTo, setAddingLessonTo] = useState<string | null>(null);
  const [lessonForm, setLessonForm] = useState({ title: '', type: 'VIDEO', videoUrl: '', content: '', isFree: false });
  const [editLesson, setEditLesson] = useState<Lesson | null>(null);

  const moduleSensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

  // Readiness checklist — refetched whenever the course reloads after an edit
  const { checklist, setChecklist } = useCourseChecklist(courseId, course);
  const [applyingTemplate, setApplyingTemplate] = useState(false);

  async function applyTemplate() {
    setApplyingTemplate(true);
    try {
      const { data } = await api.post(`/platform-courses/${courseId}/apply-template`);
      setChecklist(data);
      await load();
      notify.success('Template added — fill in each lesson');
    } catch (err: any) { notify.error(err?.response?.data?.message ?? 'Could not apply the template'); }
    finally { setApplyingTemplate(false); }
  }

  async function load() {
    const r = await api.get(`/platform-courses/${courseId}`);
    setCourse(r.data);
    api.get(`/platform-courses/${courseId}/review-status`).then(x => setReview(x.data || null)).catch(() => setReview(null));
    setShortDesc(r.data.shortDescription ?? '');
    setFullDesc(r.data.description ?? '');
    setOutcomes(r.data.outcomes ?? []);
  }

  useEffect(() => { load().finally(() => setLoading(false)); }, [courseId]);

  async function handleModuleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id || !course) return;
    const oldIdx = course.modules.findIndex(m => m.id === active.id);
    const newIdx = course.modules.findIndex(m => m.id === over.id);
    if (oldIdx === -1 || newIdx === -1) return;
    const reordered = arrayMove(course.modules, oldIdx, newIdx);
    setCourse({ ...course, modules: reordered });
    try {
      await api.post(`/platform-courses/${courseId}/modules/reorder`, {
        orderedIds: reordered.map(m => m.id),
      });
    } catch {
      notify.error('Failed to save module order');
      await load();
    }
  }

  async function handleLessonsReorder(moduleId: string, oldIndex: number, newIndex: number) {
    if (!course) return;
    const modIdx = course.modules.findIndex(m => m.id === moduleId);
    if (modIdx === -1) return;
    const reordered = arrayMove(course.modules[modIdx].lessons, oldIndex, newIndex);
    const newModules = course.modules.map((m, i) => i === modIdx ? { ...m, lessons: reordered } : m);
    setCourse({ ...course, modules: newModules });
    try {
      await api.post(`/platform-courses/${courseId}/modules/${moduleId}/lessons/reorder`, {
        orderedIds: reordered.map(l => l.id),
      });
    } catch {
      notify.error('Failed to save lesson order');
      await load();
    }
  }

  async function addModule(e: React.FormEvent) {
    e.preventDefault(); setActing('module');
    try {
      await api.post(`/platform-courses/${courseId}/modules`, { title: moduleTitle });
      setAddingModule(false); setModuleTitle('');
      notify.success('Module added');
      await load();
    } catch (err: any) { notify.error(err?.response?.data?.message ?? 'Failed'); }
    finally { setActing(null); }
  }

  async function renameModule(moduleId: string) {
    setActing(moduleId);
    try {
      await api.patch(`/platform-courses/${courseId}/modules/${moduleId}`, { title: editModuleTitle });
      setEditModuleId(null); notify.success('Module renamed'); await load();
    } catch (err: any) { notify.error(err?.response?.data?.message ?? 'Failed'); }
    finally { setActing(null); }
  }

  async function deleteModule(moduleId: string) {
    setConfirming({ type: 'module', moduleId });
  }

  async function executeDeleteModule(moduleId: string) {
    setConfirming(null);
    setActing(moduleId);
    try {
      await api.delete(`/platform-courses/${courseId}/modules/${moduleId}`);
      notify.success('Module deleted'); await load();
    } catch (err: any) { notify.error(err?.response?.data?.message ?? 'Failed'); }
    finally { setActing(null); }
  }

  async function addLesson(moduleId: string, e: React.FormEvent) {
    e.preventDefault(); setActing('lesson-' + moduleId);
    try {
      await api.post(`/platform-courses/${courseId}/modules/${moduleId}/lessons`, lessonForm);
      setAddingLessonTo(null);
      setLessonForm({ title: '', type: 'VIDEO', videoUrl: '', content: '', isFree: false });
      notify.success('Lesson added'); await load();
    } catch (err: any) { notify.error(err?.response?.data?.message ?? 'Failed'); }
    finally { setActing(null); }
  }

  async function updateLesson(lesson: Lesson, moduleId: string) {
    const isVideo = editLesson!.type === 'VIDEO';
    let chapters: { startSec: number; title: string }[] | undefined;
    if (isVideo && editLesson!.chaptersText !== undefined) {
      const parsed = parseChapters(editLesson!.chaptersText);
      if ('error' in parsed) { notify.error(`Couldn't read chapter line: "${parsed.error}". Use "2:15 Title".`); return; }
      chapters = parsed.chapters;
    }
    setActing('edit-' + lesson.id);
    try {
      await api.patch(`/platform-courses/${courseId}/modules/${moduleId}/lessons/${lesson.id}`, {
        title: editLesson!.title, videoUrl: editLesson!.videoUrl, videoUrlLow: editLesson!.videoUrlLow ?? null,
        content: editLesson!.content, isFree: editLesson!.isFree,
        ...(chapters !== undefined && { chapters }),
        ...(isVideo && { transcript: editLesson!.transcript?.trim() || null }),
      });
      setEditLesson(null); notify.success('Lesson saved'); await load();
    } catch (err: any) { notify.error(err?.response?.data?.message ?? 'Failed'); }
    finally { setActing(null); }
  }

  async function deleteLesson(moduleId: string, lessonId: string) {
    setConfirming({ type: 'lesson', moduleId, lessonId });
  }

  async function executeDeleteLesson(moduleId: string, lessonId: string) {
    setConfirming(null);
    setActing('del-' + lessonId);
    try {
      await api.delete(`/platform-courses/${courseId}/modules/${moduleId}/lessons/${lessonId}`);
      notify.success('Lesson deleted'); await load();
    } catch (err: any) { notify.error(err?.response?.data?.message ?? 'Failed'); }
    finally { setActing(null); }
  }

  async function submitForReview() {
    setConfirming({ type: 'review' });
  }

  async function executeSubmitForReview() {
    setConfirming(null);
    setActing('review');
    try {
      await api.post(`/platform-courses/${courseId}/submit`);
      notify.success('Course submitted for review');
      await load();
    } catch (err: any) { notify.error(err?.response?.data?.message ?? 'Failed'); }
    finally { setActing(null); }
  }

  if (loading || !course) return (
    <div className="flex flex-col min-h-full">
      <SkeletonTopbar />
      <div className="flex-1 flex">
        <div className="w-72 border-r border-cloud bg-white p-4 space-y-2 hidden lg:flex lg:flex-col">
          {[0,1,2,3].map(i => <div key={i} className="h-10 rounded-xl bg-cloud animate-pulse" />)}
        </div>
        <div className="flex-1 p-6 space-y-4">
          <div className="h-40 rounded-2xl bg-cloud animate-pulse" />
          <div className="h-64 rounded-2xl bg-cloud animate-pulse" />
        </div>
      </div>
    </div>
  );
  const totalLessons = course.modules.reduce((a, m) => a + m.lessons.length, 0);

  const STATUS: Record<string, string> = { DRAFT: 'Draft', PENDING_REVIEW: 'In review', PUBLISHED: 'Published', ARCHIVED: 'Archived' };
  const base = isAdmin ? `/admin/courses/${courseId}` : `/teacher/courses/${courseId}`;
  const tabs: [string, string | null][] = [
    ['Content', null],
    ['Quizzes', isAdmin ? null : `/teacher/quiz-builder/${courseId}`],
    ['Pricing', isAdmin ? '/admin/courses/manage' : `/teacher/courses/${courseId}/pricing`],
    ['Discussion', isAdmin ? null : `/teacher/courses/${courseId}/discussion`],
  ];
  const notesFromReviewer = review?.reviewNotes && (review.reviewStatus === 'REJECTED' || course.status === 'DRAFT');

  async function adminAction(kind: 'publish' | 'reject') {
    setActing(kind);
    try {
      if (kind === 'publish') await api.post(`/platform-courses/${courseId}/publish`);
      else await api.post(`/platform-courses/${courseId}/reject`, { notes: sendBack ?? '' });
      notify.success(kind === 'publish' ? 'Course published' : 'Sent back to the teacher');
      setSendBack(null);
      await load();
    } catch (err: any) { notify.error(err?.response?.data?.message ?? 'That didn’t work'); }
    finally { setActing(null); }
  }

  return (
    <>
    <div className="flex flex-col min-h-full">
      <Topbar
        backHref={isAdmin ? '/admin/courses/manage' : '/teacher/courses'}
        backLabel={isAdmin ? 'Courses' : 'My courses'}
        title={course.title}
        subtitle={[STATUS[course.status] ?? course.status, course.programme?.shortName, course.subject?.name, `${course.modules.length} module${course.modules.length === 1 ? '' : 's'} · ${totalLessons} lesson${totalLessons === 1 ? '' : 's'}`].filter(Boolean).join(' · ')}
        actions={<>
          {!isAdmin && course.status === 'DRAFT' && (
            <Button size="sm" loading={acting === 'review'} disabled={checklist?.readyToSubmit === false} onClick={submitForReview}
              title={checklist?.readyToSubmit === false ? 'Finish the required items in “Ready to submit?” first' : undefined}>
              Submit for review
            </Button>
          )}
          {!isAdmin && course.status === 'PENDING_REVIEW' && <span className="text-[13px] font-semibold text-muted">Waiting for review</span>}
        </>}
      />
      <div role="tablist" aria-label="Course" className="flex gap-1 border-b border-line bg-white px-4 lg:px-7">
        {tabs.map(([l, href]) => href === null && l !== 'Content' ? null : href ? (
          <Link key={l} href={href} role="tab" aria-selected={false} className="-mb-px inline-flex h-12 items-center border-b-2 border-transparent px-3 text-[13.5px] font-medium text-muted hover:text-navy">{l}</Link>
        ) : (
          <span key={l} role="tab" aria-selected className="-mb-px inline-flex h-12 items-center border-b-2 border-azure-strong px-3 text-[13.5px] font-semibold text-navy">{l}</span>
        ))}
      </div>

      {isAdmin && (
        <div className="mx-4 mt-4 flex flex-wrap items-center gap-3 rounded-lg border border-azure bg-accent-soft px-4 py-3 text-[13.5px] text-ink2 lg:mx-7">
          <span className="min-w-0 flex-1">
            <strong className="text-navy">Admin view.</strong>{' '}
            {[review?.teacher && `Teacher: ${review.teacher}`,
              review?.reviewer ? `Reviewer: ${review.reviewer}${review.reviewStatus !== 'PENDING' && review.reviewedAt ? ` (${review.reviewStatus === 'APPROVED' ? 'approved' : 'asked for changes'} ${new Date(review.reviewedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })})` : review.reviewStatus === 'PENDING' ? ' (reviewing)' : ''}` : 'No reviewer assigned',
              `Status: ${STATUS[course.status] ?? course.status}`].filter(Boolean).join(' · ')}
          </span>
          {course.status === 'PENDING_REVIEW' && <>
            <Button size="sm" variant="secondary" onClick={() => setSendBack('')}>Send back</Button>
            <Button size="sm" loading={acting === 'publish'} onClick={() => adminAction('publish')}>Publish</Button>
          </>}
          <Link href={base} className="text-[13px] font-semibold text-azure-strong hover:underline">Course settings</Link>
        </div>
      )}

      <div className="flex flex-wrap items-start gap-5 p-4 lg:px-7 lg:py-6">
        <div className="min-w-0 flex-[999_1_560px] space-y-4">
          {course.modules.length === 0 && (
            <div className="rounded-2xl border-2 border-dashed border-azure/40 bg-azure/5 p-5 flex flex-col sm:flex-row sm:items-center gap-3">
              <div className="flex-1">
                <p className="text-sm font-bold text-navy">Start from the CareerPath course template</p>
                <p className="text-xs text-royal/60 mt-0.5">
                  Adds 3 modules — Introduction (with a starting-level quiz), Core content (with a module check) and Exam practice (with a practice test).
                  You fill in the videos, text and questions.
                </p>
              </div>
              <Button size="sm" loading={applyingTemplate} onClick={applyTemplate}>Use template</Button>
            </div>
          )}
  
          <DndContext sensors={moduleSensors} collisionDetection={closestCenter} onDragEnd={handleModuleDragEnd}>
            <SortableContext items={course.modules.map(m => m.id)} strategy={verticalListSortingStrategy}>
              <div className="space-y-4">
                {course.modules.map((mod, modIdx) => (
                  <SortableModule key={mod.id}
                    mod={mod} modIdx={modIdx} acting={acting} courseId={courseId}
                    editModuleId={editModuleId} editModuleTitle={editModuleTitle}
                    setEditModuleId={setEditModuleId} setEditModuleTitle={setEditModuleTitle}
                    editLesson={editLesson} setEditLesson={setEditLesson}
                    addingLessonTo={addingLessonTo} setAddingLessonTo={setAddingLessonTo}
                    lessonForm={lessonForm} setLessonForm={setLessonForm}
                    onRename={renameModule} onDelete={deleteModule}
                    onAddLesson={addLesson} onUpdateLesson={updateLesson} onDeleteLesson={deleteLesson}
                    onLessonsReorder={handleLessonsReorder}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>
  
          {addingModule ? (
            <form onSubmit={addModule}>
              <div className="flex items-center gap-2 rounded-2xl border-2 border-azure bg-white px-4 py-3">
                <input value={moduleTitle} onChange={e => setModuleTitle(e.target.value)}
                  placeholder="Module title e.g. Introduction to Electricity" required autoFocus
                  className="flex-1 bg-transparent text-sm font-semibold text-navy outline-none placeholder:text-royal/40" />
                <Button type="submit" size="sm" loading={acting === 'module'}>Add</Button>
                <Button type="button" size="sm" variant="secondary" onClick={() => setAddingModule(false)}>Cancel</Button>
              </div>
            </form>
          ) : (
            <button onClick={() => setAddingModule(true)}
              className="flex w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-cloud py-4 text-sm font-semibold text-royal/50 hover:border-azure hover:text-azure transition">
              <Icon name="add" size={16} /> Add module
            </button>
          )}
        </div>

        <aside className="min-w-0 flex-[1_1_320px] space-y-4">
          {course.status === 'DRAFT' && <CourseChecklistPanel checklist={checklist} />}
          {notesFromReviewer && (
            <section className="space-y-1.5 rounded-lg border border-azure bg-white p-4">
              <h3 className="text-[15px] font-semibold text-navy">Reviewer notes</h3>
              <p className="whitespace-pre-wrap text-[13px] text-ink2">“{review!.reviewNotes}”</p>
              <p className="text-xs text-muted">{review!.reviewer ?? 'Reviewer'}{review!.reviewedAt ? ` · ${new Date(review!.reviewedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}` : ''}</p>
              {review!.checklist && Object.entries(review!.checklist).some(([, v]) => v === 'fix') && (
                <p className="text-xs text-navy">To fix: {Object.entries(review!.checklist).filter(([, v]) => v === 'fix').map(([k]) => ({ accuracy: 'content accuracy', syllabus: 'syllabus match', media: 'video and audio', quizzes: 'quizzes', preview: 'free preview' } as Record<string, string>)[k] ?? k).join(', ')}</p>
              )}
            </section>
          )}
          {/* Course meta — cover image + short description */}
          <Card padding="md">
            <p className="text-[10px] font-bold uppercase tracking-widest text-azure mb-4">Course Details</p>
            <div className="grid grid-cols-1 gap-5">
              {/* Cover image */}
              <div>
                <p className="text-xs font-semibold text-navy mb-2">Cover Image</p>
                <div
                  {...(getCoverRootProps() as React.HTMLAttributes<HTMLDivElement>)}
                  className={`relative flex flex-col items-center justify-center rounded-2xl border-2 border-dashed cursor-pointer transition overflow-hidden
                    ${isCoverDrag ? 'border-azure bg-azure/10' : 'border-cloud hover:border-azure hover:bg-azure/5'}
                    ${uploadingCover ? 'opacity-60 pointer-events-none' : ''}`}
                  style={{ minHeight: 140 }}
                >
                  <input {...getCoverInputProps()} />
                  {course.coverUrl ? (
                    <>
                      <img src={course.coverUrl} alt="" className="absolute inset-0 h-full w-full rounded-xl object-cover" />
                      <div className="absolute inset-0 bg-navy/40 flex items-center justify-center opacity-0 hover:opacity-100 transition rounded-xl">
                        <p className="text-xs font-semibold text-white">Click or drag to replace</p>
                      </div>
                    </>
                  ) : (
                    <div className="flex flex-col items-center gap-2 py-6 text-center px-4">
                      <div className="flex h-10 w-10 items-center justify-center rounded-full bg-cloud">
                        <Icon name="image" size={18} className="text-azure" />
                      </div>
                      <p className="text-xs font-semibold text-navy">
                        {uploadingCover ? 'Uploading…' : 'Drop image or click to upload'}
                      </p>
                      <p className="text-[10px] text-royal/40">JPG, PNG, WEBP · max 5 MB</p>
                    </div>
                  )}
                </div>
              </div>
  
              {/* Short description */}
              <div className="flex flex-col gap-3">
                <div>
                  <p className="text-xs font-semibold text-navy mb-2">Short Description</p>
                  <textarea
                    value={shortDesc}
                    onChange={e => setShortDesc(e.target.value)}
                    rows={4}
                    maxLength={200}
                    placeholder="One or two sentences shown on course cards…"
                    className="w-full rounded-xl border border-cloud bg-white px-3 py-2 text-sm text-navy outline-none focus:border-azure placeholder:text-royal/40 resize-none"
                  />
                  <p className="text-[10px] text-royal/30 text-right">{shortDesc.length}/200</p>
                </div>
                <div>
                  <p className="text-xs font-semibold text-navy">Description</p>
                  <p className="mb-2 text-[11px] text-muted">The full text on the course page: what the course covers, who it’s for, how it’s organised. Line breaks are kept.</p>
                  <textarea
                    value={fullDesc}
                    onChange={e => setFullDesc(e.target.value)}
                    rows={8}
                    maxLength={5000}
                    placeholder="What this course covers, who it’s for, and how it’s organised…"
                    className="w-full resize-y rounded-xl border border-cloud bg-white px-3 py-2 text-sm leading-relaxed text-navy outline-none placeholder:text-royal/40 focus:border-azure"
                  />
                  <div className="flex justify-between gap-3 text-[10px]">
                    <span className="text-muted">{course.source === 'WORDPRESS' ? 'Came from careerpathafrica.com. Your edit stays; the WordPress check only proposes a change if the website’s text changes again.' : ''}</span>
                    <span className="flex-shrink-0 text-royal/30">{fullDesc.length}/5000</span>
                  </div>
                </div>
                <div>
                  <p className="text-xs font-semibold text-navy">What students will be able to do</p>
                  <p className="mb-2 text-[11px] text-muted">Up to 8 short lines, shown on the course page. For example: “Simplify and rationalise surds”.</p>
                  <div className="space-y-1.5">
                    {outcomes.map((o, i) => (
                      <div key={i} className="flex gap-2">
                        <input value={o} maxLength={160} onChange={e => setOutcomes(list => list.map((x, j) => j === i ? e.target.value : x))}
                          placeholder={`Outcome ${i + 1}`} className="input-base h-9 flex-1" />
                        <button type="button" onClick={() => setOutcomes(list => list.filter((_, j) => j !== i))} className="text-[12px] font-semibold text-muted hover:text-error">Remove</button>
                      </div>
                    ))}
                    {outcomes.length < 8 && (
                      <button type="button" onClick={() => setOutcomes(list => [...list, ''])} className="text-[12.5px] font-semibold text-azure-strong hover:underline">Add an outcome</button>
                    )}
                  </div>
                </div>
                <Button size="sm" loading={savingMeta} onClick={saveMeta} className="self-start">
                  Save Details
                </Button>
              </div>
            </div>
          </Card>
        </aside>
      </div>
    </div>

    {sendBack !== null && (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy/30 px-4">
        <div className="w-full max-w-md rounded-lg bg-white p-6 shadow-card-lg">
          <p className="text-base font-bold text-navy">Send back to the teacher</p>
          <textarea rows={4} autoFocus value={sendBack} onChange={e => setSendBack(e.target.value)} placeholder="What should they change?"
            className="mt-3 w-full resize-none rounded-md border border-line px-3 py-2 text-sm text-navy outline-none focus:border-azure" />
          <div className="mt-4 flex justify-end gap-2">
            <Button size="sm" variant="secondary" onClick={() => setSendBack(null)}>Cancel</Button>
            <Button size="sm" loading={acting === 'reject'} disabled={!sendBack.trim()} onClick={() => adminAction('reject')}>Send back</Button>
          </div>
        </div>
      </div>
    )}

    {/* Inline confirm dialog */}
    {confirming && (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy/50 px-4">
        <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
          <p className="text-sm font-bold text-navy mb-1">
            {confirming.type === 'module' ? 'Delete this module?' :
             confirming.type === 'lesson' ? 'Delete this lesson?' :
             'Submit for review?'}
          </p>
          <p className="text-xs text-royal/60 mb-5">
            {confirming.type === 'module'
              ? 'This permanently deletes the module and all its lessons, with students’ progress on them. Quiz questions students have answered stay in the question bank, so past scores keep them.'
              : confirming.type === 'lesson'
              ? 'This permanently removes the lesson and students’ progress on it. If it’s a quiz, questions students have answered stay in the question bank, so past scores keep them.'
              : 'Once submitted, the course will be locked for editing until the review is complete.'}
          </p>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => {
              if (confirming.type === 'module' && confirming.moduleId) executeDeleteModule(confirming.moduleId);
              else if (confirming.type === 'lesson' && confirming.moduleId && confirming.lessonId) executeDeleteLesson(confirming.moduleId, confirming.lessonId);
              else if (confirming.type === 'review') executeSubmitForReview();
            }}>
              {confirming.type === 'review' ? 'Submit' : 'Delete'}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setConfirming(null)}>Cancel</Button>
          </div>
        </div>
      </div>
    )}
    </>
  );
}
