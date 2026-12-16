'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { clsx } from 'clsx';
import api from '@/lib/api';
import { notify } from '@/lib/notify';
import { uploadImage } from '@/lib/upload-image';
import { Topbar } from '@/components/layout/Topbar';
import { PromoCard, type Promo } from '@/components/promos/PromoPopup';

interface Row {
  id: string; eyebrow: string | null; headline: string; body: string | null; imageUrl: string | null; buttonLabel: string; buttonUrl: string;
  countdownTo: string | null; audience: string[]; sites: string[]; startsAt: string; endsAt: string; frequency: string; trigger: string;
  active: boolean; shown: number; clicked: number;
}
interface Form {
  eyebrow: string; headline: string; body: string; imageUrl: string; buttonLabel: string; buttonUrl: string; countdownTo: string;
  audience: string[]; sites: string[]; startsAt: string; endsAt: string; frequency: string; trigger: string; active: boolean;
}
interface EventOption { id: string; slug: string; title: string; startsAt: string; status: string }

const SNIPPET = '<script src="https://app.careerpathafrica.com/promo.js" async></script>';
/** A date as a datetime-local value, in this computer's time */
const local = (d: string | Date) => { const x = new Date(d); return new Date(x.getTime() - x.getTimezoneOffset() * 60_000).toISOString().slice(0, 16); };
const when = (d: string) => new Date(d).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
const EMPTY = (): Form => ({
  eyebrow: '', headline: '', body: '', imageUrl: '', buttonLabel: '', buttonUrl: '', countdownTo: '',
  audience: ['VISITOR', 'STUDENT'], sites: ['APP', 'WEBSITE'], startsAt: local(new Date()), endsAt: local(new Date(Date.now() + 7 * 86_400_000)),
  frequency: 'DAILY', trigger: 'DELAY', active: false,
});
const state = (r: Row) => {
  const now = Date.now();
  if (!r.active) return { label: 'Off', tone: 'bg-subtle text-muted' };
  if (new Date(r.endsAt).getTime() <= now) return { label: 'Ended', tone: 'bg-subtle text-muted' };
  if (new Date(r.startsAt).getTime() > now) return { label: `Starts ${when(r.startsAt)}`, tone: 'bg-accent-soft text-azure-strong' };
  return { label: 'Running now', tone: 'bg-azure-strong text-on-accent' };
};

