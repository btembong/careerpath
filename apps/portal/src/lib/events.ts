/** Live events (webinars, open classes): the shapes the API returns, and small helpers */
export interface EventSpeaker { name: string; title: string | null; host: boolean; photo: string | null }
export interface EventView {
  id: string; slug: string; title: string; summary: string | null; outcomes: string[];
  /** About this event: cleaned rich text from the admin form */
  description: string | null;
  /** The running order, when the admin has filled it in */
  agenda?: { time: string; text: string }[];
  /** Where registered people come from (top 3), once at least 5 have registered */
  countries?: string[];
  programme: string | null; subject: string | null;
  startsAt: string; endsAt: string; durationMins: number;
  capacity: number | null; registered: number; placesLeft: number | null;
  /** A YouTube live stream takes people once the places are full; streaming = how many registered to watch it */
  hasStream: boolean; streaming: number;
  /** Mine: registered to watch the stream rather than join the room */
  overflow?: boolean;
  access: 'PUBLIC' | 'STUDENTS'; status: 'DRAFT' | 'PUBLISHED' | 'LIVE' | 'ENDED' | 'CANCELLED'; hasRecording: boolean;
  speakers: EventSpeaker[];
  joinedAt?: string | null;
}
export interface MyStatus { registered: boolean; overflow: boolean; role: 'host' | 'cohost' | 'attendee' | 'none'; canRegister: boolean; reason: string | null }

/** "Saturday 13 December, 4:00 pm", in the viewer's own time */
export const eventDay = (d: string) => new Date(d).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
export const eventTime = (d: string) => new Date(d).toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: true });
export const eventWhen = (e: { startsAt: string; endsAt: string }) => `${eventDay(e.startsAt)}, ${eventTime(e.startsAt)} to ${eventTime(e.endsAt)}`;
/** The viewer's time zone, e.g. "WAT" or "GMT+1" */
export const zone = () => new Date().toLocaleTimeString('en-GB', { timeZoneName: 'short' }).split(' ').pop() ?? '';

/** How long until it starts: "in 2 days", "in 3 hours", "in 12 minutes", or null once started */
export function startsIn(d: string, now = Date.now()) {
  const ms = new Date(d).getTime() - now;
  if (ms <= 0) return null;
  const m = Math.round(ms / 60_000);
  if (m < 60) return `in ${m} minute${m === 1 ? '' : 's'}`;
  const h = Math.round(m / 60);
  if (h < 36) return `in ${h} hour${h === 1 ? '' : 's'}`;
  const days = Math.round(h / 24);
  return `in ${days} days`;
}

/** The room opens 15 minutes early for attendees (30 for hosts) */
export const joinOpens = (e: { startsAt: string }) => new Date(new Date(e.startsAt).getTime() - 15 * 60_000);

/** A Google Calendar link with the event filled in */
export function calendarLink(e: EventView) {
  const f = (d: string) => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const page = typeof window !== 'undefined' ? `${window.location.origin}/events/${e.slug}` : `/events/${e.slug}`;
  const q = new URLSearchParams({ action: 'TEMPLATE', text: e.title, dates: `${f(e.startsAt)}/${f(e.endsAt)}`, details: `${e.summary ?? ''}\n\nJoin from: ${page}`.trim() });
  return `https://calendar.google.com/calendar/render?${q}`;
}

export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]?.toUpperCase()).join('');
export const placesLine = (e: EventView) => e.placesLeft == null ? `${e.registered} registered` : e.placesLeft === 0 ? (e.hasStream ? 'Room full · live stream open' : 'Full') : `${e.registered} registered · ${e.placesLeft} place${e.placesLeft === 1 ? '' : 's'} left`;
