'use client';
import { useEffect, useRef, useState } from 'react';
import { useParams, usePathname } from 'next/navigation';
import { notify } from '@/lib/notify';
import { Topbar } from '@/components/layout/Topbar';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Icon } from '@/components/ui/Icon';
import { SkeletonTopbar } from '@/components/ui/Skeleton';
import api from '@/lib/api';
import { uploadImage } from '@/lib/upload-image';

/** An answer choice: words, a picture, or both */
interface Option { id: string; text: string; imageUrl?: string }
type QType = 'MCQ' | 'SHORT_ANSWER' | 'WRITTEN' | 'STRUCTURED';
/** A structured question's part: its own question, marks and marking scheme */
interface Part { label: string; text: string; marks: number; markScheme: string }
interface Question {
  id: string; questionText: string; type: QType | string;
  options: Option[] | null; correctAnswer: string; explanation: string | null;
  sortOrder: number; videoAtSec?: number | null; points?: number; imageUrl?: string | null; imageAlt?: string | null; wpQuestionId?: number | null; parts?: Part[] | null;
}
interface QuizConfig {
  passMark: number | null; timeLimitSecs: number | null;
  maxAttempts: number; shuffleQuestions: boolean; title: string;
  /** QUIZ = graded quiz; VIDEO/TEXT = practice questions under the lesson */
  type: string;
}
/** What the save sends to the API, for a new question or an edited one */
interface QuestionBody { questionText: string; type: QType; options: Option[] | null; correctAnswer: string; explanation: string | null; points: number; videoAtSec?: number | null; parts?: Part[]; imageUrl: string | null; imageAlt: string | null }

const LETTERS = 'abcdefgh';
const TYPE_LABEL: Record<string, string> = { MCQ: 'Multiple choice', SHORT_ANSWER: 'Short answer', WRITTEN: 'Written', STRUCTURED: 'Structured' };
const EDITABLE = new Set<string>(['MCQ', 'SHORT_ANSWER', 'WRITTEN', 'STRUCTURED']);
const HAND_MARKED = new Set<string>(['WRITTEN', 'STRUCTURED']);
const partLabel = (i: number) => `(${String.fromCharCode(97 + i)})`;

