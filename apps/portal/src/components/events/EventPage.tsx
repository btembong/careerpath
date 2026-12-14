'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import Cookies from 'js-cookie';
import api from '@/lib/api';
import { notify } from '@/lib/notify';
import { EventHero, type HeroAction } from './EventHero';
import { calendarLink, eventDay, eventTime, initials, joinOpens, placesLine, startsIn, zone, type EventView, type MyStatus } from '@/lib/events';

/** One event's page: register, add it to a calendar, join when it opens, ask a question ahead */
export function EventPage({ initial }: { initial: EventView }) {
  const [e, setE] = useState(initial);
  const [me, setMe] = useState<MyStatus | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  const [busy, setBusy] = useState(false);
  // Times are shown in the visitor's own zone, so the page draws them only in the browser (the server's zone differs)
  const [now, setNow] = useState(0);
  const here = `/events/${e.slug}`;

  const refresh = useCallback(async () => {
    const [ev, st] = await Promise.all([
      api.get<EventView>(`/events/public/${e.slug}`).then(r => r.data).catch(() => null),
      api.get<MyStatus>(`/events/${e.slug}/me`).then(r => r.data).catch(() => null),
    ]);
    if (ev) setE(ev);
    if (st) setMe(st);
  }, [e.slug]);

  useEffect(() => {
    const has = !!Cookies.get('cpa_token');
    setSignedIn(has);
    setNow(Date.now());
    if (has) refresh();
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, [refresh]);

  async function register() {
    setBusy(true);
    try { await api.post(`/events/${e.id}/register`); notify.success('You’re registered. We’ll remind you before it starts.'); await refresh(); }
    catch (err: any) { notify.error(err?.response?.data?.message ?? 'Could not register'); }
    finally { setBusy(false); }
  }
  async function leave() {
    setBusy(true);
    try { await api.delete(`/events/${e.id}/register`); notify.success('Your place is given up'); await refresh(); }
    catch { notify.error('Could not give up the place'); }
    finally { setBusy(false); }
  }

  const live = e.status === 'LIVE';
  const over = e.status === 'ENDED' || e.status === 'CANCELLED' || new Date(e.endsAt).getTime() < now;
  const full = e.placesLeft === 0;
  // Once the places are gone, people can still register to watch the live stream
  const closed = full && !e.hasStream;
  const runs = me?.role === 'host' || me?.role === 'cohost';
  const canJoin = live || now >= joinOpens(e).getTime();
  const host = e.speakers.find(s => s.host) ?? e.speakers[0];

  // What the big button does, for this person right now
  let primary: HeroAction | undefined;
  let secondary: HeroAction | undefined = !over ? { label: 'Add to calendar', href: calendarLink(e), external: true } : undefined;
  if (over) primary = undefined;
  else if (runs) primary = { label: live ? 'Open the room' : 'Open the room to start', href: `${here}/live` };
  else if (!signedIn) primary = closed ? { label: 'Full', disabled: true } : { label: full ? 'Register to watch the stream' : 'Register free', href: `/register?next=${encodeURIComponent(here)}` };
  else if (me?.registered) primary = canJoin ? { label: me.overflow ? (live ? 'Watch now' : 'Watch the stream') : live ? 'Join now' : 'Join', href: `${here}/live` } : { label: `Join opens ${eventTime(joinOpens(e).toISOString())}`, disabled: true };
  else if (me && !me.canRegister) primary = { label: me.reason ?? 'Registration closed', disabled: true };
  else primary = closed ? { label: 'Full', disabled: true } : { label: busy ? 'Registering…' : full ? 'Register to watch the stream' : 'Register free', onClick: register, disabled: busy || !me };

  if (!now) return <div className="h-[300px] animate-pulse rounded-xl bg-[#3F6FE8]/70" aria-label="Loading" />;

  const eyebrow = e.status === 'CANCELLED' ? 'Cancelled' : over ? 'This event has ended' : live ? 'Live now' : `${[e.programme, e.subject].filter(Boolean).join(' · ') || 'Live event'} · ${startsIn(e.startsAt, now) ?? 'starting'}`;

  return (
    <div className="flex flex-col gap-5">
      <EventHero
        eyebrow={eyebrow}
        lead={e.title}
        accent={live ? 'Live now.' : `${eventDay(e.startsAt)}.`}
        sub={`${eventTime(e.startsAt)} to ${eventTime(e.endsAt)} (${zone()}), online. ${e.summary ?? ''}`.trim()}
        primary={primary}
        secondary={secondary}
        cards={[
          { icon: '●', title: placesLine(e), body: e.access === 'STUDENTS' ? 'For CareerPath students, free' : 'Free to join' },
          ...(host ? [{ icon: initials(host.name), title: host.name, body: host.title ?? 'Host' }] : []),
          { icon: '▶', title: 'Replay included', body: 'Watch again with the board and slides' },
        ]}
      >
        {me?.registered && !over && (
          <p className="text-[13px] font-semibold text-white">
            {me.overflow ? 'You’re registered to watch the live stream. If a place in the room frees up, it’s yours. ' : 'You’re registered. '}<button type="button" onClick={leave} disabled={busy} className="font-semibold text-white/80 underline hover:text-white">{me.overflow ? 'Unregister' : 'Give up my place'}</button>
          </p>
        )}
        {!signedIn && !over && <p className="text-[13px] text-navy/80">Already have an account? <Link href={`/login?next=${encodeURIComponent(here)}`} className="font-bold text-white underline">Sign in</Link></p>}
      </EventHero>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <section className="flex flex-col gap-3 rounded-xl border border-line bg-white p-5">
          {e.description && (
            <>
              <h2 className="text-[17px] font-extrabold text-navy">About this event</h2>
              {/* Cleaned on the server when saved: simple formatting only */}
              <div className="flex flex-col gap-2.5 text-[14px] leading-relaxed text-ink2 [&_a[href]]:font-semibold [&_a[href]]:text-azure-strong [&_a[href]]:underline [&_blockquote]:border-l-2 [&_blockquote]:border-line [&_blockquote]:pl-3 [&_h2]:text-[16px] [&_h2]:font-extrabold [&_h2]:text-navy [&_h3]:text-[15px] [&_h3]:font-bold [&_h3]:text-navy [&_img]:rounded-lg [&_li]:my-0.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_strong]:text-navy [&_ul]:list-disc [&_ul]:pl-5" dangerouslySetInnerHTML={{ __html: e.description }} />
            </>
          )}
          <h2 className={e.description ? 'mt-2 text-[17px] font-extrabold text-navy' : 'text-[17px] font-extrabold text-navy'}>What you’ll get</h2>
          {e.outcomes.length ? (
            <ul className="list-disc space-y-1.5 pl-5 text-[14px] leading-relaxed text-ink2">{e.outcomes.map(o => <li key={o}>{o}</li>)}</ul>
          ) : <p className="text-[14px] text-ink2">{e.summary ?? 'A live session with time for your questions.'}</p>}
          {me?.registered && !over && <AskAhead eventId={e.id} />}
        </section>
        <aside className="flex flex-col gap-4">
          <section className="rounded-xl border border-line bg-white p-5">
            <h2 className="text-[17px] font-extrabold text-navy">{e.speakers.length > 1 ? 'Speakers' : 'Host'}</h2>
            <ul className="mt-3 flex flex-col gap-3">
              {e.speakers.map(s => (
                <li key={s.name} className="flex items-center gap-3">
                  {s.photo ? <img src={s.photo} alt="" className="h-10 w-10 rounded-[10px] object-cover" />
                    : <span className="flex h-10 w-10 items-center justify-center rounded-[10px] bg-accent-soft text-[13px] font-extrabold text-azure-strong">{initials(s.name)}</span>}
                  <span className="min-w-0"><b className="block text-[14px] text-navy">{s.name}</b><span className="text-[12.5px] text-muted">{[s.host ? 'Host' : null, s.title].filter(Boolean).join(' · ')}</span></span>
                </li>
              ))}
            </ul>
          </section>
          <section className="rounded-xl border border-line bg-white p-5 text-[13.5px] text-ink2">
            <h2 className="text-[17px] font-extrabold text-navy">How it works</h2>
            <ul className="mt-2 list-disc space-y-1.5 pl-5">
              <li>Join from this page; the room opens 15 minutes early.</li>
              <li>You watch and listen. Ask questions and vote on others’ in the Q&amp;A.</li>
              <li>Your camera and microphone stay off, so it works on a phone and on slow data.</li>
              {e.hasStream && <li>When the room is full, you can still register: you watch the live stream on the event page, with the same Q&amp;A and polls.</li>}
            </ul>
          </section>
        </aside>
      </div>
    </div>
  );
}

/** Send a question before the event starts */
function AskAhead({ eventId }: { eventId: string }) {
  const [text, setText] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  async function send() {
    setBusy(true);
    try { await api.post(`/events/${eventId}/questions`, { body: text }); setText(''); setSent(true); }
    catch (err: any) { notify.error(err?.response?.data?.message ?? 'Could not send the question'); }
    finally { setBusy(false); }
  }
  return (
    <div className="mt-2 flex flex-col gap-2 rounded-lg bg-subtle p-3.5">
      <label htmlFor="ask-ahead" className="text-[13px] font-bold text-navy">Ask a question ahead</label>
      <textarea id="ask-ahead" value={text} onChange={ev => { setText(ev.target.value); setSent(false); }} rows={2} maxLength={500} placeholder="What would you like the host to cover?" className="input-base resize-none" />
      <div className="flex items-center gap-3">
        <button type="button" onClick={send} disabled={busy || text.trim().length < 3} className="h-9 rounded-md bg-azure-strong px-3.5 text-[13px] font-bold text-on-accent disabled:opacity-50">{busy ? 'Sending…' : 'Send'}</button>
        {sent && <span className="text-[12.5px] text-ink2">Sent. Others can upvote it in the room.</span>}
      </div>
    </div>
  );
}
