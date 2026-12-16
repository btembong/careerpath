'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { clsx } from 'clsx';
import api from '@/lib/api';
import { notify } from '@/lib/notify';
import { Topbar } from '@/components/layout/Topbar';
import { Tile } from '@/components/events/EventHero';
import { RichTextEditor } from '@/components/ui/RichTextEditor';

interface Row { id: string; slug: string; title: string; startsAt: string; durationMins: number; status: string; access: string; capacity: number | null; registered: number; streaming: number; hasStream: boolean; attended: number; questions: number; host: string; hasRecording: boolean }
interface List { stats: { upcoming: number; registered: number; showUp: number | null; drafts: number }; maxPlaces: number; roomMax: number; events: Row[] }
interface Speaker { name: string; title: string; email: string; cohost: boolean }
interface Form { title: string; summary: string; outcomes: string; description: string; agenda: string; programmeId: string; subjectId: string; startsAt: string; durationMins: number; capacity: string; access: string; streamUrl: string; hostEmail: string; hostTitle: string; speakers: Speaker[] }
interface Option { id: string; name: string }

const EMPTY: Form = { title: '', summary: '', outcomes: '', description: '', agenda: '', programmeId: '', subjectId: '', startsAt: '', durationMins: 60, capacity: '', access: 'PUBLIC', streamUrl: '', hostEmail: '', hostTitle: '', speakers: [] };
const STATUS: Record<string, string> = { DRAFT: 'Draft', PUBLISHED: 'Open', LIVE: 'Live now', ENDED: 'Ended', CANCELLED: 'Cancelled' };
/** A Date as the value of a datetime-local input, in this computer's time */
const localInput = (d: string) => { const x = new Date(d); return new Date(x.getTime() - x.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); };
const when = (d: string) => new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export default function AdminEventsPage() {
  const [list, setList] = useState<List | null>(null);
  const [editing, setEditing] = useState<{ id: string | null; form: Form } | null>(null);
  const [people, setPeople] = useState<{ title: string; rows: { name: string; email: string; role: string; registeredAt: string; joinedAt: string | null; overflow: boolean }[] } | null>(null);
  const load = useCallback(() => api.get<List>('/admin/events').then(r => setList(r.data)).catch(() => notify.error('Could not load events')), []);
  useEffect(() => { load(); }, [load]);

  async function open(id: string | null) {
    if (!id) { setEditing({ id: null, form: EMPTY }); return; }
    const r = await api.get(`/admin/events/${id}`);
    const e = r.data;
    setEditing({ id, form: { title: e.title, summary: e.summary ?? '', outcomes: e.outcomes ?? '', description: e.description ?? '', agenda: e.agenda ?? '', programmeId: e.programmeId ?? '', subjectId: e.subjectId ?? '', startsAt: localInput(e.startsAt), durationMins: e.durationMins, capacity: e.capacity == null ? '' : String(e.capacity), access: e.access, streamUrl: e.streamUrl ?? '', hostEmail: e.hostEmail, hostTitle: e.hostTitle ?? '', speakers: e.speakers.map((s: any) => ({ name: s.name, title: s.title ?? '', email: s.email ?? '', cohost: s.cohost })) } });
  }
  async function action(id: string, what: 'publish' | 'cancel') {
    try { await api.post(`/admin/events/${id}/${what}`); notify.success(what === 'publish' ? 'Registration is open' : 'Event cancelled; everyone registered was told'); load(); }
    catch (err: any) { notify.error(err?.response?.data?.message ?? 'That didn’t work'); }
  }
  async function showPeople(r: Row) {
    const res = await api.get(`/admin/events/${r.id}/registrations`);
    setPeople({ title: r.title, rows: res.data });
  }

  return (
    <>
      <Topbar title="Events" subtitle="Webinars, open classes and briefings" actions={<button type="button" onClick={() => open(null)} className="h-9 rounded-md bg-azure-strong px-3.5 text-[13.5px] font-bold text-on-accent">New event</button>} />
      <div className="flex flex-col gap-5 p-4 lg:p-7">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile k="Upcoming" v={list?.stats.upcoming ?? '–'} s="open for registration" />
          <Tile k="Registered" v={list?.stats.registered ?? '–'} s="across upcoming events" />
          <Tile k="Show-up rate" v={list?.stats.showUp == null ? '–' : `${list.stats.showUp}%`} s="last 5 events" />
          <Tile k="Drafts" v={list?.stats.drafts ?? '–'} s="not published yet" />
        </div>

        {list && <RoomSize current={list.roomMax} onSaved={load} />}

        <section className="overflow-hidden rounded-xl border border-line bg-white">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-[13.5px]">
              <thead><tr className="border-b border-line text-left text-[11px] font-extrabold uppercase tracking-[0.08em] text-muted">
                <th className="px-4 py-3">Event</th><th className="px-4 py-3">When</th><th className="px-4 py-3">Host</th><th className="px-4 py-3">Registered</th><th className="px-4 py-3">Attended</th><th className="px-4 py-3">Status</th><th className="px-4 py-3" />
              </tr></thead>
              <tbody>
                {list?.events.map(r => (
                  <tr key={r.id} className="border-b border-line last:border-0">
                    <td className="max-w-[320px] px-4 py-3"><Link href={`/events/${r.slug}`} className="font-semibold text-navy hover:underline">{r.title}</Link>{r.access === 'STUDENTS' && <span className="ml-2 text-xs text-muted">students only</span>}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-ink2">{when(r.startsAt)} · {r.durationMins} min</td>
                    <td className="px-4 py-3 text-ink2">{r.host}</td>
                    <td className="px-4 py-3 tabular-nums"><button type="button" onClick={() => showPeople(r)} className="font-semibold text-azure-strong hover:underline">{r.registered}{r.capacity != null ? ` / ${r.capacity}` : ''}</button>{r.streaming > 0 && <span className="block text-xs text-muted">+ {r.streaming} on the stream</span>}{r.hasStream && !r.streaming && <span className="block text-xs text-muted">stream ready</span>}</td>
                    <td className="px-4 py-3 tabular-nums text-ink2">{r.status === 'ENDED' || r.status === 'LIVE' ? r.attended : '–'}</td>
                    <td className="px-4 py-3"><span className={clsx('whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-bold', r.status === 'LIVE' ? 'bg-[#C1352B] text-white' : r.status === 'DRAFT' || r.status === 'CANCELLED' ? 'bg-subtle text-muted' : 'bg-accent-soft text-azure-strong')}>{STATUS[r.status] ?? r.status}</span></td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <div className="flex justify-end gap-1.5">
                        {r.status === 'DRAFT' && <button type="button" onClick={() => action(r.id, 'publish')} className="h-8 rounded-md bg-azure-strong px-3 text-[12.5px] font-bold text-on-accent">Publish</button>}
                        {['DRAFT', 'PUBLISHED', 'LIVE'].includes(r.status) && <Link href={`/events/${r.slug}/live`} className="inline-flex h-8 items-center rounded-md border border-line px-3 text-[12.5px] font-semibold text-navy hover:bg-subtle">Room</Link>}
                        {['DRAFT', 'PUBLISHED'].includes(r.status) && <button type="button" onClick={() => open(r.id)} className="h-8 rounded-md border border-line px-3 text-[12.5px] font-semibold text-navy hover:bg-subtle">Edit</button>}
                        {['DRAFT', 'PUBLISHED'].includes(r.status) && <button type="button" onClick={() => { if (window.confirm(`Cancel “${r.title}”? Everyone registered gets an email.`)) action(r.id, 'cancel'); }} className="h-8 rounded-md px-2 text-[12.5px] font-semibold text-muted hover:text-error">Cancel</button>}
                      </div>
                    </td>
                  </tr>
                ))}
                {list && !list.events.length && <tr><td colSpan={7} className="px-4 py-10 text-center text-ink2">No events yet. Create the first one.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {editing && <EventForm id={editing.id} initial={editing.form} maxPlaces={list?.maxPlaces ?? 190} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}

      {people && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(7,15,40,0.55)] p-4" role="dialog" aria-modal="true" aria-label="Registrations">
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl bg-white">
            <div className="flex items-center gap-3 border-b border-line px-5 py-3.5"><p className="min-w-0 flex-1 truncate font-bold text-navy">{people.title} · {people.rows.filter(p => !p.overflow).length} in the room{people.rows.some(p => p.overflow) ? ` · ${people.rows.filter(p => p.overflow).length} on the stream` : ''}</p><button type="button" onClick={() => setPeople(null)} className="text-sm font-semibold text-muted hover:text-navy">Close</button></div>
            <div className="overflow-y-auto">
              {people.rows.map(p => (
                <div key={p.email} className="flex items-center gap-3 border-b border-line px-5 py-2.5 text-[13.5px] last:border-0">
                  <span className="min-w-0 flex-1"><b className="text-navy">{p.name}</b> <span className="text-muted">{p.email}</span></span>
                  <span className="text-xs text-muted">{p.role.toLowerCase().replace('_', ' ')}</span>
                  {p.overflow && <span className="rounded-md bg-subtle px-2 py-0.5 text-xs font-bold text-navy">Stream</span>}
                  <span className={clsx('rounded-md px-2 py-0.5 text-xs font-bold', p.joinedAt ? 'bg-accent-soft text-azure-strong' : 'bg-subtle text-muted')}>{p.joinedAt ? 'Joined' : 'Not joined'}</span>
                </div>
              ))}
              {!people.rows.length && <p className="px-5 py-8 text-center text-ink2">Nobody has registered yet.</p>}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function EventForm({ id, initial, maxPlaces, onClose, onSaved }: { id: string | null; initial: Form; maxPlaces: number; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState<Form>(initial);
  const [programmes, setProgrammes] = useState<Option[]>([]);
  const [subjects, setSubjects] = useState<Option[]>([]);
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF(cur => ({ ...cur, [k]: v }));
  const items = (d: any): Option[] => (Array.isArray(d) ? d : d?.items ?? d?.data ?? []).map((x: any) => ({ id: x.id, name: x.shortName || x.name }));

  useEffect(() => { api.get('/catalogue/programmes').then(r => setProgrammes(items(r.data))).catch(() => {}); }, []);
  useEffect(() => {
    if (!f.programmeId) { setSubjects([]); return; }
    api.get(`/catalogue/programmes/${f.programmeId}/subjects`).then(r => setSubjects(items(r.data))).catch(() => setSubjects([]));
  }, [f.programmeId]);

  async function save() {
    setSaving(true);
    const body = {
      title: f.title, summary: f.summary || null, outcomes: f.outcomes || null, description: f.description || null, agenda: f.agenda || null, programmeId: f.programmeId || null, subjectId: f.subjectId || null,
      startsAt: f.startsAt ? new Date(f.startsAt).toISOString() : '', durationMins: Number(f.durationMins), capacity: f.capacity ? Number(f.capacity) : null,
      access: f.access, streamUrl: f.streamUrl.trim() || null, hostEmail: f.hostEmail, hostTitle: f.hostTitle || null,
      speakers: f.speakers.filter(s => s.name.trim()).map(s => ({ name: s.name, title: s.title || null, email: s.email || null, cohost: s.cohost })),
    };
    try {
      if (id) await api.patch(`/admin/events/${id}`, body); else await api.post('/admin/events', body);
      notify.success(id ? 'Event saved' : 'Draft created. Publish it to open registration.');
      onSaved();
    } catch (err: any) { notify.error(err?.response?.data?.message ?? 'Could not save'); }
    finally { setSaving(false); }
  }

  const label = 'flex flex-col gap-1.5 text-[13px] font-semibold text-navy';
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[rgba(7,15,40,0.55)]" role="dialog" aria-modal="true" aria-label={id ? 'Edit event' : 'New event'}>
      <div className="flex h-full w-full max-w-[620px] flex-col bg-white">
        <div className="flex items-center gap-3 border-b border-line px-5 py-3.5"><p className="flex-1 text-[16px] font-extrabold text-navy">{id ? 'Edit event' : 'New event'}</p><button type="button" onClick={onClose} className="text-sm font-semibold text-muted hover:text-navy">Close</button></div>
        <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-5">
          <label className={label}>Title<input value={f.title} onChange={e => set('title', e.target.value)} placeholder="How to score an A in Biology Paper 2" className="input-base" /></label>
          <label className={label}>One line under the title<input value={f.summary} onChange={e => set('summary', e.target.value)} placeholder="A past-question walkthrough, and your questions answered live" className="input-base" /></label>
          <div className={label}>About this event <span className="font-normal text-muted">shown on the event page: who it’s for, what happens, anything to prepare</span>
            <RichTextEditor value={f.description} onChange={html => set('description', html)} placeholder="Describe the event…" minHeight={140} />
          </div>
          <label className={label}>Programme <span className="font-normal text-muted">one line per item, starting with its time, e.g. 15:20 Live tour of the platform</span><textarea value={f.agenda} onChange={e => set('agenda', e.target.value)} rows={4} placeholder={'15:00 Welcome and the vision · John Nyah Mbout\n15:20 Live tour of the platform'} className="input-base" /></label>
          <label className={label}>What people get <span className="font-normal text-muted">one point per line</span><textarea value={f.outcomes} onChange={e => set('outcomes', e.target.value)} rows={4} className="input-base" /></label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={label}>Programme<select value={f.programmeId} onChange={e => { set('programmeId', e.target.value); set('subjectId', ''); }} className="input-base"><option value="">None</option>{programmes.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
            <label className={label}>Subject<select value={f.subjectId} onChange={e => set('subjectId', e.target.value)} disabled={!subjects.length} className="input-base"><option value="">None</option>{subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
            <label className={label}>Starts <span className="font-normal text-muted">your time</span><input type="datetime-local" value={f.startsAt} onChange={e => set('startsAt', e.target.value)} className="input-base" /></label>
            <label className={label}>Length (minutes)<input type="number" min={15} max={240} step={15} value={f.durationMins} onChange={e => set('durationMins', Number(e.target.value))} className="input-base" /></label>
            <label className={label}>Places <span className="font-normal text-muted">up to {maxPlaces}</span><input type="number" min={1} max={maxPlaces} value={f.capacity} onChange={e => set('capacity', e.target.value)} placeholder={`${maxPlaces}`} className="input-base" /></label>
            <label className={label}>Who can register<select value={f.access} onChange={e => set('access', e.target.value)} className="input-base"><option value="PUBLIC">Anyone (an account is made when they sign up)</option><option value="STUDENTS">Students only</option></select></label>
          </div>
          <label className={label}>Live stream for when the room is full <span className="font-normal text-muted">optional · a YouTube Live link. Once the places are taken, people register to watch it on the event page, with the same Q&amp;A and polls. Stream the room to YouTube with StreamYard or OBS.</span>
            <input value={f.streamUrl} onChange={e => set('streamUrl', e.target.value)} placeholder="https://www.youtube.com/live/…" className="input-base" />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={label}>Host’s account email<input value={f.hostEmail} onChange={e => set('hostEmail', e.target.value)} placeholder="teacher@…" className="input-base" /></label>
            <label className={label}>Host shown as<input value={f.hostTitle} onChange={e => set('hostTitle', e.target.value)} placeholder="Biology teacher" className="input-base" /></label>
          </div>
          <div className="flex flex-col gap-2.5">
            <p className="text-[13px] font-semibold text-navy">Other speakers <span className="font-normal text-muted">a co-host needs a CareerPath account and can run the stage</span></p>
            {f.speakers.map((s, i) => (
              <div key={i} className="grid gap-2 rounded-lg border border-line p-3 sm:grid-cols-2">
                <input value={s.name} onChange={e => set('speakers', f.speakers.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} placeholder="Name" className="input-base" />
                <input value={s.title} onChange={e => set('speakers', f.speakers.map((x, j) => j === i ? { ...x, title: e.target.value } : x))} placeholder="Shown as, e.g. Examiner" className="input-base" />
                <input value={s.email} onChange={e => set('speakers', f.speakers.map((x, j) => j === i ? { ...x, email: e.target.value } : x))} placeholder="Account email (optional)" className="input-base" />
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-[13px] text-navy"><input type="checkbox" checked={s.cohost} onChange={e => set('speakers', f.speakers.map((x, j) => j === i ? { ...x, cohost: e.target.checked } : x))} />Co-host</label>
                  <button type="button" onClick={() => set('speakers', f.speakers.filter((_, j) => j !== i))} className="text-[12.5px] font-semibold text-muted hover:text-error">Remove</button>
                </div>
              </div>
            ))}
            <button type="button" onClick={() => set('speakers', [...f.speakers, { name: '', title: '', email: '', cohost: false }])} className="self-start text-[13px] font-bold text-azure-strong">+ Add a speaker</button>
          </div>
        </div>
        <div className="flex gap-2 border-t border-line px-5 py-3.5">
          <button type="button" onClick={save} disabled={saving} className="h-10 rounded-md bg-azure-strong px-4 text-sm font-bold text-on-accent disabled:opacity-60">{saving ? 'Saving…' : id ? 'Save' : 'Create draft'}</button>
          <button type="button" onClick={onClose} className="h-10 rounded-md border border-line px-4 text-sm font-semibold text-navy">Cancel</button>
        </div>
      </div>
    </div>
  );
}

/**
 * How many people one event room holds. Daily's standard is 200 (190 places plus the stage). It can go up for a big
 * event once Daily support has raised our limit; the save checks with Daily first. Lower it again afterwards.
 */
function RoomSize({ current, onSaved }: { current: number; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(String(current));
  const [saving, setSaving] = useState(false);
  useEffect(() => setValue(String(current)), [current]);
  async function save(n: number) {
    setSaving(true);
    try {
      await api.patch('/admin/events/settings', { roomMax: n });
      notify.success(`Event rooms now hold ${n} people: up to ${n - 10} places an event`);
      setOpen(false); onSaved();
    } catch (err: any) { notify.error(err?.response?.data?.message ?? 'Could not change the room size'); }
    finally { setSaving(false); }
  }
  const raised = current > 200;
  return (
    <section className={clsx('flex flex-wrap items-center gap-3 rounded-xl border px-5 py-3.5', raised ? 'border-azure-strong bg-accent-soft' : 'border-line bg-white')}>
      <div className="min-w-0 flex-1">
        <p className="text-[14px] font-bold text-navy">Room size: {current} people · up to {current - 10} places an event</p>
        <p className="text-[12.5px] text-ink2">{raised ? 'Raised above Daily’s standard 200. Daily bills per person per minute, so set it back to 200 after the big event.' : 'Daily’s standard size. For a bigger event, ask Daily support to raise our limit, then raise it here.'}</p>
      </div>
      {open ? (
        <div className="flex items-center gap-2">
          <input type="number" min={50} max={1000} step={10} value={value} onChange={e => setValue(e.target.value)} aria-label="People per event room" className="input-base w-[110px]" />
          <button type="button" onClick={() => save(Number(value))} disabled={saving} className="h-9 rounded-md bg-azure-strong px-3.5 text-[13px] font-bold text-on-accent disabled:opacity-60">{saving ? 'Checking with Daily…' : 'Save'}</button>
          <button type="button" onClick={() => setOpen(false)} className="h-9 rounded-md border border-line px-3 text-[13px] font-semibold text-navy">Cancel</button>
        </div>
      ) : (
        <div className="flex gap-2">
          {raised && <button type="button" onClick={() => save(200)} disabled={saving} className="h-9 rounded-md border border-line bg-white px-3.5 text-[13px] font-semibold text-navy hover:bg-subtle disabled:opacity-60">Back to 200</button>}
          <button type="button" onClick={() => setOpen(true)} className="h-9 rounded-md border border-azure-strong px-3.5 text-[13px] font-bold text-azure-strong hover:bg-white">Change</button>
        </div>
      )}
    </section>
  );
}
