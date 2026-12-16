'use client';
import { useEffect, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Cookies from 'js-cookie';
import api from '@/lib/api';
import { TeacherPhoto } from '@/components/teachers/TeacherPhoto';

interface Speaker { name: string; title: string | null; host: boolean; photo: string | null }
export interface Promo {
  id: string; eyebrow: string | null; headline: string; body: string | null; imageUrl: string | null;
  buttonLabel: string; buttonUrl: string; countdownTo: string | null; frequency: 'ONCE' | 'DAILY' | 'EVERY'; trigger: 'DELAY' | 'SCROLL' | 'NOW';
  event: { title: string; slug: string; startsAt: string; durationMins: number } | null; speakers: Speaker[];
}

/** Pages where a popup would get in the way: learning, tests, live rooms, paying, signing in, and admin */
const QUIET = [/^\/admin/, /^\/student\/(learn|quiz|tests|live|onboarding|org-invite)/, /\/live(\/|$)/, /checkout/, /^\/(login|register|forgot|reset)/, /^\/teacher\/(courses\/[^/]+\/(builder|quiz)|live)/, /^\/tests?\//];
const KEY = (id: string) => `cpa:promo:${id}`;
const WEEK = 7 * 86_400_000;

/** Whether this person should see the promo now, from what their browser remembers */
function due(p: Promo): boolean {
  try {
    const s = JSON.parse(localStorage.getItem(KEY(p.id)) ?? '{}') as { closedAt?: number; seenAt?: number };
    if (s.closedAt && Date.now() - s.closedAt < WEEK) return false;
    if (p.frequency === 'ONCE' && s.seenAt) return false;
    if (p.frequency === 'DAILY' && s.seenAt && new Date(s.seenAt).toDateString() === new Date().toDateString()) return false;
    return true;
  } catch { return true; }
}
function remember(id: string, patch: { closedAt?: number; seenAt?: number }) {
  try { localStorage.setItem(KEY(id), JSON.stringify({ ...JSON.parse(localStorage.getItem(KEY(id)) ?? '{}'), ...patch })); } catch { /* storage blocked */ }
}

/**
 * The running promo, as a popup: a few seconds after arriving (or halfway down the page), at most as often as
 * the admin chose, never on pages where it would get in the way, and not on the page it advertises.
 */
export function PromoPopup() {
  const pathname = usePathname() ?? '/';
  const [promo, setPromo] = useState<Promo | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (QUIET.some(r => r.test(pathname))) return;
    let cancelled = false;
    const signedIn = !!Cookies.get('cpa_token');
    api.get<Promo | null>(signedIn ? '/promos/current' : '/promos/public/current?site=app')
      .then(r => { if (!cancelled && r.data && due(r.data) && !pathname.startsWith(r.data.buttonUrl.split('?')[0])) setPromo(r.data); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [pathname]);

  useEffect(() => {
    if (!promo || open) return;
    const show = () => { setOpen(true); remember(promo.id, { seenAt: Date.now() }); api.post(`/promos/public/${promo.id}/shown`).catch(() => {}); };
    if (promo.trigger === 'SCROLL') {
      const onScroll = () => {
        const el = document.scrollingElement ?? document.documentElement;
        if (el.scrollTop + window.innerHeight >= el.scrollHeight * 0.5) { window.removeEventListener('scroll', onScroll); show(); }
      };
      window.addEventListener('scroll', onScroll, { passive: true });
      return () => window.removeEventListener('scroll', onScroll);
    }
    const t = setTimeout(show, promo.trigger === 'NOW' ? 600 : 5000);
    return () => clearTimeout(t);
  }, [promo, open]);

  if (!promo || !open) return null;
  return <PromoCard promo={promo} onClose={() => { remember(promo.id, { closedAt: Date.now() }); setOpen(false); setPromo(null); }} />;
}

export function PromoCard({ promo, onClose, preview }: { promo: Promo; onClose: () => void; preview?: boolean }) {
  const router = useRouter();
  const [now, setNow] = useState(Date.now());
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    button.current?.focus();
    return () => { clearInterval(t); window.removeEventListener('keydown', esc); };
  }, [onClose]);

  function go() {
    onClose();
    if (preview) return;
    api.post(`/promos/public/${promo.id}/clicked`).catch(() => {});
    if (promo.buttonUrl.startsWith('/')) router.push(promo.buttonUrl);
    else window.location.href = promo.buttonUrl;
  }

  const title = promo.event?.title ?? promo.headline;
  const sub = promo.event && promo.headline !== promo.event.title ? promo.headline : null;
  const when = promo.event ? new Date(promo.event.startsAt) : null;
  const left = promo.countdownTo ? Math.max(0, new Date(promo.countdownTo).getTime() - now) : 0;
  const parts: [number, string][] = [[Math.floor(left / 86_400_000), 'days'], [Math.floor(left / 3_600_000) % 24, 'hours'], [Math.floor(left / 60_000) % 60, 'min'], [Math.floor(left / 1000) % 60, 'sec']];

  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-[rgba(7,20,60,0.62)] sm:items-center sm:p-6" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="promo-title" onClick={e => e.stopPropagation()}
        className="keep-light relative flex max-h-[94vh] w-full flex-col overflow-y-auto rounded-t-[26px] bg-[#FFFFFF] shadow-[0_30px_80px_rgba(0,0,0,0.45)] sm:max-w-[600px] sm:rounded-[28px]">
        <div className="relative flex flex-col gap-4 bg-[#0B36A8] bg-cover bg-center px-6 pb-7 pt-6 text-[#FFFFFF] sm:px-8 sm:pb-8 sm:pt-7"
          style={{ backgroundImage: `url(${promo.imageUrl || '/events/hero-hex.svg'})` }}>
          {promo.imageUrl && <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(7,32,97,0.35),rgba(7,32,97,0.85))]" aria-hidden />}
          <div className="relative flex items-start justify-between gap-3">
            {promo.eyebrow
              ? <span className="inline-flex items-center rounded-full bg-[rgba(255,255,255,0.18)] px-3 py-1.5 text-[11.5px] font-extrabold uppercase tracking-[0.08em]">{promo.eyebrow}</span>
              : <span />}
            <button type="button" onClick={onClose} aria-label="Close" className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-[rgba(255,255,255,0.95)] text-[18px] font-extrabold text-navy hover:bg-[#FFFFFF]">×</button>
          </div>
          <h2 id="promo-title" className="relative text-balance text-[30px] font-extrabold leading-[1.04] tracking-[-0.02em] text-[#FFFFFF] sm:text-[38px]">{title}</h2>
          {sub && <p className="relative text-[15.5px] font-semibold text-[#DCE6FF] sm:text-[17px]">{sub}</p>}
          {when && (
            <p className="relative text-[14px] font-bold text-[#FFFFFF]">
              {when.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Africa/Douala' })} · {when.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Douala' })} WAT · free, online
            </p>
          )}
          {promo.countdownTo && left > 0 && (
            <div className="relative flex gap-2" role="timer">
              {parts.map(([n, l]) => (
                <div key={l} className="flex w-[60px] flex-col items-center rounded-xl bg-[#FFFFFF] py-2 text-navy sm:w-[68px]">
                  <b className="text-[22px] font-extrabold leading-none tabular-nums sm:text-[26px]">{String(n).padStart(2, '0')}</b>
                  <span className="mt-1 text-[10.5px] font-semibold text-muted">{l}</span>
                </div>
              ))}
            </div>
          )}
          {promo.speakers.length > 0 && (
            <ul className="relative -mx-6 flex gap-3 overflow-x-auto px-6 pb-1 pt-2 sm:mx-0 sm:grid sm:grid-cols-4 sm:gap-x-3 sm:gap-y-4 sm:overflow-visible sm:px-0" aria-label="Speakers">
              {promo.speakers.map(s => (
                <li key={s.name} className="group flex w-[84px] flex-shrink-0 flex-col items-center gap-1.5 text-center sm:w-auto">
                  <TeacherPhoto src={s.photo} name={s.name} size="small" />
                  <span className="line-clamp-2 text-[11.5px] font-bold leading-tight text-[#FFFFFF]">{s.name}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="flex flex-col gap-3 px-6 pb-6 pt-5 sm:px-8 sm:pb-7">
          {promo.body && <p className="text-[14.5px] leading-relaxed text-ink2">{promo.body}</p>}
          <button ref={button} type="button" onClick={go} className="h-[52px] rounded-xl bg-azure-strong text-[16px] font-extrabold text-on-accent hover:opacity-95">{promo.buttonLabel}</button>
          <button type="button" onClick={onClose} className="h-9 text-[13.5px] font-bold text-muted hover:text-navy">Not now</button>
        </div>
      </div>
    </div>
  );
}
