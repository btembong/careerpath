'use client';
import { useCallback, useEffect, useState } from 'react';
import { clsx } from 'clsx';
import api from '@/lib/api';
import { notify } from '@/lib/notify';

interface Question { id: string; body: string; by: string; mine: boolean; status: 'OPEN' | 'ANSWERED' | 'HIDDEN'; spotlight: boolean; answer: string | null; votes: number; voted: boolean }
interface Poll { id: string; question: string; options: string[]; open: boolean; myChoice: number | null; total: number; counts: number[] | null }

const REFRESH_MS = 4000;

/** Q&A and polls beside the stage. Hosts also moderate questions and run polls. Refreshes every few seconds. */
export function EventTools({ eventId, host }: { eventId: string; host: boolean }) {
  const [tab, setTab] = useState<'qa' | 'polls'>('qa');
  const [qs, setQs] = useState<Question[]>([]);
  const [polls, setPolls] = useState<Poll[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    const [q, p] = await Promise.all([
      api.get<Question[]>(`/events/${eventId}/questions`).then(r => r.data).catch(() => null),
      api.get<Poll[]>(`/events/${eventId}/polls`).then(r => r.data).catch(() => null),
    ]);
    if (q) setQs(q);
    if (p) setPolls(p);
  }, [eventId]);
  useEffect(() => { load(); const t = setInterval(load, REFRESH_MS); return () => clearInterval(t); }, [load]);

  async function act(fn: () => Promise<unknown>) {
    try { await fn(); await load(); } catch (err: any) { notify.error(err?.response?.data?.message ?? 'That didn’t work'); }
  }
  async function ask() {
    setSending(true);
    await act(() => api.post(`/events/${eventId}/questions`, { body: text }).then(() => setText('')));
    setSending(false);
  }

  const openPoll = polls.find(p => p.open);
  const waiting = qs.filter(q => q.status === 'OPEN').length;

  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      <div className="flex flex-shrink-0 border-b border-line" role="tablist">
        {([['qa', `Q&A${waiting ? ` · ${waiting}` : ''}`], ['polls', openPoll && !host && openPoll.myChoice === null ? 'Poll · vote now' : 'Polls']] as const).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={clsx('flex-1 py-3 text-[13px] font-bold', tab === k ? 'text-azure-strong shadow-[inset_0_-2px_0_currentColor]' : 'text-muted hover:text-navy')}>{l}</button>
        ))}
      </div>

      {tab === 'qa' ? (
        <>
          <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto p-3">
            {!qs.length && <p className="px-1 py-6 text-center text-[13px] text-muted">No questions yet. Ask the first one.</p>}
            {qs.map(q => (
              <div key={q.id} className={clsx('rounded-lg border p-3 text-[13.5px] leading-snug', q.spotlight ? 'border-azure-strong bg-accent-soft' : 'border-line', q.status === 'HIDDEN' && 'opacity-60')}>
                {q.spotlight && <p className="mb-1 text-[11px] font-extrabold uppercase tracking-[0.06em] text-azure-strong">On screen now</p>}
                <p className="text-navy">{q.status === 'HIDDEN' && !host ? 'Hidden by a host' : q.body}</p>
                {q.answer && <p className="mt-2 rounded-md bg-subtle px-2.5 py-2 text-[13px] text-ink2"><b className="text-navy">Answer: </b>{q.answer}</p>}
                <div className="mt-2 flex items-center gap-2 text-[12px] text-muted">
                  <span className="min-w-0 flex-1 truncate">{q.mine ? 'You' : q.by}{q.status === 'ANSWERED' ? ' · answered' : ''}</span>
                  {q.status !== 'HIDDEN' && (
                    <button type="button" onClick={() => act(() => api.post(`/events/questions/${q.id}/vote`))} aria-pressed={q.voted}
                      className={clsx('rounded-md border px-2 py-0.5 font-bold', q.voted ? 'border-azure-strong bg-azure-strong text-on-accent' : 'border-line text-navy hover:bg-subtle')}>▲ {q.votes}</button>
                  )}
                </div>
                {host && <HostQuestion q={q} act={act} />}
              </div>
            ))}
          </div>
          <div className="flex flex-shrink-0 flex-col gap-2 border-t border-line p-3">
            <textarea value={text} onChange={e => setText(e.target.value)} rows={2} maxLength={500} placeholder="Ask a question…" aria-label="Ask a question" className="input-base resize-none text-[13.5px]"
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && text.trim().length >= 3) { e.preventDefault(); ask(); } }} />
            <button type="button" onClick={ask} disabled={sending || text.trim().length < 3} className="h-9 rounded-md bg-azure-strong text-[13px] font-bold text-on-accent disabled:opacity-50">{sending ? 'Sending…' : 'Ask'}</button>
          </div>
        </>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-3">
          {host && <NewPoll eventId={eventId} onDone={load} />}
          {!polls.length && !host && <p className="px-1 py-6 text-center text-[13px] text-muted">No polls yet. The host will start one.</p>}
          {polls.map(p => <PollCard key={p.id} p={p} host={host} act={act} />)}
        </div>
      )}
    </div>
  );
}