export default function AdminPromotionsPage() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [editing, setEditing] = useState<{ id: string | null; form: Form } | null>(null);
  const load = useCallback(() => api.get<Row[]>('/admin/promos').then(r => setRows(r.data)).catch(() => notify.error('Could not load promotions')), []);
  useEffect(() => { load(); }, [load]);

  async function toggle(r: Row) {
    try { await api.patch(`/admin/promos/${r.id}`, { active: !r.active }); notify.success(r.active ? 'Switched off' : 'Switched on. Any other promo at the same time was switched off.'); load(); }
    catch (err: any) { notify.error(err?.response?.data?.message ?? 'That didn’t work'); }
  }
  async function remove(r: Row) {
    if (!window.confirm(`Delete “${r.headline}”?`)) return;
    await api.delete(`/admin/promos/${r.id}`).catch(() => notify.error('Could not delete'));
    load();
  }
  const open = (r: Row | null) => setEditing(r ? {
    id: r.id, form: {
      eyebrow: r.eyebrow ?? '', headline: r.headline, body: r.body ?? '', imageUrl: r.imageUrl ?? '', buttonLabel: r.buttonLabel, buttonUrl: r.buttonUrl,
      countdownTo: r.countdownTo ? local(r.countdownTo) : '', audience: r.audience, sites: r.sites, startsAt: local(r.startsAt), endsAt: local(r.endsAt),
      frequency: r.frequency, trigger: r.trigger, active: r.active,
    },
  } : { id: null, form: EMPTY() });

  return (
    <>
      <Topbar title="Promotions" subtitle="A popup for visitors, students or teachers, on the app and the main website"
        actions={<button type="button" onClick={() => open(null)} className="h-9 rounded-md bg-azure-strong px-3.5 text-[13.5px] font-bold text-on-accent">New promotion</button>} />
      <div className="flex flex-col gap-5 p-4 lg:p-7">
        <section className="flex flex-col gap-2 rounded-xl border border-line bg-white px-5 py-4">
          <p className="text-[14px] font-bold text-navy">On careerpathafrica.com (WordPress)</p>
          <p className="text-[13px] text-ink2">Paste this line once into the website’s header, for example with the “Insert Headers and Footers” plugin. After that, promos ticked for “careerpathafrica.com” show there too, in CareerPath’s font and colours.</p>
          <div className="flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap rounded-lg bg-subtle px-3 py-2 text-[12.5px] text-navy">{SNIPPET}</code>
            <button type="button" onClick={() => navigator.clipboard.writeText(SNIPPET).then(() => notify.success('Copied')).catch(() => notify.error('Select the line and copy it'))}
              className="h-9 rounded-md border border-line px-3 text-[13px] font-bold text-navy hover:bg-subtle">Copy</button>
          </div>
        </section>

        <section className="flex flex-col gap-3">
          {rows?.map(r => {
            const s = state(r);
            return (
              <div key={r.id} className="flex flex-wrap items-center gap-4 rounded-xl border border-line bg-white px-5 py-4">
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <b className="text-[15px] text-navy">{r.headline}</b>
                    <span className={clsx('rounded-md px-2 py-0.5 text-[11.5px] font-bold', s.tone)}>{s.label}</span>
                  </div>
                  <p className="text-[12.5px] text-muted">
                    {when(r.startsAt)} → {when(r.endsAt)} · {r.sites.map(x => (x === 'APP' ? 'app' : 'careerpathafrica.com')).join(' + ')} · {r.audience.map(a => a.toLowerCase() + 's').join(', ')} · {r.frequency === 'ONCE' ? 'once' : r.frequency === 'DAILY' ? 'once a day' : 'every visit'}
                  </p>
                </div>
                <div className="flex gap-4 text-center text-[11.5px] text-muted">
                  <span><b className="block text-[18px] tabular-nums text-navy">{r.shown.toLocaleString()}</b>shown</span>
                  <span><b className="block text-[18px] tabular-nums text-navy">{r.clicked.toLocaleString()}</b>clicked{r.shown ? ` (${Math.round((r.clicked / r.shown) * 100)}%)` : ''}</span>
                </div>
                <div className="flex gap-1.5">
                  <button type="button" onClick={() => toggle(r)} className={clsx('h-8 rounded-md px-3 text-[12.5px] font-bold', r.active ? 'border border-line text-navy hover:bg-subtle' : 'bg-azure-strong text-on-accent')}>{r.active ? 'Switch off' : 'Switch on'}</button>
                  <button type="button" onClick={() => open(r)} className="h-8 rounded-md border border-line px-3 text-[12.5px] font-semibold text-navy hover:bg-subtle">Edit</button>
                  <button type="button" onClick={() => remove(r)} className="h-8 rounded-md px-2 text-[12.5px] font-semibold text-muted hover:text-error">Delete</button>
                </div>
              </div>
            );
          })}
          {rows && !rows.length && <p className="rounded-xl border border-dashed border-line bg-white px-5 py-10 text-center text-ink2">No promotions yet. Create the first one.</p>}
        </section>
      </div>
      {editing && <PromoForm id={editing.id} initial={editing.form} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
    </>
  );
}