function fmtAt(s: number) { return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
/** "2:15" or "135" → seconds; '' → null; anything else → NaN */
function parseAt(v: string): number | null {
  const t = v.trim();
  if (!t) return null;
  const m = t.match(/^(?:(\d+):)?(\d+):(\d{2})$|^(\d+)$/);
  if (!m) return NaN;
  if (m[4] !== undefined) return +m[4];
  return (+(m[1] ?? 0)) * 3600 + +m[2] * 60 + +m[3];
}

export default function QuizBuilderPage() {
  const { courseId, lessonId } = useParams<{ courseId: string; lessonId: string }>();
  // Admins reach this page at /admin/courses/…: links stay in their area
  const area = (usePathname() ?? '').startsWith('/admin') ? '/admin/courses' : '/teacher/courses';
  const [questions, setQuestions] = useState<Question[]>([]);
  const [config,    setConfig]    = useState<QuizConfig | null>(null);
  const [loading,   setLoading]   = useState(true);
  const [editId,      setEditId]      = useState<string | null>(null);
  const [showAdd,     setShowAdd]     = useState(false);
  const [confirmDel,  setConfirmDel]  = useState<string | null>(null); // questionId to delete

  // Config form state
  const [cfgPassMark,   setCfgPassMark]   = useState('');
  const [cfgTimeLimit,  setCfgTimeLimit]  = useState('');
  const [cfgMaxAttempts,setCfgMaxAttempts]= useState('0');
  const [cfgShuffle,    setCfgShuffle]    = useState(false);
  const [savingCfg,     setSavingCfg]     = useState(false);

  const [generating, setGenerating] = useState(false);
  const [genMsg,     setGenMsg]     = useState('');

  async function generateWithAI() {
    setGenerating(true); setGenMsg('');
    try {
      const { data } = await api.post(`/ai/generate-quiz/${lessonId}`, { count: 5 });
      await load();
      setGenMsg(`Added ${data.generated} draft question${data.generated === 1 ? '' : 's'} from your lesson. Check each one and fix or delete anything that isn't right.`);
    } catch (err: any) {
      setGenMsg(err?.response?.data?.message ?? 'Could not generate questions. Please try again.');
    } finally { setGenerating(false); }
  }

  async function load() {
    const [qRes, lRes] = await Promise.all([
      api.get(`/platform-courses/${courseId}/lessons/${lessonId}/questions`),
      api.get(`/platform-courses/${courseId}`),
    ]);
    setQuestions(qRes.data ?? []);
    // Find this lesson in the course
    const course = lRes.data;
    const lesson = course.modules?.flatMap((m: any) => m.lessons)?.find((l: any) => l.id === lessonId);
    if (lesson) {
      setConfig({ passMark: lesson.passMark, timeLimitSecs: lesson.timeLimitSecs, maxAttempts: lesson.maxAttempts, shuffleQuestions: lesson.shuffleQuestions, title: lesson.title, type: lesson.type });
      setCfgPassMark(lesson.passMark != null ? String(lesson.passMark) : '');
      setCfgTimeLimit(lesson.timeLimitSecs != null ? String(Math.round(lesson.timeLimitSecs / 60)) : '');
      setCfgMaxAttempts(String(lesson.maxAttempts ?? 0));
      setCfgShuffle(lesson.shuffleQuestions ?? false);
    }
  }

  useEffect(() => {
    load().catch(() => notify.error('Failed to load')).finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courseId, lessonId]);

  async function saveConfig() {
    setSavingCfg(true);
    try {
      await api.patch(`/platform-courses/${courseId}/lessons/${lessonId}/quiz-config`, {
        passMark:        cfgPassMark ? parseInt(cfgPassMark) : null,
        timeLimitSecs:   cfgTimeLimit ? parseInt(cfgTimeLimit) * 60 : null,
        maxAttempts:     parseInt(cfgMaxAttempts) || 0,
        shuffleQuestions: cfgShuffle,
      });
      notify.success('Quiz settings saved');
      await load();
    } catch (err: any) { notify.error(err?.response?.data?.message ?? 'Failed'); }
    finally { setSavingCfg(false); }
  }

  async function addQuestion(body: QuestionBody) {
    await api.post(`/platform-courses/${courseId}/lessons/${lessonId}/questions`, body);
    notify.success('Question added');
    setShowAdd(false);
    await load();
  }

  async function saveQuestion(id: string, body: QuestionBody) {
    await api.patch(`/platform-courses/${courseId}/lessons/${lessonId}/questions/${id}`, body);
    notify.success('Question saved');
    setEditId(null);
    await load();
  }

  async function executeDeleteQuestion(id: string) {
    setConfirmDel(null);
    try {
      await api.delete(`/platform-courses/${courseId}/lessons/${lessonId}/questions/${id}`);
      notify.success('Question deleted');
      setQuestions(prev => prev.filter(q => q.id !== id));
    } catch (err: any) { notify.error(err?.response?.data?.message ?? 'Failed'); }
  }

  if (loading || !config) return (
    <div className="flex flex-col min-h-full bg-surface">
      <SkeletonTopbar />
      <div className="flex-1 p-6 max-w-3xl mx-auto w-full space-y-4">
        <div className="h-24 rounded-2xl bg-cloud animate-pulse" />
        {[0,1,2].map(i => <div key={i} className="h-16 rounded-xl bg-cloud animate-pulse" />)}
      </div>
    </div>
  );

  const isPractice = config.type !== 'QUIZ';
  const autoCount = questions.filter(q => q.type === 'MCQ' || q.type === 'SHORT_ANSWER').length;
  const writtenCount = questions.filter(q => HAND_MARKED.has(q.type)).length;
  const imported = questions.some(q => q.wpQuestionId != null);

  return (
    <>
    <div className="flex flex-col min-h-full bg-surface">
      <Topbar
        title={`${isPractice ? 'Practice' : 'Quiz'}: ${config.title}`}
        subtitle={`${questions.length} question${questions.length !== 1 ? 's' : ''}`}
        backHref={`${area}/${courseId}/builder`}
        backLabel="Builder"
      />

      <div className="flex-1 p-6 max-w-3xl w-full mx-auto space-y-6">

        {isPractice && (
          <Card padding="md">
            <p className="text-sm font-bold text-navy">Practice questions</p>
            <p className="text-xs text-royal/60 mt-1 leading-relaxed">
              Shown under this lesson. Students answer, see the worked solution instantly, and can retry as often as they like.
              Practice never affects quiz scores or certificates. Aim for 3–5 multiple-choice questions
              {config.type === 'VIDEO' ? ', and add the video moment that explains each one.' : '.'}
            </p>
          </Card>
        )}

        {imported && (
          <p className="rounded-xl border border-cloud bg-white px-4 py-3 text-xs leading-relaxed text-royal/70">
            These questions came from the WordPress site. Edit them here as you like. If the course is imported again later, the import stops and lists what you changed, so your edits aren’t overwritten without asking.
          </p>
        )}

        {/* Quiz Config */}
        {!isPractice && <Card padding="md">
          <p className="text-[10px] font-bold uppercase tracking-widest text-azure mb-4">Quiz Settings</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
            <div className="space-y-1">
              <label className="text-[10px] font-semibold text-royal/50 uppercase tracking-wider">Pass mark (%)</label>
              <input type="number" min="0" max="100" value={cfgPassMark}
                onChange={e => setCfgPassMark(e.target.value)} placeholder="e.g. 70"
                className="w-full rounded-lg border border-cloud px-3 py-2 text-sm text-navy focus:outline-none focus:border-azure" />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-semibold text-royal/50 uppercase tracking-wider">Time limit (mins)</label>
              <input type="number" min="0" value={cfgTimeLimit}
                onChange={e => setCfgTimeLimit(e.target.value)} placeholder="none"
                className="w-full rounded-lg border border-cloud px-3 py-2 text-sm text-navy focus:outline-none focus:border-azure" />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-semibold text-royal/50 uppercase tracking-wider">Max attempts</label>
              <input type="number" min="0" value={cfgMaxAttempts}
                onChange={e => setCfgMaxAttempts(e.target.value)} placeholder="0 = unlimited"
                className="w-full rounded-lg border border-cloud px-3 py-2 text-sm text-navy focus:outline-none focus:border-azure" />
            </div>
            <div className="space-y-1 flex flex-col justify-end">
              <label className="flex items-center gap-2 text-xs text-navy cursor-pointer pb-2">
                <button type="button" onClick={() => setCfgShuffle(v => !v)}
                  className={`relative inline-flex h-5 w-9 flex-shrink-0 rounded-full border-2 border-transparent transition-colors ${cfgShuffle ? 'bg-azure' : 'bg-cloud'}`}>
                  <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${cfgShuffle ? 'translate-x-4' : 'translate-x-0'}`} />
                </button>
                Shuffle
              </label>
            </div>
          </div>
          <Button size="sm" loading={savingCfg} onClick={saveConfig}>Save settings</Button>
        </Card>}

        {/* Stats */}
        <div className="grid grid-cols-3 gap-3">
          {[
            { label: 'Total questions', value: questions.length },
            { label: 'Marked automatically', value: autoCount },
            { label: 'Marked by the teacher', value: writtenCount },
          ].map(s => (
            <div key={s.label} className="bg-white rounded-xl border border-cloud px-4 py-3 text-center">
              <p className="text-2xl font-black text-navy">{s.value}</p>
              <p className="text-[10px] text-royal/50 mt-0.5 uppercase tracking-wider">{s.label}</p>
            </div>
          ))}
        </div>

        {/* Question list */}
        {questions.length > 0 && (
          <div className="space-y-3">
            <p className="text-[10px] font-bold uppercase tracking-widest text-azure">Questions</p>
            {questions.map((q, idx) => editId === q.id ? (
              <Card key={q.id} padding="md" className="border-azure border">
                <p className="text-[10px] font-bold uppercase tracking-widest text-azure mb-4">Edit question {idx + 1}</p>
                <QuestionForm initial={q} isPractice={isPractice} lessonType={config.type} saveLabel="Save question"
                  onSave={body => saveQuestion(q.id, body)} onCancel={() => setEditId(null)} />
              </Card>
            ) : (
              <Card key={q.id} padding="md">
                <div className="flex items-start gap-3">
                  <span className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-lg bg-azure/10 text-[11px] font-black text-azure">{idx + 1}</span>
                  <div className="flex-1 min-w-0 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <p className="whitespace-pre-line text-sm font-semibold text-navy">{q.questionText}</p>
                      <div className="flex items-center gap-1.5 flex-shrink-0">
                        <span className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${HAND_MARKED.has(q.type) ? 'bg-amber-100 text-amber-700' : 'bg-azure/10 text-azure'}`}>
                          {TYPE_LABEL[q.type] ?? q.type}
                        </span>
                        {(q.points ?? 1) > 1 && <span className="text-[10px] font-semibold text-royal/50">{q.points} marks</span>}
                        {EDITABLE.has(q.type) && (
                          <button onClick={() => { setEditId(q.id); setShowAdd(false); }} aria-label={`Edit question ${idx + 1}`}
                            className="rounded-lg p-1 text-royal/40 hover:text-azure transition">
                            <Icon name="edit" size={12} />
                          </button>
                        )}
                        <button onClick={() => setConfirmDel(q.id)} aria-label={`Delete question ${idx + 1}`}
                          className="rounded-lg p-1 text-royal/30 hover:text-red-500 transition">
                          <Icon name="trash" size={12} />
                        </button>
                      </div>
                    </div>
                    {q.imageUrl && <img src={q.imageUrl} alt={q.imageAlt ?? 'Diagram for this question'} className="max-h-48 max-w-full rounded-lg border border-cloud bg-white object-contain" />}
                    {q.type === 'MCQ' && q.options && (
                      <div className="grid grid-cols-2 gap-1.5">
                        {(q.options as Option[]).map(opt => (
                          <div key={opt.id}
                            className={`rounded-lg border px-3 py-1.5 text-xs ${opt.id === q.correctAnswer ? 'border-emerald-500/60 bg-emerald-500/10 text-emerald-600 font-semibold' : 'border-cloud text-navy/70'}`}>
                            <span className="font-bold uppercase mr-1.5">{opt.id}.</span>{opt.text}
                            {opt.id === q.correctAnswer && <span className="ml-1 text-emerald-600">✓</span>}
                            {opt.imageUrl && <img src={opt.imageUrl} alt={opt.text || `Answer ${opt.id.toUpperCase()}`} className="mt-1.5 max-h-24 max-w-full rounded-md border border-cloud bg-white object-contain" />}
                          </div>
                        ))}
                      </div>
                    )}
                    {q.type === 'SHORT_ANSWER' && q.correctAnswer && (
                      <p className="text-xs text-emerald-600 font-semibold">Expected answer: {q.correctAnswer}</p>
                    )}
                    {q.type === 'STRUCTURED' && q.parts && (
                      <div className="space-y-1.5">
                        {q.parts.map((p, i) => (
                          <div key={i} className="rounded-lg border border-cloud px-3 py-2 text-xs">
                            <p className="text-navy"><b className="mr-1">{p.label}</b>{p.text} <span className="text-royal/50">[{p.marks} mark{p.marks === 1 ? '' : 's'}]</span></p>
                            <p className="mt-1 text-royal/60"><b>Marking scheme:</b> {p.markScheme}</p>
                          </div>
                        ))}
                      </div>
                    )}
                    {q.type === 'WRITTEN' && q.correctAnswer && (
                      <p className="text-xs text-royal/60">Model answer for the teacher: {q.correctAnswer}</p>
                    )}
                    {q.explanation && (
                      <p className="text-[11px] text-royal/50 italic">💡 {q.explanation}</p>
                    )}
                    {q.videoAtSec != null && (
                      <p className="text-[11px] text-azure font-semibold">▶ Explained at {fmtAt(q.videoAtSec)}</p>
                    )}
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}

        {/* Add question */}
        {showAdd ? (
          <Card padding="md" className="border-azure border">
            <p className="text-[10px] font-bold uppercase tracking-widest text-azure mb-4">Add Question</p>
            <QuestionForm initial={null} isPractice={isPractice} lessonType={config.type} saveLabel="Add question"
              onSave={addQuestion} onCancel={() => setShowAdd(false)} />
          </Card>
        ) : (
          <div className="space-y-2">
            <div className="grid gap-2 sm:grid-cols-2">
              <button onClick={() => { setShowAdd(true); setEditId(null); }}
                className="flex items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-cloud py-5 text-sm font-semibold text-royal/50 hover:border-azure hover:text-azure transition">
                <Icon name="add" size={16} /> Add question
              </button>
              <button onClick={generateWithAI} disabled={generating}
                className="flex items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-cloud py-5 text-sm font-semibold text-royal/50 hover:border-azure hover:text-azure transition disabled:opacity-60">
                <Icon name="sparkles" size={16} /> {generating ? 'Writing questions…' : 'Draft 5 questions with AI'}
              </button>
            </div>
            {genMsg && <p className="text-xs text-royal/60 px-1">{genMsg}</p>}
          </div>
        )}

      </div>
    </div>

    {/* Confirm delete dialog */}
    {confirmDel && (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy/50 px-4">
        <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
          <p className="text-sm font-bold text-navy mb-1">Delete this question?</p>
          <p className="text-xs text-royal/60 mb-5">This question will be permanently removed{isPractice ? ' from the practice set' : ' from the quiz'}.</p>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => executeDeleteQuestion(confirmDel)}>Delete</Button>
            <Button size="sm" variant="secondary" onClick={() => setConfirmDel(null)}>Cancel</Button>
          </div>
        </div>
      </div>
    )}
    </>
  );
}

