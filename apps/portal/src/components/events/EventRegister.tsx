'use client';
import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { clsx } from 'clsx';
import api, { setAuthToken } from '@/lib/api';
import { notify } from '@/lib/notify';
import { calendarLink, eventDay, eventTime, joinOpens, type EventView, type MyStatus } from '@/lib/events';
import type { EventText } from './eventText';

const TERMS_VERSION = 'draft-2026-11';

interface Country { id: string; name: string; code: string }

/** Dialling codes, to pick the country from the number as it's typed */
const DIAL: Record<string, string> = {
  '237': 'CM', '234': 'NG', '254': 'KE', '27': 'ZA', '233': 'GH', '256': 'UG', '255': 'TZ', '250': 'RW', '225': 'CI', '221': 'SN',
  '229': 'BJ', '228': 'TG', '226': 'BF', '223': 'ML', '227': 'NE', '235': 'TD', '236': 'CF', '241': 'GA', '242': 'CG', '243': 'CD',
  '240': 'GQ', '251': 'ET', '260': 'ZM', '263': 'ZW', '265': 'MW', '258': 'MZ', '264': 'NA', '267': 'BW', '231': 'LR', '232': 'SL',
  '220': 'GM', '224': 'GN', '20': 'EG', '212': 'MA', '216': 'TN', '213': 'DZ', '249': 'SD', '252': 'SO', '257': 'BI', '261': 'MG',
};
/** The visitor's time zone, for a first guess at their country before they type a number */
const ZONE: Record<string, string> = {
  'Africa/Douala': 'CM', 'Africa/Lagos': 'NG', 'Africa/Nairobi': 'KE', 'Africa/Johannesburg': 'ZA', 'Africa/Accra': 'GH', 'Africa/Kampala': 'UG',
  'Africa/Dar_es_Salaam': 'TZ', 'Africa/Kigali': 'RW', 'Africa/Abidjan': 'CI', 'Africa/Dakar': 'SN', 'Africa/Porto-Novo': 'BJ', 'Africa/Lome': 'TG',
  'Africa/Kinshasa': 'CD', 'Africa/Libreville': 'GA', 'Africa/Addis_Ababa': 'ET', 'Africa/Lusaka': 'ZM', 'Africa/Harare': 'ZW', 'Africa/Cairo': 'EG',
};
/** A country's dialling code: '237' for CM */
const dialOf = (code: string | undefined) => (code ? Object.keys(DIAL).find(k => DIAL[k] === code) ?? '' : '');
const countryFromPhone = (phone: string) => {
  const d = phone.replace(/[^\d+]/g, '');
  if (!d.startsWith('+')) return null;
  for (const len of [3, 2]) { const c = DIAL[d.slice(1, 1 + len)]; if (c) return c; }
  return null;
};
const apiError = (err: any, fallback: string) => {
  const m = err?.response?.data?.message;
  return Array.isArray(m) ? m[0] : typeof m === 'string' ? m : fallback;
};

type Step = 'form' | 'code' | 'existing';

/**
 * Registering for an event without leaving its page. Not signed in: name, email, WhatsApp and a password make the
 * account and the place together (with the emailed code every account needs). An email that already has an
 * account signs in with its password instead. Signed in: one tap. Registered: the ticket.
 */