function HostQuestion({ q, act }: { q: Question; act: (fn: () => Promise<unknown>) => Promise<void> }) {
  const [answering, setAnswering] = useState(false);
  const [answer, setAnswer] = useState(q.answer ?? '');
  const patch = (body: object) => act(() => api.patch(`/events/questions/${q.id}`, body));
  const btn = 'rounded-md border border-line px-2 py-1 text-[12px] font-semibold text-navy hover:bg-subtle';
  return (
    <div className="mt-2 flex flex-col gap-2 border-t border-line pt-2">
      <div className="flex flex-wrap gap-1.5">
        {q.status === 'OPEN' && <button type="button" className={btn} onClick={() => patch({ spotlight: !q.spotlight })}>{q.spotlight ? 'Take off screen' : 'Put on screen'}</button>}
        {q.status === 'OPEN' && <button type="button" className={btn} onClick={() => patch({ status: 'ANSWERED' })}>Mark answered</button>}
        {q.status !== 'HIDDEN' && <button type="button" className={btn} onClick={() => setAnswering(v => !v)}>Answer in text</button>}
        {q.status === 'HIDDEN' ? <button type="button" className={btn} onClick={() => patch({ status: 'OPEN' })}>Restore</button>
          : <button type="button" className={btn} onClick={() => patch({ status: 'HIDDEN' })}>Hide</button>}
      </div>
      {answering && (
        <div className="flex gap-1.5">
          <input value={answer} onChange={e => setAnswer(e.target.value)} placeholder="Your answer" className="input-base min-w-0 flex-1 text-[13px]" />
          <button type="button" className="rounded-md bg-azure-strong px-2.5 text-[12px] font-bold text-on-accent" onClick={async () => { await patch({ answer }); setAnswering(false); }}>Send</button>
        </div>
      )}
    </div>
  );
}

function NewPoll({ eventId, onDone }: { eventId: string; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [busy, setBusy] = useState(false);
  async function start() {
    setBusy(true);
    try { await api.post(`/events/${eventId}/polls`, { question, options: options.filter(o => o.trim()) }); setQuestion(''); setOptions(['', '']); setOpen(false); onDone(); }
    catch (err: any) { notify.error(err?.response?.data?.message ?? 'Could not start the poll'); }
    finally { setBusy(false); }
  }
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="h-9 rounded-md bg-azure-strong text-[13px] font-bold text-on-accent">New poll</button>;
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-line p-3">
      <input value={question} onChange={e => setQuestion(e.target.value)} placeholder="Question" className="input-base text-[13.5px]" />
      {options.map((o, i) => (
        <input key={i} value={o} onChange={e => setOptions(cur => cur.map((x, j) => j === i ? e.target.value : x))} placeholder={`Answer ${i + 1}`} className="input-base text-[13.5px]" />
      ))}
      {options.length < 6 && <button type="button" onClick={() => setOptions(o => [...o, ''])} className="self-start text-[12.5px] font-bold text-azure-strong">+ Add an answer</button>}
      <div className="flex gap-2">
        <button type="button" onClick={start} disabled={busy || !question.trim() || options.filter(o => o.trim()).length < 2} className="h-9 flex-1 rounded-md bg-azure-strong text-[13px] font-bold text-on-accent disabled:opacity-50">Start poll</button>
        <button type="button" onClick={() => setOpen(false)} className="h-9 rounded-md border border-line px-3 text-[13px] font-semibold text-navy">Cancel</button>
      </div>
    </div>
  );
}

function PollCard({ p, host, act }: { p: Poll; host: boolean; act: (fn: () => Promise<unknown>) => Promise<void> }) {
  const voteable = p.open && !host && p.myChoice === null;
  return (
    <div className={clsx('rounded-lg border p-3', p.open ? 'border-azure-strong' : 'border-line')}>
      <p className="text-[11px] font-extrabold uppercase tracking-[0.06em] text-muted">{p.open ? 'Poll · open' : 'Poll · closed'} · {p.total} vote{p.total === 1 ? '' : 's'}</p>
      <p className="mt-1 text-[14px] font-bold text-navy">{p.question}</p>
      <div className="mt-2 flex flex-col gap-1.5">
        {p.options.map((o, i) => {
          const pct = p.counts && p.total ? Math.round(p.counts[i] / p.total * 100) : 0;
          return voteable ? (
            <button key={i} type="button" onClick={() => act(() => api.post(`/events/polls/${p.id}/vote`, { choice: i }))} className="rounded-md border border-line px-3 py-2 text-left text-[13.5px] text-navy hover:border-azure-strong hover:bg-accent-soft">{o}</button>
          ) : (
            <div key={i} className="relative overflow-hidden rounded-md border border-line px-3 py-2 text-[13.5px]">
              {p.counts && <span aria-hidden className="absolute inset-y-0 left-0 bg-accent-soft" style={{ width: `${pct}%` }} />}
              <span className="relative flex justify-between gap-2 text-navy"><span>{o}{p.myChoice === i ? ' · your vote' : ''}</span>{p.counts && <b className="tabular-nums">{pct}%</b>}</span>
            </div>
          );
        })}
      </div>
      {host && p.open && <button type="button" onClick={() => act(() => api.post(`/events/polls/${p.id}/close`))} className="mt-2 text-[12.5px] font-bold text-azure-strong">Close and show results</button>}
    </div>
  );
}
