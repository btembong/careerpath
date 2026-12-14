'use client';
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import api from '@/lib/api';
import { notify } from '@/lib/notify';
import { Topbar } from '@/components/layout/Topbar';
import { EventHero, Tile } from './EventHero';
import { EventRow } from './EventRow';
import { calendarLink, eventDay, eventTime, joinOpens, startsIn, type EventView } from '@/lib/events';

interface Mine { upcoming: EventView[]; past: EventView[]; hosting: EventView[]; open: EventView[]; attended: number }

const pillBtn = 'inline-flex h-8 flex-shrink-0 items-center rounded-md px-3 text-[12.5px] font-bold';

/** A signed-in person's events: what's next for them, what they host, and what else they can join */
export function MyEvents() {
  const [d, setD] = useState<Mine | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const load = useCallback(() => api.get<Mine>('/events/mine').then(r => setD(r.data)).catch(() => notify.error('Could not load events')), []);
  useEffect(() => { load(); const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, [load]);

  async function register(e: EventView) {
    setBusy(e.id);
    try { await api.post(`/events/${e.id}/register`); notify.success('You’re registered'); await load(); }
    catch (err: any) { notify.error(err?.response?.data?.message ?? 'Could not register'); }
    finally { setBusy(null); }
  }

  if (!d) return (<><Topbar title="Events" /><div className="p-4 lg:p-7"><div className="h-[230px] animate-pulse rounded-xl bg-[#3F6FE8]/70" /></div></>);

  const hostingNext = d.hosting.find(e => e.status !== 'ENDED' && new Date(e.endsAt).getTime() > now);
  const next = d.upcoming[0];
  const canJoin = (e: EventView) => e.status === 'LIVE' || now >= joinOpens(e).getTime();

  return (
    <>
      <Topbar title="Events" subtitle="Webinars and open classes you can join" />
      <div className="flex flex-col gap-5 p-4 lg:p-7">
        {hostingNext ? (
          <EventHero
            eyebrow={hostingNext.status === 'LIVE' ? 'You’re live' : `You’re hosting · ${startsIn(hostingNext.startsAt, now) ?? 'now'}`}
            lead={hostingNext.title} accent={hostingNext.status === 'LIVE' ? 'Live now.' : `${eventDay(hostingNext.startsAt)}.`}
            sub={`${eventTime(hostingNext.startsAt)}, ${hostingNext.durationMins} minutes. You can open the room 30 minutes before.`}
            primary={{ label: hostingNext.status === 'LIVE' ? 'Back to the room' : 'Open the room', href: `/events/${hostingNext.slug}/live` }}
            secondary={{ label: 'Event page', href: `/events/${hostingNext.slug}` }}
            cards={[{ icon: '●', title: `${hostingNext.registered} registered`, body: hostingNext.placesLeft == null ? 'No place limit' : `${hostingNext.placesLeft} places left` }, { icon: '?', title: 'Questions come in early', body: 'People can ask before it starts' }]}
          />
        ) : next ? (
          <EventHero
            eyebrow={next.status === 'LIVE' ? 'Live now' : `Starts ${startsIn(next.startsAt, now) ?? 'now'}`}
            lead={next.title} accent={next.status === 'LIVE' ? 'Join now.' : `${eventDay(next.startsAt)}, ${eventTime(next.startsAt)}.`}
            sub="You’re registered. We’ll remind you the day before and just before. Join opens 15 minutes early."
            primary={canJoin(next) ? { label: next.status === 'LIVE' ? 'Join now' : 'Join', href: `/events/${next.slug}/live` } : { label: `Join opens ${eventTime(joinOpens(next).toISOString())}`, disabled: true }}
            secondary={{ label: 'Add to calendar', href: calendarLink(next), external: true }}
            cards={[{ icon: '?', title: 'Ask ahead', body: 'Send a question from the event page' }, { icon: '✉', title: 'Reminders on', body: 'By email and on your phone' }]}
          />
        ) : (
          <EventHero eyebrow="Events" lead="Learn live with" accent="real teachers." sub="Webinars and open classes: exam tips, past questions solved live, your questions answered. Register for one below." cards={[]} />
        )}

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile k="Registered" v={d.upcoming.length} s="upcoming events" />
          <Tile k="Attended" v={d.attended} s="events joined" />
          <Tile k="Hosting" v={d.hosting.filter(e => new Date(e.endsAt).getTime() > now).length} s="as host or co-host" />
          <Tile k="Open to join" v={d.open.length} s="coming up" />
        </div>

        {d.hosting.length > 0 && (
          <section className="rounded-xl border border-line bg-white px-5 py-3">
            <h2 className="py-2 text-[17px] font-extrabold text-navy">You’re hosting</h2>
            {d.hosting.map(e => <EventRow key={e.id} e={e} href={`/events/${e.slug}`} tag={e.status === 'DRAFT' ? 'Draft' : e.status === 'ENDED' ? 'Ended' : undefined}
              action={e.status !== 'ENDED' && e.status !== 'DRAFT' ? <Link href={`/events/${e.slug}/live`} className={`${pillBtn} bg-azure-strong text-on-accent`}>Open the room</Link> : undefined} />)}
          </section>
        )}

        <section className="rounded-xl border border-line bg-white px-5 py-3">
          <h2 className="py-2 text-[17px] font-extrabold text-navy">Registered</h2>
          {d.upcoming.length ? d.upcoming.map(e => <EventRow key={e.id} e={e} href={`/events/${e.slug}`}
            action={canJoin(e) ? <Link href={`/events/${e.slug}/live`} className={`${pillBtn} bg-azure-strong text-on-accent`}>{e.status === 'LIVE' ? 'Join now' : 'Join'}</Link>
              : <a href={calendarLink(e)} target="_blank" rel="noopener noreferrer" className={`${pillBtn} border border-line text-navy hover:bg-subtle`}>Add to calendar</a>} />)
            : <p className="pb-3 text-[13.5px] text-ink2">Nothing yet. Register for an event below.</p>}
        </section>

        <section className="rounded-xl border border-line bg-white px-5 py-3">
          <h2 className="py-2 text-[17px] font-extrabold text-navy">Coming up</h2>
          {d.open.length ? d.open.map(e => <EventRow key={e.id} e={e} href={`/events/${e.slug}`}
            action={e.placesLeft === 0 && !e.hasStream ? <span className={`${pillBtn} bg-subtle text-muted`}>Full</span>
              : <button type="button" onClick={() => register(e)} disabled={busy === e.id} className={`${pillBtn} border border-azure-strong text-azure-strong hover:bg-accent-soft disabled:opacity-50`}>{busy === e.id ? 'Registering…' : e.placesLeft === 0 ? 'Watch the stream' : 'Register'}</button>} />)
            : <p className="pb-3 text-[13.5px] text-ink2">No other events scheduled right now.</p>}
        </section>

        {d.past.length > 0 && (
          <section className="rounded-xl border border-line bg-white px-5 py-3">
            <h2 className="py-2 text-[17px] font-extrabold text-navy">Past events</h2>
            {d.past.map(e => <EventRow key={e.id} e={e} href={`/events/${e.slug}`} tag={e.joinedAt ? 'Attended' : 'Missed'} />)}
          </section>
        )}
        <p className="text-[12.5px] text-muted">Times are in your own time zone.</p>
      </div>
    </>
  );
}