export function EventRegister({ e, me, signedIn, t, now, onDone }: {
  e: EventView; me: MyStatus | null; signedIn: boolean; t: EventText; now: number; onDone: () => Promise<void>;
}) {
  const here = `/events/${e.slug}`;
  const live = e.status === 'LIVE';
  const over = e.status === 'ENDED' || e.status === 'CANCELLED' || new Date(e.endsAt).getTime() < now;
  const full = e.placesLeft === 0;
  const closed = full && !e.hasStream;
  const runs = me?.role === 'host' || me?.role === 'cohost';
  const [busy, setBusy] = useState(false);
  const [justMade, setJustMade] = useState(false);

  async function registerNow() {
    await api.post(`/events/${e.id}/register`);
    await onDone();
  }
  async function oneTap() {
    setBusy(true);
    try { await registerNow(); }
    catch (err) { notify.error(apiError(err, t.errors.generic)); }
    finally { setBusy(false); }
  }

  const card = 'flex min-w-0 flex-col gap-3 rounded-2xl bg-[#FFFFFF] p-5 text-ink2 shadow-[0_18px_40px_rgba(7,32,97,0.28)] sm:p-6';

  if (over) return (
    <div className={card}>
      <p className="text-[18px] font-extrabold text-navy">{e.status === 'CANCELLED' ? t.cancelled : t.ended}</p>
    </div>
  );
  if (runs) return (
    <div className={card}>
      <p className="text-[18px] font-extrabold text-navy">{t.hosting}</p>
      <Link href={`${here}/live`} className="flex h-12 items-center justify-center rounded-xl bg-azure-strong text-[15px] font-extrabold text-on-accent hover:opacity-95">{t.openRoom}</Link>
    </div>
  );
  if (me?.registered) return <Ticket e={e} me={me} t={t} now={now} justMade={justMade} onLeave={async () => { await api.delete(`/events/${e.id}/register`); await onDone(); }} />;

  const places = e.capacity != null && !full && (
    <div className="flex flex-col gap-1.5 text-[12.5px] font-semibold text-ink2">
      <div className="flex justify-between"><span>{t.placesLeft(e.placesLeft ?? 0, e.capacity)}</span><span className="text-muted">{t.room}</span></div>
      <div className="h-2 overflow-hidden rounded-full bg-accent-soft"><div className="h-full rounded-full bg-azure-strong" style={{ width: `${Math.max(3, Math.round((e.registered / e.capacity) * 100))}%` }} /></div>
    </div>
  );

  if (closed) return <div className={card}><p className="text-[18px] font-extrabold text-navy">{t.full}</p></div>;

  if (signedIn && me) {
    if (!me.canRegister) return <div className={card}><p className="text-[16px] font-bold text-navy">{me.reason}</p></div>;
    return (
      <div className={card}>
        <p className="text-[19px] font-extrabold text-navy">{t.saveSeat}</p>
        {places}
        {full && <p className="text-[13px] text-ink2">{t.roomFull}</p>}
        <button type="button" onClick={oneTap} disabled={busy} className="h-12 rounded-xl bg-azure-strong text-[15px] font-extrabold text-on-accent hover:opacity-95 disabled:opacity-60">
          {busy ? t.registering : full ? t.registerStream : t.register}
        </button>
      </div>
    );
  }
  if (signedIn) return <div className={clsx(card, 'h-[260px] animate-pulse')} />;

  return (
    <div className={card}>
      <p className="text-[19px] font-extrabold text-navy">{t.saveSeat}</p>
      {places}
      {full && <p className="text-[13px] text-ink2">{t.roomFull}</p>}
      <SignUp e={e} t={t} full={full} here={here} onRegistered={async () => { setJustMade(true); await registerNow(); }} />
    </div>
  );
}

