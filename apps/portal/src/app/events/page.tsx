import type { Metadata } from 'next';
import { PublicFooter, PublicHeader } from '@/components/public/PublicChrome';
import { PublicEventList } from '@/components/events/PublicEventList';
import type { EventView } from '@/lib/events';

export const revalidate = 60;
export const metadata: Metadata = {
  title: 'Live events',
  description: 'Free and open webinars with CareerPath teachers: exam tips, past questions solved live, and your questions answered.',
};

async function events(): Promise<EventView[]> {
  try {
    const r = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/events/public`, { next: { revalidate: 60 } });
    return r.ok ? await r.json() : [];
  } catch { return []; }
}

export default async function EventsPage() {
  return (
    <div className="flex min-h-screen flex-col bg-surface">
      <PublicHeader />
      <main className="mx-auto w-full max-w-[1100px] flex-1 px-4 py-8 sm:px-8">
        <PublicEventList events={await events()} />
      </main>
      <PublicFooter />
    </div>
  );
}