function PromoForm({ id, initial, onClose, onSaved }: { id: string | null; initial: Form; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState<Form>(initial);
  const [events, setEvents] = useState<EventOption[]>([]);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [preview, setPreview] = useState<Promo | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF(cur => ({ ...cur, [k]: v }));
  const flip = (k: 'audience' | 'sites', v: string) => set(k, f[k].includes(v) ? f[k].filter(x => x !== v) : [...f[k], v]);

  useEffect(() => {
    api.get<{ events: EventOption[] }>('/admin/events').then(r => setEvents(r.data.events.filter(e => ['PUBLISHED', 'LIVE'].includes(e.status) && new Date(e.startsAt).getTime() > Date.now() - 3 * 3600_000))).catch(() => {});
  }, []);

  // Linking an event fills in the button, the countdown and when the promo stops
  function pickEvent(slug: string) {
    const e = events.find(x => x.slug === slug);
    if (!e) return;
    setF(cur => ({
      ...cur, buttonUrl: `/events/${e.slug}`, buttonLabel: cur.buttonLabel || 'Save my free place', countdownTo: local(e.startsAt),
      endsAt: local(new Date(new Date(e.startsAt).getTime() + 30 * 60_000)), headline: cur.headline || e.title,
    }));
  }

  async function pickImage(fl: File | undefined) {
    if (!fl) return;
    setUploading(true);
    try { set('imageUrl', await uploadImage(fl, 'covers')); }
    catch (err: any) { notify.error(err?.message ?? 'Could not upload the picture'); }
    finally { setUploading(false); if (file.current) file.current.value = ''; }
  }

  const body = () => ({
    eyebrow: f.eyebrow || null, headline: f.headline, body: f.body || null, imageUrl: f.imageUrl || null, buttonLabel: f.buttonLabel, buttonUrl: f.buttonUrl.trim(),
    countdownTo: f.countdownTo ? new Date(f.countdownTo).toISOString() : null, audience: f.audience, sites: f.sites,
    startsAt: new Date(f.startsAt).toISOString(), endsAt: new Date(f.endsAt).toISOString(), frequency: f.frequency, trigger: f.trigger, active: f.active,
  });
  async function save() {
    setSaving(true);
    try {
      if (id) await api.patch(`/admin/promos/${id}`, body()); else await api.post('/admin/promos', body());
      notify.success(f.active ? 'Saved and switched on' : 'Saved. Switch it on when it’s ready.');
      onSaved();
    } catch (err: any) { notify.error(err?.response?.data?.message ?? 'Could not save'); }
    finally { setSaving(false); }
  }
  async function showPreview() {
    const slug = f.buttonUrl.match(/\/events\/([\w-]+)/)?.[1];
    const ev = slug ? await api.get(`/events/public/${slug}`).then(r => r.data).catch(() => null) : null;
    setPreview({
      id: 'preview', eyebrow: f.eyebrow || null, headline: f.headline || 'Headline', body: f.body || null, imageUrl: f.imageUrl || null,
      buttonLabel: f.buttonLabel || 'Button', buttonUrl: f.buttonUrl || '/', countdownTo: f.countdownTo ? new Date(f.countdownTo).toISOString() : null,
      frequency: 'EVERY', trigger: 'NOW',
      event: ev ? { title: ev.title, slug: ev.slug, startsAt: ev.startsAt, durationMins: ev.durationMins } : null,
      speakers: ev?.speakers?.slice(0, 8) ?? [],
    });
  }

  const label = 'flex min-w-0 flex-col gap-1.5 text-[13px] font-semibold text-navy';
  const chip = (on: boolean) => clsx('rounded-full border px-3 py-1.5 text-[12.5px] font-bold', on ? 'border-azure-strong bg-accent-soft text-azure-strong' : 'border-line text-ink2 hover:bg-subtle');
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[rgba(7,15,40,0.55)]" role="dialog" aria-modal="true" aria-label={id ? 'Edit promotion' : 'New promotion'}>
      <div className="flex h-full w-full max-w-[640px] flex-col bg-white">
        <div className="flex items-center gap-3 border-b border-line px-5 py-3.5"><p className="flex-1 text-[16px] font-extrabold text-navy">{id ? 'Edit promotion' : 'New promotion'}</p><button type="button" onClick={onClose} className="text-sm font-semibold text-muted hover:text-navy">Close</button></div>
        <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-5">
          {events.length > 0 && (
            <label className={label}>For an event <span className="font-normal text-muted">fills in the link and countdown; the popup shows the event’s title and speakers</span>
              <select value={f.buttonUrl.match(/\/events\/([\w-]+)/)?.[1] ?? ''} onChange={e => pickEvent(e.target.value)} className="input-base">
                <option value="">Not for an event</option>
                {events.map(e => <option key={e.id} value={e.slug}>{e.title} · {when(e.startsAt)}</option>)}
              </select>
            </label>
          )}
          <label className={label}>Small label <span className="font-normal text-muted">optional, e.g. Official launch · Free</span><input value={f.eyebrow} onChange={e => set('eyebrow', e.target.value)} maxLength={60} className="input-base" /></label>
          <label className={label}>Headline<input value={f.headline} onChange={e => set('headline', e.target.value)} maxLength={120} placeholder="CareerPath Africa goes live" className="input-base" /></label>
          <label className={label}>Text <span className="font-normal text-muted">one or two sentences</span><textarea value={f.body} onChange={e => set('body', e.target.value)} maxLength={400} rows={3} className="input-base" /></label>
          <div className={label}>Picture <span className="font-normal text-muted">optional; without one, the blue hexagon background</span>
            <input ref={file} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={e => pickImage(e.target.files?.[0])} />
            <div className="flex flex-wrap items-center gap-3">
              {f.imageUrl && <img src={f.imageUrl} alt="" className="h-16 w-28 rounded-lg border border-line object-cover" />}
              <button type="button" onClick={() => file.current?.click()} disabled={uploading} className="h-9 rounded-md border border-line px-3 text-[13px] font-bold text-navy hover:bg-subtle disabled:opacity-60">{uploading ? 'Uploading…' : f.imageUrl ? 'Replace' : 'Upload a picture'}</button>
              {f.imageUrl && <button type="button" onClick={() => set('imageUrl', '')} className="text-[13px] font-semibold text-muted hover:text-error">Remove</button>}
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className={label}>Button words<input value={f.buttonLabel} onChange={e => set('buttonLabel', e.target.value)} maxLength={40} placeholder="Save my free place" className="input-base" /></label>
            <label className={label}>Button link<input value={f.buttonUrl} onChange={e => set('buttonUrl', e.target.value)} placeholder="/events/… or https://…" className="input-base" /></label>
            <label className={label}>Shows from<input type="datetime-local" value={f.startsAt} onChange={e => set('startsAt', e.target.value)} className="input-base" /></label>
            <label className={label}>Until<input type="datetime-local" value={f.endsAt} onChange={e => set('endsAt', e.target.value)} className="input-base" /></label>
            <label className={label}>Countdown to <span className="font-normal text-muted">optional</span><input type="datetime-local" value={f.countdownTo} onChange={e => set('countdownTo', e.target.value)} className="input-base" /></label>
          </div>
          <div className={label}>Who sees it
            <div className="flex flex-wrap gap-2">
              {[['VISITOR', 'Visitors not signed in'], ['STUDENT', 'Students'], ['TEACHER', 'Teachers']].map(([v, l]) => <button key={v} type="button" onClick={() => flip('audience', v)} aria-pressed={f.audience.includes(v)} className={chip(f.audience.includes(v))}>{l}</button>)}
            </div>
          </div>
          <div className={label}>Where
            <div className="flex flex-wrap gap-2">
              {[['APP', 'app.careerpathafrica.com'], ['WEBSITE', 'careerpathafrica.com (WordPress)']].map(([v, l]) => <button key={v} type="button" onClick={() => flip('sites', v)} aria-pressed={f.sites.includes(v)} className={chip(f.sites.includes(v))}>{l}</button>)}
            </div>
          </div>
          <div className={label}>How often each person sees it
            <div className="flex flex-wrap gap-2">
              {[['ONCE', 'Once only'], ['DAILY', 'Once a day'], ['EVERY', 'Every visit']].map(([v, l]) => <button key={v} type="button" onClick={() => set('frequency', v)} aria-pressed={f.frequency === v} className={chip(f.frequency === v)}>{l}</button>)}
            </div>
            <span className="font-normal text-muted">“Not now” always hides it for that person for 7 days.</span>
          </div>
          <div className={label}>When it appears
            <div className="flex flex-wrap gap-2">
              {[['NOW', 'Straight away'], ['DELAY', 'After 5 seconds'], ['SCROLL', 'Halfway down the page']].map(([v, l]) => <button key={v} type="button" onClick={() => set('trigger', v)} aria-pressed={f.trigger === v} className={chip(f.trigger === v)}>{l}</button>)}
            </div>
          </div>
          <label className="flex items-center gap-2.5 text-[13.5px] font-semibold text-navy"><input type="checkbox" checked={f.active} onChange={e => set('active', e.target.checked)} className="h-4 w-4 accent-[#3F6FE8]" />Switched on (only one promo runs at a time)</label>
        </div>
        <div className="flex gap-2 border-t border-line px-5 py-3.5">
          <button type="button" onClick={save} disabled={saving} className="h-10 rounded-md bg-azure-strong px-4 text-sm font-bold text-on-accent disabled:opacity-60">{saving ? 'Saving…' : 'Save'}</button>
          <button type="button" onClick={showPreview} className="h-10 rounded-md border border-line px-4 text-sm font-semibold text-navy hover:bg-subtle">Preview</button>
          <button type="button" onClick={onClose} className="h-10 rounded-md px-3 text-sm font-semibold text-muted hover:text-navy">Cancel</button>
        </div>
      </div>
      {preview && <PromoCard promo={preview} preview onClose={() => setPreview(null)} />}
    </div>
  );
}