const field = 'w-full rounded-lg border border-cloud px-3 py-2 text-sm text-navy focus:outline-none focus:border-azure placeholder:text-royal/30';
const small = 'text-[10px] font-semibold text-royal/50 uppercase tracking-wider block mb-1';

/** One question's form, for adding a new one or editing one (imported questions included) */
function QuestionForm({ initial, isPractice, lessonType, saveLabel, onSave, onCancel }: {
  initial: Question | null; isPractice: boolean; lessonType: string; saveLabel: string;
  onSave: (body: QuestionBody) => Promise<void>; onCancel: () => void;
}) {
  const startOptions = initial?.type === 'MCQ' && initial.options?.length
    ? initial.options.map(o => ({ id: o.id, text: o.text ?? '', ...(o.imageUrl && { imageUrl: o.imageUrl }) }))
    : LETTERS.slice(0, 4).split('').map(id => ({ id, text: '' }));
  const [type, setType] = useState<QType>(isPractice ? 'MCQ' : ((initial && EDITABLE.has(initial.type) ? initial.type : 'MCQ') as QType));
  const [text, setText] = useState(initial?.questionText ?? '');
  const [options, setOptions] = useState<Option[]>(startOptions);
  const [correct, setCorrect] = useState(initial?.type === 'MCQ' ? initial.correctAnswer : 'a');
  const [answer, setAnswer] = useState(initial && initial.type !== 'MCQ' ? initial.correctAnswer ?? '' : '');
  const [explanation, setExplanation] = useState(initial?.explanation ?? '');
  const [points, setPoints] = useState(String(initial?.points ?? 1));
  const [at, setAt] = useState(initial?.videoAtSec != null ? fmtAt(initial.videoAtSec) : '');
  const [parts, setParts] = useState<Part[]>(initial?.type === 'STRUCTURED' && initial.parts?.length ? initial.parts.map(p => ({ ...p })) : [{ label: '(a)', text: '', marks: 2, markScheme: '' }, { label: '(b)', text: '', marks: 2, markScheme: '' }]);
  const putPart = (i: number, patch: Partial<Part>) => setParts(cur => cur.map((p, n) => (n === i ? { ...p, ...patch } : p)));
  const [image, setImage] = useState<string | null>(initial?.imageUrl ?? null);
  const [imageAlt, setImageAlt] = useState(initial?.imageAlt ?? '');
  const [saving, setSaving] = useState(false);

  // Letters stay a, b, c… in order, so removing one re-letters the rest and keeps the right answer on its choice
  function removeOption(id: string) {
    const kept = options.filter(o => o.id !== id);
    const relettered = kept.map((o, i) => ({ ...o, id: LETTERS[i] }));
    const oldIndex = kept.findIndex(o => o.id === correct);
    setOptions(relettered);
    setCorrect(oldIndex >= 0 ? LETTERS[oldIndex] : 'a');
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const videoAtSec = lessonType === 'VIDEO' ? parseAt(at) : null;
    if (Number.isNaN(videoAtSec)) { notify.error('Use mm:ss for the video moment, e.g. 2:15'); return; }
    // A choice counts when it has words or a picture
    const filled = options.filter(o => o.text.trim() || o.imageUrl);
    if (type === 'MCQ') {
      if (filled.length < 2) { notify.error('Give at least two answers'); return; }
      if (!filled.some(o => o.id === correct)) { notify.error('Mark the right answer (it can’t be an empty one)'); return; }
    }
    if (type === 'SHORT_ANSWER' && !answer.trim()) { notify.error('Write the expected answer'); return; }
    if (type === 'STRUCTURED') {
      const bad = parts.findIndex(p => !p.text.trim() || !p.markScheme.trim() || !(p.marks >= 1));
      if (bad >= 0) { notify.error(`Part ${parts[bad].label} needs its question, marks and marking scheme`); return; }
    }
    // A structured question's marks are its parts' marks
    const marks = type === 'STRUCTURED' ? parts.reduce((n, p) => n + p.marks, 0) : Math.round(Number(points));
    if (!Number.isFinite(marks) || marks < 1 || (type !== 'STRUCTURED' && marks > 100)) { notify.error('Marks must be 1 to 100'); return; }
    setSaving(true);
    try {
      await onSave({
        questionText: text.trim(),
        type,
        options: type === 'MCQ' ? filled.map(o => ({ id: o.id, text: o.text.trim(), ...(o.imageUrl && { imageUrl: o.imageUrl }) })) : null,
        imageUrl: image, imageAlt: image ? imageAlt.trim() || null : null,
        correctAnswer: type === 'MCQ' ? correct : type === 'STRUCTURED' ? '' : answer.trim(),
        ...(type === 'STRUCTURED' && { parts: parts.map((p, i) => ({ label: p.label.trim() || partLabel(i), text: p.text.trim(), marks: p.marks, markScheme: p.markScheme.trim() })) }),
        explanation: explanation.trim() || null,
        points: marks,
        ...(lessonType === 'VIDEO' && { videoAtSec }),
      });
    } catch (err: any) { notify.error(err?.response?.data?.message ?? 'Could not save the question'); }
    finally { setSaving(false); }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {!isPractice && (
        <div className="flex gap-2">
          {(['MCQ', 'SHORT_ANSWER', 'WRITTEN', 'STRUCTURED'] as const).map(t => (
            <button key={t} type="button" onClick={() => setType(t)}
              className={`flex-1 rounded-xl border py-2 text-xs font-semibold transition ${type === t ? 'border-azure bg-azure/10 text-azure' : 'border-cloud text-navy/60 hover:bg-cloud'}`}>
              {TYPE_LABEL[t]}
            </button>
          ))}
        </div>
      )}

      <div>
        <label className={small}>{type === 'STRUCTURED' ? 'Main question (the passage, data or situation the parts refer to) *' : 'Question *'}</label>
        <textarea value={text} onChange={e => setText(e.target.value)} required rows={3} placeholder="Enter the question text…" className={`${field} resize-y`} />
        <div className="mt-2 space-y-2">
          <ImagePick value={image} onChange={setImage} label="diagram" />
          {image && (
            <input value={imageAlt} onChange={e => setImageAlt(e.target.value)} maxLength={300} aria-label="What the diagram shows"
              placeholder="What the diagram shows, in words (for students who can’t see it well), e.g. A plant cell with its parts labelled A to F" className={`${field} text-xs`} />
          )}
        </div>
      </div>

      {type === 'MCQ' && (
        <div className="space-y-2">
          <label className={small}>Answers *</label>
          {options.map(opt => (
            <div key={opt.id} className="flex items-center gap-2">
              <button type="button" onClick={() => setCorrect(opt.id)} aria-label={`Mark ${opt.id.toUpperCase()} as the right answer`}
                className={`flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full border-2 font-bold text-[10px] transition ${correct === opt.id ? 'border-azure bg-azure text-white' : 'border-cloud text-royal/40'}`}>
                {opt.id.toUpperCase()}
              </button>
              <div className="min-w-0 flex-1 space-y-1.5">
                <input value={opt.text} onChange={e => setOptions(prev => prev.map(o => o.id === opt.id ? { ...o, text: e.target.value } : o))}
                  placeholder={opt.imageUrl ? `Words for answer ${opt.id.toUpperCase()} (optional)` : `Answer ${opt.id.toUpperCase()}…`} className={`${field} py-1.5`} />
                {opt.imageUrl && <ImagePick value={opt.imageUrl} onChange={url => setOptions(prev => prev.map(o => o.id === opt.id ? { ...o, imageUrl: url ?? undefined } : o))} label={`picture for answer ${opt.id.toUpperCase()}`} small />}
              </div>
              {!opt.imageUrl && <ImagePick value={null} onChange={url => setOptions(prev => prev.map(o => o.id === opt.id ? { ...o, imageUrl: url ?? undefined } : o))} label={`picture for answer ${opt.id.toUpperCase()}`} iconOnly />}
              {correct === opt.id && <span className="text-[10px] font-bold text-azure flex-shrink-0">✓ Right</span>}
              {options.length > 2 && (
                <button type="button" onClick={() => removeOption(opt.id)} aria-label={`Remove answer ${opt.id.toUpperCase()}`} className="rounded-lg p-1 text-royal/30 hover:text-red-500">
                  <Icon name="close" size={12} />
                </button>
              )}
            </div>
          ))}
          <div className="flex items-center justify-between gap-2">
            <p className="text-[10px] text-royal/40">Click a letter to mark the right answer. An answer can be words, a picture, or both.</p>
            {options.length < LETTERS.length && (
              <button type="button" onClick={() => setOptions(prev => [...prev, { id: LETTERS[prev.length], text: '' }])} className="text-xs font-bold text-azure">+ Add an answer</button>
            )}
          </div>
        </div>
      )}

      {type === 'SHORT_ANSWER' && (
        <div>
          <label className={small}>Expected answer *</label>
          <input value={answer} onChange={e => setAnswer(e.target.value)} placeholder="The word or number students should give" className={field} />
          <p className="text-[10px] text-royal/40 mt-1">Marked automatically; capitals and extra spaces don’t matter. More than one right answer? Separate them with |, e.g. photosynthesis|photo-synthesis</p>
        </div>
      )}

      {type === 'WRITTEN' && (
        <div>
          <label className={small}>Model answer for the teacher (optional)</label>
          <textarea value={answer} onChange={e => setAnswer(e.target.value)} rows={2} placeholder="What a good answer includes; students don’t see this" className={`${field} resize-y`} />
        </div>
      )}

      {type === 'STRUCTURED' && (
        <div className="space-y-2.5">
          <label className={small}>Parts * <span className="normal-case tracking-normal text-royal/40">· the question is worth {parts.reduce((n, p) => n + (p.marks || 0), 0)} marks</span></label>
          {parts.map((p, i) => (
            <div key={i} className="space-y-2 rounded-xl border border-cloud p-3">
              <div className="flex items-center gap-2">
                <input value={p.label} onChange={e => putPart(i, { label: e.target.value })} aria-label="Part label" className={`${field} !w-16 flex-none py-1.5 text-center font-bold`} />
                <input value={p.text} onChange={e => putPart(i, { text: e.target.value })} placeholder="The question for this part" className={`${field} min-w-0 flex-1 py-1.5`} />
                <input type="number" min={1} max={50} value={p.marks} onChange={e => putPart(i, { marks: Math.max(1, Math.round(Number(e.target.value) || 1)) })} aria-label="Marks for this part" className={`${field} !w-20 flex-none py-1.5`} />
                <span className="text-[10px] text-royal/40 flex-shrink-0">marks</span>
                {parts.length > 1 && (
                  <button type="button" onClick={() => setParts(cur => cur.filter((_, n) => n !== i).map((x, n) => ({ ...x, label: /^\([a-z]\)$/.test(x.label) ? partLabel(n) : x.label })))} aria-label={`Remove part ${p.label}`} className="rounded-lg p-1 text-royal/30 hover:text-red-500">
                    <Icon name="close" size={12} />
                  </button>
                )}
              </div>
              <textarea value={p.markScheme} onChange={e => putPart(i, { markScheme: e.target.value })} rows={2} placeholder="Marking scheme: what earns each mark (only you and reviewers see this)" className={`${field} resize-y text-xs`} />
            </div>
          ))}
          {parts.length < 10 && <button type="button" onClick={() => setParts(cur => [...cur, { label: partLabel(cur.length), text: '', marks: 2, markScheme: '' }])} className="text-xs font-bold text-azure">+ Add a part</button>}
          <p className="text-[10px] text-royal/40">Students answer each part. You mark each part in Grading, using your marking scheme.</p>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-[1fr_120px]">
        <div>
          <label className={small}>Explanation (shown after submission)</label>
          <input value={explanation} onChange={e => setExplanation(e.target.value)} placeholder="Why this is the right answer…" className={field} />
        </div>
        {type !== 'STRUCTURED' && (
          <div>
            <label className={small}>Marks</label>
            <input type="number" min={1} max={100} value={points} onChange={e => setPoints(e.target.value)} className={field} />
          </div>
        )}
      </div>

      {lessonType === 'VIDEO' && (
        <div className="max-w-[220px]">
          <label className={small}>Explained in the video at</label>
          <input value={at} onChange={e => setAt(e.target.value)} placeholder="mm:ss, e.g. 2:15" className={field} />
          <p className="text-[10px] text-royal/40 mt-1">Students who get it wrong can jump straight there.</p>
        </div>
      )}

      <div className="flex gap-2">
        <Button type="submit" size="sm" loading={saving}>{saveLabel}</Button>
        <Button type="button" size="sm" variant="secondary" onClick={onCancel}>Cancel</Button>
      </div>
    </form>
  );
}

/**
 * Add, replace or remove a picture: a question's diagram, or a picture on an answer choice.
 * iconOnly: just a small picture button (for an answer without one yet); small: a compact preview.
 */
function ImagePick({ value, onChange, label, small, iconOnly }: { value: string | null; onChange: (url: string | null) => void; label: string; small?: boolean; iconOnly?: boolean }) {
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try { onChange(await uploadImage(file)); }
    catch (err: any) { notify.error(err?.response?.data?.message ?? err?.message ?? 'Could not upload the picture'); }
    finally { setBusy(false); if (inputRef.current) inputRef.current.value = ''; }
  }
  const input = <input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="hidden" onChange={e => pick(e.target.files?.[0])} />;
  if (iconOnly) return (
    <>
      {input}
      <button type="button" onClick={() => inputRef.current?.click()} disabled={busy} aria-label={`Add a ${label}`} title={`Add a ${label}`}
        className="flex-shrink-0 rounded-lg p-1 text-royal/40 hover:text-azure disabled:opacity-50">
        {busy ? <span className="block h-3 w-3 animate-spin rounded-full border-2 border-azure border-t-transparent" /> : <Icon name="image" size={14} />}
      </button>
    </>
  );
  if (!value) return (
    <>
      {input}
      <button type="button" onClick={() => inputRef.current?.click()} disabled={busy}
        className="flex w-full items-center justify-center gap-2 rounded-xl border-2 border-dashed border-cloud py-3 text-xs font-semibold text-royal/50 hover:border-azure hover:text-azure disabled:opacity-60">
        <Icon name="image" size={14} /> {busy ? 'Uploading…' : `Add a ${label} (PNG or JPG; a photo of a drawing works)`}
      </button>
    </>
  );
  return (
    <div className="flex items-start gap-3">
      {input}
      <img src={value} alt="" className={`${small ? 'max-h-20' : 'max-h-48'} max-w-[70%] rounded-lg border border-cloud bg-white object-contain`} />
      <div className="flex flex-col gap-1.5">
        <button type="button" onClick={() => inputRef.current?.click()} disabled={busy} className="text-left text-xs font-bold text-azure disabled:opacity-60">{busy ? 'Uploading…' : 'Replace'}</button>
        <button type="button" onClick={() => onChange(null)} disabled={busy} className="text-left text-xs font-semibold text-royal/50 hover:text-red-500">Remove</button>
      </div>
    </div>
  );
}
