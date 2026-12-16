import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PublicFooter, PublicHeader } from '@/components/public/PublicChrome';
import { EventPage } from '@/components/events/EventPage';
import type { EventView } from '@/lib/events';

export const revalidate = 30;

async function load(slug: string): Promise<EventView | null> {
  try {
    const r = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/events/public/${encodeURIComponent(slug)}`, { next: { revalidate: 30 } });
    return r.ok ? await r.json() : null;
  } catch { return null; }
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const e = await load((await params).slug);
  if (!e) return { title: 'Event' };
  // What WhatsApp, Facebook and others show when the link is shared
  const when = new Date(e.startsAt).toLocaleString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Douala' });
  const description = `${when} WAT · free, online. ${e.summary ?? `A live event with ${e.speakers[0]?.name ?? 'CareerPath Africa'}.`}`;
  return {
    title: e.title, description,
    openGraph: { title: e.title, description, type: 'website', url: `/events/${e.slug}`, siteName: 'CareerPath Africa' },
    twitter: { card: 'summary', title: e.title, description },
  };
}

export default async function EventRoute({ params }: { params: Promise<{ slug: string }> }) {
  const e = await load((await params).slug);
  if (!e) notFound();
  return (
    <div className="flex min-h-screen flex-col bg-surface">
      <PublicHeader />
      <main className="mx-auto w-full max-w-[1100px] flex-1 px-4 py-8 sm:px-8">
        <EventPage initial={e} />
      </main>
      <PublicFooter />
    </div>
  );
}
