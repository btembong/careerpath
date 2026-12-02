import Link from 'next/link';
import { clsx } from 'clsx';
import { eventTime, placesLine, type EventView } from '@/lib/events';

/** One event in a list: a date block, what it is, and where it goes */
export function EventRow({ e, href, action, tag }: { e: EventView; href: string; action?: React.ReactNode; tag?: string }) {
  const d = new Date(e.startsAt);
  const live = e.status === 'LIVE';
  return (
    <div className="flex items-center gap-4 border-t border-line py-3.5 first:border-t-0">
      <Link href={href} className={clsx('flex h-[58px] w-[58px] flex-shrink-0 flex-col items-center justify-center rounded-[10px]', live ? 'bg-[#3F6FE8] text-white' : 'bg-accent-soft text-navy')}>
        <span className="text-[11px] font-bold uppercase tracking-[0.06em]">{live ? 'Live' : d.toLocaleDateString('en-GB', { month: 'short' })}</span>
        <span className="text-[22px] font-extrabold leading-none">{live ? '●' : d.getDate()}</span>
      </Link>
      <Link href={href} className="min-w-0 flex-1">
        <p className="truncate text-[15px] font-bold text-navy">{e.title}</p>
        <p className="mt-0.5 truncate text-[12.5px] text-muted">
          {[d.toLocaleDateString('en-GB', { weekday: 'short' }) + ' ' + eventTime(e.startsAt), e.speakers.find(s => s.host)?.name, [e.programme, e.subject].filter(Boolean).join(' · '), placesLine(e)].filter(Boolean).join(' · ')}
        </p>
      </Link>
      {tag && <span className="hidden flex-shrink-0 rounded-md bg-subtle px-2 py-0.5 text-xs font-bold text-azure-strong sm:inline">{tag}</span>}
      {action}
    </div>
  );
}