function SignUp({ e, t, full, here, onRegistered }: { e: EventView; t: EventText; full: boolean; here: string; onRegistered: () => Promise<void> }) {
  const [step, setStep] = useState<Step>('form');
  const [f, setF] = useState({ firstName: '', lastName: '', email: '', phone: '', countryId: '', password: '', terms: false });
  const [code, setCode] = useState('');
  const [existingPassword, setExistingPassword] = useState('');
  const [countries, setCountries] = useState<Country[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF(cur => ({ ...cur, [k]: v }));
  const back = `/login?next=${encodeURIComponent(`${here}?register=1`)}`;

  useEffect(() => {
    api.get<Country[]>('/countries').then(r => {
      const list = (r.data ?? []).slice().sort((a, b) => a.name.localeCompare(b.name));
      setCountries(list);
      // A first guess from the visitor's time zone; the phone number corrects it
      const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      // Windows reports Cameroon's time zone as Lagos; a French browser there is far more likely Cameroon
      const code = zone === 'Africa/Lagos' && navigator.language.toLowerCase().startsWith('fr') ? 'CM' : ZONE[zone];
      const guess = list.find(c => c.code === code);
      if (guess) setF(cur => (cur.countryId ? cur : { ...cur, countryId: guess.id }));
    }).catch(() => {});
  }, []);
  useEffect(() => {
    if (!cooldown) return;
    const id = setTimeout(() => setCooldown(c => c - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);
  const byCode = useMemo(() => new Map(countries.map(c => [c.code, c.id])), [countries]);
  const dial = dialOf(countries.find(c => c.id === f.countryId)?.code);
  // The number as saved: the country's code, then the number without its leading 0
  const fullPhone = f.phone.trim().startsWith('+') ? f.phone.trim() : `${dial ? `+${dial} ` : ''}${f.phone.trim().replace(/^0+/, '')}`;
  function onPhone(v: string) {
    // Someone pasting a whole number with another code: switch the country to match, keep only their number
    const c = countryFromPhone(v);
    if (c && byCode.get(c)) { set('countryId', byCode.get(c)!); set('phone', v.replace(/^\s*\+\s*/, '').slice(dialOf(c).length).trim()); return; }
    set('phone', v);
  }

  async function sendCode(ev: React.FormEvent) {
    ev.preventDefault();
    setError('');
    if (!f.firstName.trim() || !f.lastName.trim()) return setError(t.errors.names);
    if (!/^\S+@\S+\.\S+$/.test(f.email.trim())) return setError(t.errors.email);
    if (f.phone.replace(/\D/g, '').length < 7) return setError(t.errors.phone);
    if (!f.countryId) return setError(t.errors.country);
    if (f.password.length < 8) return setError(t.errors.password);
    if (!f.terms) return setError(t.errors.terms);
    setBusy(true);
    try {
      const found = (await api.post<{ exists: string | null }>('/auth/register/check', { email: f.email.trim() }).catch(() => ({ data: { exists: null } }))).data.exists;
      if (found) { setStep('existing'); return; }
      await api.post('/auth/otp/send', { email: f.email.trim() });
      setCooldown(60); setStep('code');
    } catch (err) { setError(apiError(err, t.errors.generic)); }
    finally { setBusy(false); }
  }

  async function finish(ev: React.FormEvent) {
    ev.preventDefault();
    setError('');
    if (!/^\d{6}$/.test(code.trim())) return setError(t.errors.code);
    setBusy(true);
    try {
      const email = f.email.trim();
      await api.post('/auth/otp/verify', { email, code: code.trim() });
      const { data } = await api.post<{ accessToken: string }>('/auth/register/student', {
        firstName: f.firstName.trim(), lastName: f.lastName.trim(), email, phone: fullPhone, countryId: f.countryId, password: f.password,
        termsAccepted: true, termsVersion: TERMS_VERSION,
      });
      await setAuthToken(data.accessToken, true);
      await onRegistered();
    } catch (err) { setError(apiError(err, t.errors.generic)); }
    finally { setBusy(false); }
  }

  async function resend() {
    setError('');
    try { await api.post('/auth/otp/send', { email: f.email.trim() }); setCooldown(60); setCode(''); }
    catch (err) { setError(apiError(err, t.errors.generic)); }
  }

  async function signInAndRegister(ev: React.FormEvent) {
    ev.preventDefault();
    setError('');
    setBusy(true);
    try {
      const { data } = await api.post<{ accessToken?: string; twoStep?: boolean }>('/auth/login', { email: f.email.trim(), password: existingPassword });
      // Accounts with a second sign-in step finish on the sign-in page, then come back registered
      if (!data.accessToken) { window.location.href = back; return; }
      await setAuthToken(data.accessToken, true);
      await onRegistered();
    } catch (err) { setError(apiError(err, t.errors.generic)); }
    finally { setBusy(false); }
  }

  const input = 'h-11 w-full min-w-0 rounded-lg border border-line bg-[#FFFFFF] px-3 text-[14.5px] text-navy placeholder:text-muted/70 focus:border-azure-strong focus:outline-none focus:ring-2 focus:ring-accent-soft';
  const lab = 'flex min-w-0 flex-col gap-1 text-[12.5px] font-bold text-navy';
  const primary = 'h-12 rounded-xl bg-azure-strong text-[15px] font-extrabold text-on-accent hover:opacity-95 disabled:opacity-60';
  const err = error && <p role="alert" className="rounded-lg bg-[#FDECEA] px-3 py-2 text-[13px] font-semibold text-[#A32A21]">{error}</p>;

  if (step === 'code') return (
    <form onSubmit={finish} className="flex flex-col gap-3">
      <p className="text-[15px] font-extrabold text-navy">{t.codeTitle}</p>
      <p className="text-[13px]">{t.codeSent(f.email.trim())}</p>
      <label className={lab}>{t.code}
        <input value={code} onChange={ev => setCode(ev.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" autoFocus placeholder="123456" className={clsx(input, 'text-center text-[22px] font-extrabold tracking-[0.4em]')} />
      </label>
      {err}
      <button type="submit" disabled={busy} className={primary}>{busy ? t.registering : t.confirm}</button>
      <div className="flex flex-wrap justify-between gap-2 text-[12.5px] font-semibold">
        <button type="button" onClick={resend} disabled={cooldown > 0} className="text-azure-strong disabled:text-muted">{cooldown > 0 ? t.resendIn(cooldown) : t.resend}</button>
        <button type="button" onClick={() => { setStep('form'); setCode(''); setError(''); }} className="text-muted hover:text-navy">{t.changeEmail}</button>
      </div>
    </form>
  );

  if (step === 'existing') return (
    <form onSubmit={signInAndRegister} className="flex flex-col gap-3">
      <p className="text-[15px] font-extrabold text-navy">{t.existingTitle}</p>
      <p className="text-[13px]">{t.existingText} <b className="text-navy">{f.email.trim()}</b></p>
      <label className={lab}>{t.yourPassword}
        <input type="password" value={existingPassword} onChange={ev => setExistingPassword(ev.target.value)} autoComplete="current-password" autoFocus className={input} />
      </label>
      {err}
      <button type="submit" disabled={busy || !existingPassword} className={primary}>{busy ? t.registering : t.signInRegister}</button>
      <div className="flex flex-wrap justify-between gap-2 text-[12.5px] font-semibold">
        <Link href={back} className="text-azure-strong">{t.otherWay}</Link>
        <button type="button" onClick={() => { setStep('form'); setError(''); }} className="text-muted hover:text-navy">{t.changeEmail}</button>
      </div>
    </form>
  );

  return (
    <form onSubmit={sendCode} className="flex flex-col gap-3" noValidate>
      <div className="grid grid-cols-2 gap-2.5">
        <label className={lab}>{t.first}<input value={f.firstName} onChange={ev => set('firstName', ev.target.value)} autoComplete="given-name" className={input} /></label>
        <label className={lab}>{t.last}<input value={f.lastName} onChange={ev => set('lastName', ev.target.value)} autoComplete="family-name" className={input} /></label>
      </div>
      <label className={lab}>{t.email}<input type="email" value={f.email} onChange={ev => set('email', ev.target.value)} autoComplete="email" placeholder="you@example.com" className={input} /></label>
      <label className={lab}>{t.country}
        <select value={f.countryId} onChange={ev => set('countryId', ev.target.value)} autoComplete="country" className={clsx(input, 'px-2')}>
          <option value="">…</option>
          {countries.map(c => <option key={c.id} value={c.id}>{c.name}{dialOf(c.code) ? ` (+${dialOf(c.code)})` : ''}</option>)}
        </select>
      </label>
      <label className={lab}><span>{t.phone} <span className="font-medium text-muted">· {t.phoneHint}</span></span>
        <span className="flex min-w-0">
          {/* The chosen country's code, fixed: people type only their own number */}
          <span className="flex h-11 flex-shrink-0 items-center rounded-l-lg border border-r-0 border-line bg-subtle px-3 text-[14.5px] font-bold text-navy" aria-hidden>{dial ? `+${dial}` : '+'}</span>
          <input type="tel" value={f.phone} onChange={ev => onPhone(ev.target.value)} autoComplete="tel-national" placeholder="6 77 00 00 00" aria-label={`${t.phone}${dial ? ` (+${dial})` : ''}`} className={clsx(input, 'rounded-l-none')} />
        </span>
      </label>
      <label className={lab}><span>{t.password} <span className="font-medium text-muted">· {t.passwordHint}</span></span><input type="password" value={f.password} onChange={ev => set('password', ev.target.value)} autoComplete="new-password" className={input} /></label>
      <label className="flex items-start gap-2 text-[12.5px] text-ink2">
        <input type="checkbox" checked={f.terms} onChange={ev => set('terms', ev.target.checked)} className="mt-0.5 h-4 w-4 flex-shrink-0 accent-[#3F6FE8]" />
        <span>{t.terms[0]}<Link href="/legal/terms" target="_blank" className="font-semibold text-azure-strong underline">{t.terms[1]}</Link>{t.terms[2]}<Link href="/legal/privacy" target="_blank" className="font-semibold text-azure-strong underline">{t.terms[3]}</Link></span>
      </label>
      {err}
      <button type="submit" disabled={busy} className={primary}>{busy ? t.registering : full ? t.registerStream : t.register}</button>
      <p className="text-center text-[12px] text-muted">{t.alsoAccount} {t.haveAccount} <Link href={`/login?next=${encodeURIComponent(`${here}?register=1`)}`} className="font-bold text-azure-strong">{t.signIn}</Link></p>
    </form>
  );
}

/** After registering: the place, in CareerPath blue and white, with the calendar and an invite to pass on */
function Ticket({ e, me, t, now, justMade, onLeave }: { e: EventView; me: MyStatus; t: EventText; now: number; justMade: boolean; onLeave: () => Promise<void> }) {
  const [leaving, setLeaving] = useState(false);
  const live = e.status === 'LIVE';
  const canJoin = live || now >= joinOpens(e).getTime();
  const url = typeof window !== 'undefined' ? `${window.location.origin}/events/${e.slug}` : `/events/${e.slug}`;
  const day = `${eventDay(e.startsAt)}, ${eventTime(e.startsAt)}`;
  const tick = (text: string) => (
    <p className="flex items-center gap-2.5 text-[13.5px] font-semibold text-navy">
      <span className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-azure-strong text-[11px] font-extrabold text-on-accent" aria-hidden>✓</span>{text}
    </p>
  );
  return (
    <div className="flex min-w-0 flex-col overflow-hidden rounded-2xl bg-[#FFFFFF] text-ink2 shadow-[0_18px_40px_rgba(7,32,97,0.28)]">
      <div className="flex flex-col gap-1 bg-accent-soft px-5 py-4 sm:px-6">
        <span className="text-[11px] font-extrabold uppercase tracking-[0.1em] text-azure-strong">{t.yourPlace}</span>
        <span className="text-[17px] font-extrabold text-navy">{day}</span>
        <span className="text-[12.5px] text-ink2">{me.overflow ? t.onStream : t.joinFromHere}</span>
      </div>
      <div className="flex flex-col gap-3 border-t-2 border-dashed border-line px-5 py-4 sm:px-6">
        {tick(me.overflow ? t.streamSaved : t.placeSaved)}
        {justMade && tick(t.accountReady)}
        {canJoin
          ? <Link href={`/events/${e.slug}/live`} className="flex h-12 items-center justify-center rounded-xl bg-azure-strong text-[15px] font-extrabold text-on-accent hover:opacity-95">{me.overflow ? t.joinWatch : t.join}</Link>
          : <p className="rounded-xl bg-subtle py-3 text-center text-[13px] font-bold text-ink2">{t.joinOpens(eventTime(joinOpens(e).toISOString()))}</p>}
        <a href={calendarLink(e)} target="_blank" rel="noopener noreferrer" className="flex h-11 items-center justify-center rounded-xl border border-line text-[14px] font-bold text-navy hover:bg-subtle">{t.addCalendar}</a>
        <a href={`https://wa.me/?text=${encodeURIComponent(t.inviteText(e.title, day, url))}`} target="_blank" rel="noopener noreferrer" className="flex h-11 items-center justify-center gap-2 rounded-xl border-2 border-azure-strong text-[14px] font-extrabold text-azure-strong hover:bg-accent-soft">
          <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3z" /></svg>
          {t.invite}
        </a>
        <button type="button" disabled={leaving} onClick={async () => { setLeaving(true); try { await onLeave(); } finally { setLeaving(false); } }} className="self-center text-[12.5px] font-semibold text-muted underline hover:text-navy disabled:opacity-50">
          {me.overflow ? t.unregister : t.giveUp}
        </button>
      </div>
    </div>
  );
}
