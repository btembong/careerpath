'use client';
import { useCallback, useEffect, useState } from 'react';
import Cookies from 'js-cookie';
import { clsx } from 'clsx';
import api from '@/lib/api';
import { notify } from '@/lib/notify';
import { useAuth } from '@/hooks/useAuth';
import { TeacherPhoto } from '@/components/teachers/TeacherPhoto';
import { eventTime, zone, type EventView, type MyStatus } from '@/lib/events';
import { EventRegister } from './EventRegister';
import { EVENT_TEXT, listOf, type EventText, type Lang } from './eventText';

const WAT = 'Africa/Douala';
const watTime = (d: string) => new Date(d).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: WAT });
const upFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const watDay = (d: string, lang: Lang) => upFirst(new Date(d).toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: WAT }));
const watWeekday = (d: string, lang: Lang) => new Date(d).toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'en-GB', { weekday: 'long', timeZone: WAT });

/**
 * One event's page: what it is, when (in Cameroon time and the visitor's own), who speaks, and registering without
 * leaving the page. After registering, the page becomes the visitor's ticket.
 */
export function EventPage({ initial }: { initial: EventView }) {
  const [e, setE] = useState(initial);
  const [me, setMe] = useState<MyStatus | null>(null);
  const [signedIn, setSignedIn] = useState(false);
  const [lang, setLang] = useState<Lang>('en');
  const { user } = useAuth();
  // Times depend on the visitor's zone, so the page draws them only in the browser
  const [now, setNow] = useState(0);
  const t = EVENT_TEXT[lang] as EventText;

  const refresh = useCallback(async () => {
    const has = !!Cookies.get('cpa_token');
    setSignedIn(has);
    const [ev, st] = await Promise.all([
      api.get<EventView>(`/events/public/${e.slug}`).then(r => r.data).catch(() => null),
      has ? api.get<MyStatus>(`/events/${e.slug}/me`).then(r => r.data).catch(() => null) : Promise.resolve(null),
    ]);
    if (ev) setE(ev);
    setMe(st);
  }, [e.slug]);

  useEffect(() => {
    setLang(Cookies.get('cpa_locale') === 'fr' ? 'fr' : 'en');
    setNow(Date.now());
    refresh();
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [refresh]);

  // Back from signing in with ?register=1: register straight away, so nobody has to press Register twice
  useEffect(() => {
    if (!me || me.registered || !me.canRegister || typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    if (url.searchParams.get('register') !== '1') return;
    url.searchParams.delete('register');
    window.history.replaceState(null, '', url.pathname + url.search);
    api.post(`/events/${e.id}/register`).then(refresh).catch(err => notify.error(err?.response?.data?.message ?? 'Could not register'));
  }, [me, e.id, refresh]);

  function switchLang(next: Lang) {
    setLang(next);
    Cookies.set('cpa_locale', next, { expires: 365, sameSite: 'lax' });
  }

  if (!now) return <div className="h-[420px] animate-pulse rounded-2xl bg-[#1A58C6]" aria-label="Loading" />;

  const live = e.status === 'LIVE';
  const over = e.status === 'ENDED' || e.status === 'CANCELLED' || new Date(e.endsAt).getTime() < now;
  const registered = !!me?.registered;
  const localDiffers = new Date(e.startsAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) !== watTime(e.startsAt);
  const people = e.registered + (e.streaming ?? 0);
  const firstName = (user as { firstName?: string | null } | null)?.firstName ?? '';
  const tags = [e.programme, e.subject].filter(Boolean).join(' · ') || t.liveEvent;
  const pill = registered && !over ? t.youreIn : live ? t.liveNow : over ? (e.status === 'CANCELLED' ? t.cancelled : t.ended) : `${tags} · ${t.free} · ${t.online}`;

  return (
    <div className="flex flex-col gap-6">
      <section className="keep-light relative overflow-hidden rounded-2xl bg-[#0B36A8] bg-cover bg-center text-[#FFFFFF]" style={{ backgroundImage: 'url(/events/hero-hex.svg)' }}>
        <div className="grid gap-7 px-5 py-7 sm:px-8 sm:py-9 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:items-start lg:gap-10 lg:px-10 lg:py-11">
          <div className="flex min-w-0 flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="inline-flex items-center rounded-full bg-[rgba(255,255,255,0.16)] px-3 py-1.5 text-[11.5px] font-extrabold uppercase tracking-[0.08em]">{pill}</span>
              <div className="flex overflow-hidden rounded-lg border border-[rgba(255,255,255,0.35)] text-[11.5px] font-extrabold" role="group" aria-label="Language">
                {(['en', 'fr'] as const).map(l => (
                  <button key={l} type="button" onClick={() => switchLang(l)} aria-pressed={lang === l}
                    className={clsx('px-2.5 py-1 uppercase', lang === l ? 'bg-[#FFFFFF] text-azure-strong' : 'text-[#FFFFFF] hover:bg-[rgba(255,255,255,0.12)]')}>{l}</button>
                ))}
              </div>
            </div>
            <h1 className="text-balance text-[30px] text-[#FFFFFF] font-extrabold leading-[1.05] tracking-[-0.02em] sm:text-[40px] lg:text-[46px]">
              {registered && !over ? t.seeYou(firstName, watWeekday(e.startsAt, lang)) : e.title}
            </h1>
            <p className="max-w-[56ch] text-[15.5px] font-semibold leading-relaxed text-[#DCE6FF] sm:text-[17px]">
              {registered && !over ? t.reminders : e.summary}
            </p>
            <div className="flex flex-wrap gap-2.5">
              <Chip big={watDay(e.startsAt, lang)} small={`${watTime(e.startsAt)} · ${t.camTime}`} />
              <Chip big={t.minutes(e.durationMins)} small={t.onAnyDevice} />
              {localDiffers && <Chip big={`${t.yourTime}: ${eventTime(e.startsAt)}`} small={zone()} />}
            </div>
            {!over && !live && <Countdown to={e.startsAt} now={now} t={t} />}
            {live && <span className="inline-flex w-fit items-center gap-2 rounded-lg bg-[#C1352B] px-3 py-1.5 text-[13px] font-extrabold"><span className="h-2 w-2 animate-pulse rounded-full bg-[#FFFFFF]" />{t.liveNow}</span>}
            {!over && (e.countries?.length ?? 0) > 0 && (
              <p className="text-[13.5px] font-semibold text-[#DCE6FF]">{t.comingFrom(people, listOf(e.countries!, t.and))}</p>
            )}
          </div>
          <EventRegister e={e} me={me} signedIn={signedIn} t={t} now={now} onDone={refresh} />
        </div>
      </section>

      {e.speakers.length > 0 && (
        <section className="flex flex-col gap-4 rounded-2xl border border-line bg-white p-5 sm:p-7">
          <h2 className="text-[20px] font-extrabold text-navy">{e.speakers.length > 1 ? t.speakers : t.host}</h2>
          <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-4">
            {e.speakers.map(s => (
              <li key={s.name} className="group flex min-w-0 flex-col items-center gap-3 text-center">
                <TeacherPhoto src={s.photo} name={s.name} />
                <span className="flex min-w-0 flex-col gap-0.5">
                  <b className="text-[14.5px] leading-snug text-navy">{s.name}</b>
                  <span className="text-[12.5px] leading-snug text-muted">{s.host ? `${t.host}${s.title ? ` · ${s.title}` : ''}` : s.title}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          {e.description && (
            <section className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-5 sm:p-7">
              <h2 className="text-[20px] font-extrabold text-navy">{t.about}</h2>
              {/* Cleaned on the server when saved: simple formatting only */}
              <div className="flex flex-col gap-2.5 text-[15px] leading-relaxed text-ink2 [&_a[href]]:font-semibold [&_a[href]]:text-azure-strong [&_a[href]]:underline [&_blockquote]:border-l-2 [&_blockquote]:border-line [&_blockquote]:pl-3 [&_h2]:text-[17px] [&_h2]:font-extrabold [&_h2]:text-navy [&_h3]:text-[16px] [&_h3]:font-bold [&_h3]:text-navy [&_img]:rounded-lg [&_li]:my-0.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_strong]:text-navy [&_ul]:list-disc [&_ul]:pl-5" dangerouslySetInnerHTML={{ __html: e.description }} />
            </section>
          )}
          {(e.agenda?.length ?? 0) > 0 && (
            <section className="flex flex-col gap-2 rounded-2xl border border-line bg-white p-5 sm:p-7">
              <h2 className="mb-1 text-[20px] font-extrabold text-navy">{t.programme}</h2>
              <ol className="flex flex-col">
                {e.agenda!.map((a, i) => (
                  <li key={i} className="grid grid-cols-[64px_minmax(0,1fr)] gap-3 border-t border-dashed border-line py-3 first:border-t-0 first:pt-1">
                    <span className="text-[14px] font-extrabold tabular-nums text-azure-strong">{a.time}</span>
                    <span className="text-[14.5px] text-ink2">{a.text}</span>
                  </li>
                ))}
              </ol>
            </section>
          )}
          {e.outcomes.length > 0 && (
            <section className="flex flex-col gap-3 rounded-2xl border border-line bg-white p-5 sm:p-7">
              <h2 className="text-[20px] font-extrabold text-navy">{t.youGet}</h2>
              <ul className="flex flex-col gap-2">
                {e.outcomes.map(o => (
                  <li key={o} className="flex gap-2.5 text-[15px] text-ink2"><span className="mt-[7px] h-2 w-2 flex-shrink-0 rotate-45 rounded-[2px] bg-azure-strong" aria-hidden />{o}</li>
                ))}
              </ul>
            </section>
          )}
          {registered && !over && <AskAhead eventId={e.id} lang={lang} />}
        </div>
        <section className="flex h-fit flex-col gap-3 rounded-2xl border border-line bg-white p-5 sm:p-7">
          <h2 className="text-[20px] font-extrabold text-navy">{t.goodToKnow}</h2>
          {(e.hasStream ? t.faq : t.faqNoStream).map(([q, a]) => (
            <div key={q} className="flex flex-col gap-1 rounded-xl bg-subtle px-4 py-3">
              <b className="text-[14px] text-navy">{q}</b>
              <p className="text-[13.5px] leading-relaxed text-ink2">{a}</p>
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}

function Chip({ big, small }: { big: string; small: string }) {
  return (
    <div className="flex min-w-0 flex-col rounded-xl bg-[rgba(7,32,97,0.32)] px-3.5 py-2.5 backdrop-blur-sm">
      <b className="text-[14.5px] text-[#FFFFFF]">{big}</b>
      <span className="text-[12px] text-[#DCE6FF]">{small}</span>
    </div>
  );
}

function Countdown({ to, now, t }: { to: string; now: number; t: EventText }) {
  const left = Math.max(0, new Date(to).getTime() - now);
  const parts: [number, string][] = [
    [Math.floor(left / 86_400_000), t.days], [Math.floor(left / 3_600_000) % 24, t.hours],
    [Math.floor(left / 60_000) % 60, t.min], [Math.floor(left / 1000) % 60, t.sec],
  ];
  return (
    <div className="flex gap-2" role="timer" aria-label={parts.map(([n, l]) => `${n} ${l}`).join(', ')}>
      {parts.map(([n, l]) => (
        <div key={l} className="flex w-[62px] flex-col items-center rounded-xl bg-[#FFFFFF] py-2 text-navy sm:w-[70px]">
          <b className="text-[24px] font-extrabold leading-none tabular-nums sm:text-[28px]">{String(n).padStart(2, '0')}</b>
          <span className="mt-1 text-[11px] font-semibold text-muted">{l}</span>
        </div>
      ))}
    </div>
  );
}

/** Send a question before the event starts */
function AskAhead({ eventId, lang }: { eventId: string; lang: Lang }) {
  const [text, setText] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const fr = lang === 'fr';
  async function send() {
    setBusy(true);
    try { await api.post(`/events/${eventId}/questions`, { body: text }); setText(''); setSent(true); }
    catch (err: any) { notify.error(err?.response?.data?.message ?? 'Could not send the question'); }
    finally { setBusy(false); }
  }
  return (
    <section className="flex flex-col gap-2.5 rounded-2xl border border-line bg-white p-5 sm:p-7">
      <label htmlFor="ask-ahead" className="text-[20px] font-extrabold text-navy">{fr ? 'Posez une question à l’avance' : 'Ask a question ahead'}</label>
      <textarea id="ask-ahead" value={text} onChange={ev => { setText(ev.target.value); setSent(false); }} rows={2} maxLength={500} placeholder={fr ? 'Que voulez-vous que l’hôte aborde ?' : 'What would you like the host to cover?'} className="input-base resize-none" />
      <div className="flex items-center gap-3">
        <button type="button" onClick={send} disabled={busy || text.trim().length < 3} className="h-10 rounded-lg bg-azure-strong px-4 text-[13.5px] font-bold text-on-accent disabled:opacity-50">{busy ? '…' : fr ? 'Envoyer' : 'Send'}</button>
        {sent && <span className="text-[13px] text-ink2">{fr ? 'Envoyé. D’autres pourront le soutenir dans la salle.' : 'Sent. Others can upvote it in the room.'}</span>}
      </div>
    </section>
  );
}
