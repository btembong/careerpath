'use client';
import { useEffect, useState } from 'react';
import { EventHero } from './EventHero';
import { EventRow } from './EventRow';
import { eventDay, eventTime, placesLine, startsIn, type EventView } from '@/lib/events';

/** The public events page: the next event up front, then everything else coming up */
export function PublicEventList({ events }: { events: EventView[] }) {
  // Times are in the visitor's own zone: drawn only in the browser, as the server's zone differs
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const [next, ...rest] = events;
  if (!ready) return <div className="h-[300px] animate-pulse rounded-xl bg-[#3F6FE8]/70" aria-label="Loading" />;
  return (
    <div className="flex flex-col gap-6">
      {next ? (
        <EventHero
          eyebrow={next.status === 'LIVE' ? 'Live now' : `Next event · ${startsIn(next.startsAt) ?? 'starting'}`}
          lead={next.title}
          accent={next.status === 'LIVE' ? 'Join now.' : `${eventDay(next.startsAt)}.`}
          sub={next.summary ?? `${eventTime(next.startsAt)}, ${next.durationMins} minutes, online.`}
          primary={{ label: next.status === 'LIVE' ? 'Join' : 'See the event', href: `/events/${next.slug}` }}
          cards={[
            { icon: '●', title: placesLine(next), body: next.access === 'STUDENTS' ? 'For CareerPath students' : 'Free to join' },
            ...(next.speakers[0] ? [{ icon: next.speakers[0].name.slice(0, 1), title: next.speakers[0].name, body: next.speakers[0].title ?? 'Host' }] : []),
            { icon: '▶', title: 'Replay afterwards', body: 'Watch again with the board and slides' },
          ]}
        />
      ) : (
        <EventHero eyebrow="Live events" lead="Learn live with" accent="real teachers." sub="Exam tips, past questions solved on the board, and your questions answered. New events are announced here." cards={[]} primary={{ label: 'Browse courses', href: '/courses' }} />
      )}
      <section className="rounded-xl border border-line bg-white px-5 py-3">
        <h2 className="py-2 text-[17px] font-extrabold text-navy">Coming up</h2>
        {rest.length ? rest.map(e => <EventRow key={e.id} e={e} href={`/events/${e.slug}`} />) : (
          <p className="pb-3 text-[13.5px] text-ink2">{next ? 'Nothing else scheduled yet. Check back soon.' : 'No events are scheduled right now.'}</p>
        )}
      </section>
    </div>
  );
}
