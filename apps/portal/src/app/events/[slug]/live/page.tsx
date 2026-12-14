'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import Cookies from 'js-cookie';
import { io, Socket } from 'socket.io-client';
import { clsx } from 'clsx';
import api from '@/lib/api';
import { notify } from '@/lib/notify';
import { useAuth } from '@/hooks/useAuth';
import { SOCKET_ORIGIN } from '@/lib/images';
import { WhiteboardPanel } from '@/components/live/WhiteboardPanel';
import { EventTools } from '@/components/events/EventTools';
import { eventTime, startsIn, type EventView } from '@/lib/events';

interface Room extends EventView { role: 'host' | 'cohost' | 'attendee'; watching: number | null; canStart: boolean; opensAt: string;
  /** Registered after the places were full: watches the stream */
  overflow: boolean; stream: { id: string; url: string } | null }

/**
 * The event room. Hosts and co-hosts are on stage (they send video); everyone else watches, with Q&A and polls
 * beside the stage. Before the start it's a lobby that opens by itself.
 */
export default function EventRoomPage() {
  const { slug } = useParams<{ slug: string }>();
  const { user } = useAuth();
  const [room, setRoom] = useState<Room | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [video, setVideo] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const [board, setBoard] = useState(false);
  // Beside the stage on wide screens; on a phone it would cover the video, so it starts closed there
  const [toolsOpen, setToolsOpen] = useState(() => typeof window === 'undefined' || window.innerWidth >= 1024);
  const [busy, setBusy] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  // Watching the YouTube stream instead of the room: always for stream viewers, by choice when the room won't load
  const [useStream, setUseStream] = useState(false);
  const socketRef = useRef<Socket | null>(null);
  const host = room?.role === 'host' || room?.role === 'cohost';

  // Sign in first, then come back here
  useEffect(() => {
    if (!Cookies.get('cpa_token')) window.location.href = `/login?next=${encodeURIComponent(`/events/${slug}/live`)}`;
  }, [slug]);

  const load = useCallback(async () => {
    try {
      const r = await api.get<Room>(`/events/${slug}/room`);
      setRoom(r.data);
      if (r.data.overflow) setUseStream(true);
      if (r.data.status === 'LIVE' && !video && !r.data.overflow) {
        const t = await api.post<{ roomUrl: string; token: string }>(`/events/${r.data.id}/token`);
        setVideo(`${t.data.roomUrl}?t=${t.data.token}`);
      }
      if (r.data.status !== 'LIVE') setVideo(null);
    } catch (err: any) {
      setError(err?.response?.data?.message ?? 'You can’t join this event.');
    }
  }, [slug, video]);

  // While waiting, check every 10 seconds; once live, every 30 for the people count
  useEffect(() => {
    load();
    const t = setInterval(load, video ? 30_000 : 10_000);
    const c = setInterval(() => setNow(Date.now()), 1000);
    return () => { clearInterval(t); clearInterval(c); };
  }, [load, video]);

  // The whiteboard opens and closes for everyone when a host says so
  useEffect(() => {
    const token = Cookies.get('cpa_token');
    if (!token || !room?.id || !(video || useStream)) return;
    const socket = io(`${SOCKET_ORIGIN}/whiteboard`, { path: '/socket.io', transports: ['websocket'], auth: { token }, reconnection: true });
    socketRef.current = socket;
    socket.on('connect', () => socket.emit('whiteboard:join', { classId: `event:${room.id}` }));
    socket.on('whiteboard:toggle', (d: { open: boolean }) => setBoard(d.open));
    socket.on('whiteboard:state', (d: { open: boolean }) => setBoard(d.open));
    return () => { socket.disconnect(); socketRef.current = null; };
  }, [room?.id, video, useStream]);

  function toggleBoard() {
    const next = !board;
    setBoard(next);
    socketRef.current?.emit('whiteboard:toggle', { classId: `event:${room!.id}`, open: next });
  }
  async function start() {
    setBusy(true);
    try { await api.post(`/events/${room!.id}/start`); await load(); }
    catch (err: any) { notify.error(err?.response?.data?.message ?? 'Could not start the event'); }
    finally { setBusy(false); }
  }
  async function end() {
    setBusy(true); setConfirmEnd(false);
    try { await api.post(`/events/${room!.id}/end`); setVideo(null); await load(); }
    catch (err: any) { notify.error(err?.response?.data?.message ?? 'Could not end the event'); }
    finally { setBusy(false); }
  }

  if (error) return (
    <div className="flex min-h-screen items-center justify-center bg-surface px-6">
      <div className="w-full max-w-sm rounded-xl border border-line bg-white p-8 text-center">
        <p className="text-lg font-bold text-navy">You can’t join this event</p>
        <p className="mt-2 text-[13.5px] text-ink2">{error}</p>
        <Link href={`/events/${slug}`} className="mt-5 inline-flex h-9 items-center rounded-md bg-azure-strong px-4 text-[13.5px] font-bold text-on-accent">Go to the event page</Link>
      </div>
    </div>
  );

  const streaming = room?.status === 'LIVE' && useStream && !!room.stream;
  const live = room?.status === 'LIVE' && (!!video || streaming);
  const elapsed = live && room?.startsAt ? Math.max(0, Math.floor((now - new Date(room.startsAt).getTime()) / 1000)) : 0;
  const rb = 'inline-flex h-8 items-center rounded-lg border border-white/25 px-3 text-xs font-bold text-[#C9D5FF] hover:border-white/50 hover:text-white';

  return (
    <div className="flex h-screen w-full min-w-0 flex-col overflow-hidden bg-[#0B1736]">
      <header className="flex flex-shrink-0 flex-wrap items-center gap-2.5 border-b border-white/10 bg-[#0A1B4D] px-4 py-2.5">
        <Link href={`/events/${slug}`} aria-label="Back to the event page" className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#3F6FE8] text-xs font-black text-white">C</Link>
        <p className="min-w-0 flex-1 truncate text-sm font-bold text-white">{room?.title ?? 'Live event'}</p>
        {live && <span className="inline-flex items-center gap-1.5 rounded-full bg-[#C1352B] px-2.5 py-0.5 text-[11px] font-extrabold tracking-[0.05em] text-white">● LIVE {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, '0')}</span>}
        {live && room?.watching != null && <span className="text-xs text-[#C9D5FF]">{room.watching} in the room{room.streaming ? ` · ${room.streaming} on the stream` : ''}</span>}
        {live && room?.stream && !room.overflow && !host && <button type="button" onClick={() => setUseStream(v => !v)} className={rb}>{useStream ? 'Back to the room' : 'Room not loading? Watch the stream'}</button>}
        {live && host && <button type="button" onClick={toggleBoard} className={clsx(rb, board && 'border-[#3F6FE8] bg-[#3F6FE8] text-white')}>{board ? 'Close board' : 'Whiteboard'}</button>}
        {live && <button type="button" onClick={() => setToolsOpen(v => !v)} aria-expanded={toolsOpen} className={clsx(rb, toolsOpen && 'border-[#3F6FE8] bg-[#3F6FE8] text-white')}>Q&amp;A and polls</button>}
        {live && host && <button type="button" onClick={() => setConfirmEnd(true)} disabled={busy} className="inline-flex h-8 items-center rounded-lg bg-[#C1352B] px-3 text-xs font-bold text-white disabled:opacity-60">End event</button>}
        {!host && <Link href={`/events/${slug}`} className={rb}>Leave</Link>}
      </header>

      <div className="relative flex min-h-0 flex-1">
        <section className="flex min-w-0 flex-1 flex-col">
          {live ? (
            <div className="flex min-h-0 flex-1">
              {streaming ? (
                <div className="flex min-w-0 flex-1 flex-col bg-black">
                  <iframe src={`https://www.youtube-nocookie.com/embed/${room!.stream!.id}?autoplay=1&rel=0&modestbranding=1&playsinline=1`} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen className="min-h-0 w-full flex-1 border-0" title="Live stream" />
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-[#0A1B4D] px-4 py-2 text-xs text-[#C9D5FF]">
                    {room!.overflow ? 'The room is full, so you’re watching the live stream. Ask questions and vote in polls on the right.' : 'You’re watching the live stream.'}
                    <a href={room!.stream!.url} target="_blank" rel="noopener noreferrer" className="font-bold text-white underline">Open on YouTube</a>
                  </p>
                </div>
              ) : (
                <iframe src={video!} allow="camera; microphone; fullscreen; speaker; display-capture" className="h-full min-w-0 flex-1 border-0" title="Live event" />
              )}
              {board && user && room && (
                <div className="min-w-[300px] max-w-[560px] basis-[42%] border-l border-white/10 bg-white max-md:absolute max-md:inset-0 max-md:z-20 max-md:max-w-none">
                  <WhiteboardPanel classId={`event:${room.id}`} isTeacher={host} userId={user.id} />
                </div>
              )}
            </div>
          ) : (
            <Lobby room={room} now={now} host={host} busy={busy} onStart={start} />
          )}
        </section>
        {live && room && (
          <aside className={clsx('w-[320px] flex-shrink-0 border-l border-white/10 max-lg:absolute max-lg:inset-y-0 max-lg:right-0 max-lg:z-30 max-lg:w-[min(340px,100%)] max-lg:shadow-2xl', !toolsOpen && 'hidden')}>
            <EventTools eventId={room.id} host={host} />
          </aside>
        )}
      </div>

      {confirmEnd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(7,15,40,0.6)] px-4">
          <div className="w-full max-w-sm rounded-xl bg-white p-6">
            <p className="text-[15px] font-bold text-navy">End the event for everyone?</p>
            <p className="mt-1 text-[13px] text-ink2">The room closes and everyone leaves. The recording and the board are kept.</p>
            <div className="mt-5 flex gap-2">
              <button type="button" onClick={end} className="h-9 rounded-md bg-[#C1352B] px-4 text-[13px] font-bold text-white">End event</button>
              <button type="button" onClick={() => setConfirmEnd(false)} className="h-9 rounded-md border border-line px-4 text-[13px] font-semibold text-navy">Stay</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Lobby({ room, now, host, busy, onStart }: { room: Room | null; now: number; host: boolean; busy: boolean; onStart: () => void }) {
  const card = 'w-full max-w-[520px] rounded-xl bg-white p-8 text-center';
  if (!room) return <div className="flex flex-1 items-center justify-center text-sm text-[#C9D5FF]">Getting the room ready…</div>;
  if (room.status === 'ENDED' || room.status === 'CANCELLED') return (
    <div className="flex flex-1 items-center justify-center p-6"><div className={card}>
      <p className="text-[22px] font-extrabold text-navy">{room.status === 'CANCELLED' ? 'This event was cancelled' : 'This event has ended'}</p>
      <p className="mt-2 text-sm text-ink2">{room.status === 'CANCELLED' ? 'Sorry. Look out for the next one.' : 'Thanks for joining. The replay will be on the event page.'}</p>
      <Link href="/events" className="mt-5 inline-flex h-10 items-center rounded-md bg-azure-strong px-4 text-sm font-bold text-on-accent">See other events</Link>
    </div></div>
  );
  const soon = startsIn(room.startsAt, now);
  return (
    <div className="flex flex-1 items-center justify-center p-6"><div className={card}>
      <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-[10px] bg-accent-soft text-azure-strong">
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M15 10l5-3v10l-5-3M3 6h12v12H3z" /></svg>
      </span>
      <p className="mt-4 text-[22px] font-extrabold text-navy">{soon ? `Starts ${soon}` : host ? 'Ready when you are' : 'Waiting for the host'}</p>
      <p className="mt-1 text-sm text-ink2">{eventTime(room.startsAt)}, {room.durationMins} minutes</p>
      {host ? (
        <>
          <p className="mx-auto mt-4 max-w-[400px] text-[13.5px] text-ink2">Starting opens the room and tells everyone registered ({room.registered}{room.streaming ? `, and ${room.streaming} watching the stream` : ''}). You and your co-hosts are on stage; everyone else watches.</p>
          {room.stream && <p className="mx-auto mt-2 max-w-[400px] text-[12.5px] text-muted">Start the YouTube stream too ({room.streaming} people are waiting for it): <a href={room.stream.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-azure-strong underline">check it’s live</a>.</p>}
          <button type="button" onClick={onStart} disabled={!room.canStart || busy} className="mt-5 inline-flex h-11 items-center rounded-md bg-azure-strong px-5 text-sm font-bold text-on-accent disabled:opacity-50">
            {busy ? 'Starting…' : room.canStart ? 'Start the event' : `You can start from ${eventTime(room.opensAt)}`}
          </button>
        </>
      ) : (
        <p className="mx-auto mt-4 flex max-w-[400px] items-center justify-center gap-2 text-[13px] text-muted" aria-live="polite">
          <span className="h-2 w-2 animate-pulse rounded-full bg-azure-strong" /> {room.overflow ? 'The room is full, so you’ll watch the live stream here. Stay on this page; it opens by itself when the host starts.' : 'Stay on this page. It opens by itself when the host starts.'}
        </p>
      )}
    </div></div>
  );
}
