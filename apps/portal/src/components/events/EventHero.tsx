import Link from 'next/link';
import { clsx } from 'clsx';

export interface HeroCard { icon: string; title: string; body: string; pill?: string }
export interface HeroAction { label: string; href?: string; onClick?: () => void; disabled?: boolean; external?: boolean }

// Same tilted stack as the dashboards' hero
const TILT = ['lg:-rotate-[2.5deg]', 'lg:ml-8 lg:-mt-1.5 lg:rotate-[1.5deg]', 'lg:ml-3 lg:-mt-1.5 lg:-rotate-1'];

function Action({ a, primary }: { a: HeroAction; primary?: boolean }) {
  const cls = primary
    ? 'inline-flex h-11 flex-1 items-center justify-center rounded-[10px] bg-white px-4 text-sm font-bold text-[#2F57C9] hover:bg-[#EAF0FF] disabled:opacity-60 lg:h-10 lg:flex-none lg:rounded-md'
    : 'inline-flex h-11 flex-shrink-0 items-center rounded-[10px] border border-white/60 px-3.5 text-sm font-semibold text-white hover:bg-white/10 lg:h-10 lg:rounded-md';
  if (a.href) return a.external
    ? <a href={a.href} target="_blank" rel="noopener noreferrer" className={cls}>{a.label}</a>
    : <Link href={a.href} className={cls}>{a.label}</Link>;
  return <button type="button" onClick={a.onClick} disabled={a.disabled} className={cls}>{a.label}</button>;
}

/** The portal's blue hero, for events: a heavy two-tone headline, actions, and tilted cards beside it */
export function EventHero({ eyebrow, lead, accent, sub, primary, secondary, cards, children }: {
  eyebrow: React.ReactNode; lead: string; accent: string; sub?: string;
  primary?: HeroAction; secondary?: HeroAction; cards: HeroCard[]; children?: React.ReactNode;
}) {
  return (
    <section className="keep-light grid items-center gap-6 overflow-hidden rounded-xl bg-[#3F6FE8] px-[18px] py-[20px] lg:grid-cols-[1.15fr_1fr] lg:px-[34px] lg:py-[30px]">
      <div className="flex min-w-0 flex-col gap-2.5 lg:gap-3.5">
        <span className="text-[12.5px] font-semibold text-navy/70 lg:text-[13px]">{eyebrow}</span>
        <h1 className="text-[28px] font-extrabold leading-[1.06] tracking-[-0.02em] text-navy [text-wrap:balance] lg:text-[clamp(32px,3.4vw,46px)] lg:leading-[1.04] lg:tracking-[-0.03em]">
          {lead}<br /><span className="text-white">{accent}</span>
        </h1>
        {sub && <p className="max-w-[480px] text-[13.5px] leading-relaxed text-navy/80 lg:text-[15px]">{sub}</p>}
        {(primary || secondary) && (
          <div className="mt-1 flex flex-wrap gap-2 lg:mt-0">
            {primary && <Action a={primary} primary />}
            {secondary && <Action a={secondary} />}
          </div>
        )}
        {children}
      </div>
      {cards.length > 0 && (
        <div className="flex flex-col gap-2.5 lg:gap-0">
          {cards.map((c, i) => (
            <div key={c.title + i} className={clsx('relative flex gap-3 rounded-[10px] bg-[#FFFDF8] px-[15px] py-[13px] shadow-[0_10px_22px_rgba(7,32,97,0.18)] lg:w-[92%]', TILT[i])}>
              <span className={clsx('flex h-[34px] w-[34px] flex-shrink-0 items-center justify-center rounded-lg text-sm font-extrabold', i === 1 ? 'bg-[#E9F1FF] text-[#2F57C9]' : 'bg-[#EAF0FF] text-[#3F6FE8]')}>{c.icon}</span>
              <span className="flex min-w-0 flex-col gap-0.5">
                <strong className="truncate text-[13.5px] text-[#072061]">{c.title}</strong>
                <span className="text-[13px] text-[#3A4A70]">{c.body}</span>
              </span>
              {c.pill && <span className="absolute -bottom-3 right-2 rounded-md border border-[#E4E9F3] bg-white px-2 py-0.5 text-xs font-bold text-[#3F6FE8]">{c.pill}</span>}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

/** A stat tile, as on the dashboards */
export function Tile({ k, v, s }: { k: string; v: React.ReactNode; s?: string }) {
  return (
    <div className="rounded-xl border border-line bg-white px-4 py-3.5">
      <p className="text-[11px] font-extrabold uppercase tracking-[0.08em] text-muted">{k}</p>
      <p className="mt-1.5 text-[24px] font-extrabold tabular-nums text-navy">{v}</p>
      {s && <p className="mt-0.5 text-xs text-muted">{s}</p>}
    </div>
  );
}
