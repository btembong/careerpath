import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { Prisma, UserProfile } from '@prisma/client';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { DailyService, EVENT_ROOM_CEILING, EVENT_ROOM_MAX } from '../live/daily/daily.service';
import { cleanHtml } from '../course-admin/html-clean';
import { WhiteboardGateway } from '../live/whiteboard.gateway';
import { NotificationsService } from '../notifications/notifications.service';

/** Room for hosts and speakers: an event offers the room size less this many places */
const STAGE_SEATS = 10;
const SETTING = 'events';
/** The host can open the room this long before the start */
const OPEN_EARLY_MS = 30 * 60_000;
const MIN = 60_000;

type Role = 'host' | 'cohost' | 'attendee' | 'none';
type EventWithPeople = Prisma.LiveEventGetPayload<{ include: { speakers: true } }>;

export interface EventInput {
  title?: string; summary?: string | null; outcomes?: string | null; description?: string | null; agenda?: string | null;
  programmeId?: string | null; subjectId?: string | null;
  startsAt?: string; durationMins?: number; capacity?: number | null; access?: string; streamUrl?: string | null;
  hostEmail?: string; hostTitle?: string | null;
  speakers?: { name: string; title?: string | null; email?: string | null; cohost?: boolean }[];
}

const nameOf = (u: { firstName?: string | null; lastName?: string | null; name?: string | null; email?: string }) =>
  [u.firstName, u.lastName].filter(Boolean).join(' ') || u.name || u.email || 'Someone';
/** "Amara N." for questions shown to everyone */
const shortName = (u: { firstName?: string | null; lastName?: string | null; name?: string | null }) =>
  u.firstName ? `${u.firstName}${u.lastName ? ` ${u.lastName[0]}.` : ''}` : (u.name?.split(' ')[0] ?? 'Someone');
const slugify = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_]+/g, '-').replace(/-+/g, '-').slice(0, 60) || 'event';
const endsAt = (e: { startsAt: Date; durationMins: number }) => new Date(e.startsAt.getTime() + e.durationMins * MIN);
/** The video id in a YouTube link (watch?v=, youtu.be/, /live/, /embed/), or null */
const youtubeId = (url: string | null | undefined) =>
  (url ?? '').match(/^https?:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:[^#]*&)?v=|live\/|embed\/)|youtu\.be\/)([\w-]{11})(?:[?&#/]|$)/)?.[1] ?? null;
const when = (d: Date) =>d.toLocaleString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Douala' }) + ' WAT';

/**
 * Live events: webinars and open classes anyone can register for, not tied to a cohort.
 * The room is a Daily broadcast room (only hosts and co-hosts send video), with our own Q&A and polls
 * beside it. Reminders go the day before and just before; a recording comes back through Daily's webhook.
 */
@Injectable()
export class EventsService {
  private readonly logger = new Logger(EventsService.name);

  constructor(
    private prisma: PrismaService,
    private daily: DailyService,
    private whiteboard: WhiteboardGateway,
    private notifications: NotificationsService,
  ) {}

  // ── Shared ─────────────────────────────────────────────────

  private async load(idOrSlug: string): Promise<EventWithPeople> {
    const e = await this.prisma.liveEvent.findFirst({ where: { OR: [{ id: idOrSlug }, { slug: idOrSlug }] }, include: { speakers: { orderBy: { sortOrder: 'asc' } } } });
    if (!e) throw new NotFoundException('Event not found');
    return e;
  }

  private roleOf(e: EventWithPeople, user: UserProfile | null, registered: boolean): Role {
    if (!user) return 'none';
    if (e.hostId === user.id || user.role === 'ADMIN') return 'host';
    if (e.speakers.some(s => s.cohost && s.userId === user.id)) return 'cohost';
    return registered ? 'attendee' : 'none';
  }
  private runs = (r: Role) => r === 'host' || r === 'cohost';

  /** What a visitor sees about an event, signed in or not */
  private async publicView(e: EventWithPeople) {
    const [registered, streaming, programme, subject, people, from] = await Promise.all([
      this.prisma.eventRegistration.count({ where: { eventId: e.id, overflow: false } }),
      this.prisma.eventRegistration.count({ where: { eventId: e.id, overflow: true } }),
      e.programmeId ? this.prisma.programme.findUnique({ where: { id: e.programmeId }, select: { name: true, shortName: true } }) : null,
      e.subjectId ? this.prisma.subject.findUnique({ where: { id: e.subjectId }, select: { name: true } }) : null,
      this.prisma.userProfile.findMany({ where: { id: { in: e.speakers.map(s => s.userId).filter((x): x is string => !!x) } }, select: { id: true, avatarUrl: true } }),
      // Where people are coming from, for "registered from Cameroon, Kenya and Nigeria": countries only, never names
      this.prisma.userProfile.groupBy({ by: ['countryId'], where: { eventRegistrations: { some: { eventId: e.id } }, countryId: { not: null } }, _count: true, orderBy: { _count: { countryId: 'desc' } }, take: 3 }),
    ]);
    const photo = new Map(people.map(p => [p.id, p.avatarUrl]));
    const total = registered + streaming;
    const countries = total >= 5 && from.length
      ? (await this.prisma.country.findMany({ where: { id: { in: from.map(f => f.countryId!) } }, select: { id: true, name: true } }))
        .sort((a, b) => from.findIndex(f => f.countryId === a.id) - from.findIndex(f => f.countryId === b.id)).map(c => c.name)
      : [];
    return {
      id: e.id, slug: e.slug, title: e.title, summary: e.summary,
      outcomes: (e.outcomes ?? '').split('\n').map(l => l.trim()).filter(Boolean), description: e.description,
      // "15:00 Welcome" → { time: '15:00', text: 'Welcome' }; a line without a time keeps an empty time
      agenda: (e.agenda ?? '').split('\n').map(l => l.trim()).filter(Boolean).map(l => {
        const m = l.match(/^(\d{1,2}[:h.]\d{2})\s*[-–·:]?\s*(.+)$/);
        return m ? { time: m[1].replace(/[h.]/, ':'), text: m[2] } : { time: '', text: l };
      }),
      countries,
      programme: programme ? programme.shortName ?? programme.name : null, subject: subject?.name ?? null,
      startsAt: e.startsAt, endsAt: endsAt(e), durationMins: e.durationMins,
      capacity: e.capacity, registered, placesLeft: e.capacity == null ? null : Math.max(0, e.capacity - registered),
      // The link itself is only for people registered to watch it
      hasStream: !!e.streamUrl, streaming,
      access: e.access, status: e.status, hasRecording: !!e.recordingId,
      speakers: e.speakers.map(s => ({ name: s.name, title: s.title, host: s.userId === e.hostId, photo: s.userId ? photo.get(s.userId) ?? null : null })),
    };
  }

  // ── Public ─────────────────────────────────────────────────

  async listPublic() {
    const events = await this.prisma.liveEvent.findMany({
      where: { status: { in: ['PUBLISHED', 'LIVE'] }, startsAt: { gt: new Date(Date.now() - 6 * 3600_000) } },
      include: { speakers: { orderBy: { sortOrder: 'asc' } } }, orderBy: { startsAt: 'asc' }, take: 50,
    });
    const views = await Promise.all(events.filter(e => endsAt(e) > new Date()).map(e => this.publicView(e)));
    return views;
  }

  async getPublic(slug: string) {
    const e = await this.load(slug);
    if (e.status === 'DRAFT') throw new NotFoundException('Event not found');
    return this.publicView(e);
  }

  /** Where a signed-in person stands with an event */
  async myStatus(user: UserProfile, slug: string) {
    const e = await this.load(slug);
    const reg = await this.prisma.eventRegistration.findUnique({ where: { eventId_userId: { eventId: e.id, userId: user.id } } });
    const role = this.roleOf(e, user, !!reg);
    const why = this.whyNot(e, user);
    return { registered: !!reg, overflow: !!reg?.overflow, role, canRegister: why === null, reason: why };
  }

  /** Why someone can't register, or null when they can */
  private whyNot(e: EventWithPeople, user: UserProfile): string | null {
    if (e.status === 'CANCELLED') return 'This event was cancelled';
    if (e.status === 'ENDED' || endsAt(e) < new Date()) return 'This event has ended';
    if (e.status === 'DRAFT') return 'This event isn’t open for registration yet';
    if (e.access === 'STUDENTS' && user.role !== 'STUDENT') return 'This event is for students';
    return null;
  }

  // ── Registration ───────────────────────────────────────────

  async register(user: UserProfile, idOrSlug: string) {
    const e = await this.load(idOrSlug);
    const why = this.whyNot(e, user);
    if (why) throw new BadRequestException(why);
    const done = await this.prisma.$transaction(async tx => {
      const had = await tx.eventRegistration.findUnique({ where: { eventId_userId: { eventId: e.id, userId: user.id } } });
      if (had) return null;
      // Places are counted inside the transaction, so two people can't take the last one.
      // When they're gone and the event has a live stream, people register to watch the stream instead.
      const full = e.capacity != null && (await tx.eventRegistration.count({ where: { eventId: e.id, overflow: false } })) >= e.capacity;
      if (full && !e.streamUrl) throw new BadRequestException('This event is full');
      await tx.eventRegistration.create({ data: { eventId: e.id, userId: user.id, overflow: full } });
      return { overflow: full };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    if (done) {
      this.notifications.notify(user.id, { type: 'live', title: 'You’re registered', body: `${e.title}: ${when(e.startsAt)}.${done.overflow ? ' You’ll watch the live stream.' : ''}`, href: `/events/${e.slug}` }, {
        subject: `You’re registered: ${e.title}`, badge: 'Live event', title: 'You’re registered.',
        text: done.overflow
          ? `The room for “${e.title}” is full, so you’ll watch the live stream on the event page. You can still ask questions and vote in polls.\n\nWe’ll remind you the day before and just before it starts. If a place in the room frees up, it’s yours and we’ll tell you.`
          : `You have a place at “${e.title}”.\n\nWe’ll remind you the day before and just before it starts. The room opens 15 minutes early.`,
        details: [['When', when(e.startsAt)], ['Length', `${e.durationMins} minutes`]], cta: 'See the event', kind: 'live',
      });
    }
    return { registered: true, overflow: done?.overflow ?? false };
  }

  async unregister(user: UserProfile, idOrSlug: string) {
    const e = await this.load(idOrSlug);
    const gone = await this.prisma.eventRegistration.findUnique({ where: { eventId_userId: { eventId: e.id, userId: user.id } } });
    if (!gone || gone.joinedAt) return { registered: !!gone };
    await this.prisma.eventRegistration.delete({ where: { id: gone.id } });
    // A place in the room freed up before the start: the first person watching the stream takes it
    if (!gone.overflow && e.status === 'PUBLISHED') {
      const next = await this.prisma.eventRegistration.findFirst({ where: { eventId: e.id, overflow: true }, orderBy: { createdAt: 'asc' } });
      if (next) {
        await this.prisma.eventRegistration.update({ where: { id: next.id }, data: { overflow: false } });
        this.notifications.notify(next.userId, { type: 'live', title: 'You have a place in the room', body: `A place freed up at ${e.title}. Join the room instead of the stream.`, href: `/events/${e.slug}` });
      }
    }
    return { registered: false };
  }

  /** A signed-in person's events: what they're registered for, what they host, and what else is coming up */
  async mine(user: UserProfile) {
    const now = new Date();
    const [regs, hosting, open] = await Promise.all([
      this.prisma.eventRegistration.findMany({ where: { userId: user.id, event: { status: { not: 'DRAFT' } } }, include: { event: { include: { speakers: { orderBy: { sortOrder: 'asc' } } } } }, orderBy: { event: { startsAt: 'asc' } } }),
      this.prisma.liveEvent.findMany({ where: { status: { notIn: ['CANCELLED'] }, OR: [{ hostId: user.id }, { speakers: { some: { userId: user.id, cohost: true } } }] }, include: { speakers: { orderBy: { sortOrder: 'asc' } } }, orderBy: { startsAt: 'asc' } }),
      this.prisma.liveEvent.findMany({ where: { status: { in: ['PUBLISHED', 'LIVE'] }, startsAt: { gt: new Date(now.getTime() - 6 * 3600_000) }, registrations: { none: { userId: user.id } } }, include: { speakers: { orderBy: { sortOrder: 'asc' } } }, orderBy: { startsAt: 'asc' }, take: 20 }),
    ]);
    const view = async (e: EventWithPeople, extra: object = {}) => ({ ...(await this.publicView(e)), ...extra });
    const registered = await Promise.all(regs.map(r => view(r.event, { joinedAt: r.joinedAt, overflow: r.overflow })));
    return {
      upcoming: registered.filter(e => e.status !== 'CANCELLED' && e.endsAt > now),
      past: registered.filter(e => e.endsAt <= now || e.status === 'ENDED').reverse(),
      hosting: await Promise.all(hosting.map(e => view(e))),
      open: (await Promise.all(open.filter(e => endsAt(e) > now && (e.access !== 'STUDENTS' || user.role === 'STUDENT')).map(e => view(e)))),
      attended: regs.filter(r => r.joinedAt).length,
    };
  }

  // ── The room ───────────────────────────────────────────────

  /** Everything the room page needs, for this person */
  async room(user: UserProfile, idOrSlug: string) {
    const e = await this.load(idOrSlug);
    const reg = await this.prisma.eventRegistration.findUnique({ where: { eventId_userId: { eventId: e.id, userId: user.id } } });
    const role = this.roleOf(e, user, !!reg);
    if (role === 'none') throw new ForbiddenException('Register for this event to join it');
    const watching = e.status === 'LIVE' && e.dailyRoomUrl ? await this.daily.roomPresence(this.daily.roomNameFromUrl(e.dailyRoomUrl)) : null;
    // People watching the stream count as attending once they open it while live
    if (reg?.overflow && !reg.joinedAt && e.status === 'LIVE') await this.prisma.eventRegistration.update({ where: { id: reg.id }, data: { joinedAt: new Date() } });
    const id = youtubeId(e.streamUrl);
    return {
      ...(await this.publicView(e)), role, watching,
      // Only stream viewers watch it here; the room's people get it as a fallback if the room won't load for them
      overflow: !!reg?.overflow && !this.runs(role), stream: id ? { id, url: e.streamUrl } : null,
      canStart: this.runs(role) && e.status === 'PUBLISHED' && Date.now() >= e.startsAt.getTime() - OPEN_EARLY_MS,
      opensAt: new Date(e.startsAt.getTime() - OPEN_EARLY_MS),
    };
  }

  async start(user: UserProfile, idOrSlug: string) {
    const e = await this.load(idOrSlug);
    if (!this.runs(this.roleOf(e, user, false))) throw new ForbiddenException('Only the host can start this event');
    if (e.status === 'LIVE') return { status: 'LIVE' };
    if (e.status !== 'PUBLISHED') throw new BadRequestException(e.status === 'DRAFT' ? 'Publish the event first' : 'This event can’t be started');
    if (Date.now() < e.startsAt.getTime() - OPEN_EARLY_MS) throw new BadRequestException('The room opens 30 minutes before the start');
    const roomMax = await this.roomMax();
    const room = await this.daily.createEventRoom(`cpa-ev-${randomUUID()}`, e.durationMins, Math.min(roomMax, (e.capacity ?? roomMax - STAGE_SEATS) + e.speakers.length + 5));
    // Only one start wins if two hosts press it at once
    const won = await this.prisma.liveEvent.updateMany({ where: { id: e.id, status: 'PUBLISHED' }, data: { status: 'LIVE', dailyRoomUrl: room.url, startedAt: new Date() } });
    if (!won.count) { await this.daily.closeRoom(room.name); return { status: 'LIVE' }; }
    const regs = await this.prisma.eventRegistration.findMany({ where: { eventId: e.id }, select: { userId: true } });
    this.notifications.notify(regs.map(r => r.userId), { type: 'live', title: 'Live now', body: `${e.title} has started. Join now.`, href: `/events/${e.slug}/live`, pushTag: `event-${e.id}` });
    return { status: 'LIVE' };
  }

  async end(user: UserProfile, idOrSlug: string) {
    const e = await this.load(idOrSlug);
    if (!this.runs(this.roleOf(e, user, false))) throw new ForbiddenException('Only the host can end this event');
    if (e.status !== 'LIVE') throw new BadRequestException('This event isn’t live');
    await this.close(e);
    return { status: 'ENDED' };
  }

  private async close(e: { id: string; dailyRoomUrl: string | null }) {
    if (e.dailyRoomUrl) await this.daily.closeRoom(this.daily.roomNameFromUrl(e.dailyRoomUrl));
    const board = await this.whiteboard.getSnapshot(`event:${e.id}`).catch(() => []);
    await this.whiteboard.clearRoom(`event:${e.id}`).catch(() => {});
    await this.prisma.liveEvent.update({ where: { id: e.id }, data: { status: 'ENDED', endedAt: new Date(), ...(board.length ? { whiteboardSnapshot: JSON.stringify(board) } : {}) } });
  }

  /** A pass into the Daily room: hosts and co-hosts send video, everyone else watches */
  async token(user: UserProfile, idOrSlug: string) {
    const e = await this.load(idOrSlug);
    const reg = await this.prisma.eventRegistration.findUnique({ where: { eventId_userId: { eventId: e.id, userId: user.id } } });
    const role = this.roleOf(e, user, !!reg);
    if (role === 'none') throw new ForbiddenException('Register for this event to join it');
    if (e.status !== 'LIVE' || !e.dailyRoomUrl) throw new BadRequestException('The event hasn’t started yet');
    const owner = this.runs(role);
    if (!owner && reg?.overflow) throw new ForbiddenException('The room is full. Watch the live stream on this page.');
    const token = await this.daily.createToken({ roomName: this.daily.roomNameFromUrl(e.dailyRoomUrl), userId: user.id, userName: nameOf(user), isOwner: owner, exp: new Date(endsAt(e).getTime() + 60 * MIN) });
    // Taking a pass while the event is live counts as attending
    if (reg && !reg.joinedAt) await this.prisma.eventRegistration.update({ where: { id: reg.id }, data: { joinedAt: new Date() } });
    return { roomUrl: e.dailyRoomUrl, token, owner };
  }

  // ── Q&A ────────────────────────────────────────────────────

  private async access(user: UserProfile, eventId: string) {
    const e = await this.load(eventId);
    const reg = await this.prisma.eventRegistration.findUnique({ where: { eventId_userId: { eventId: e.id, userId: user.id } } });
    const role = this.roleOf(e, user, !!reg);
    if (role === 'none') throw new ForbiddenException('Register for this event first');
    return { e, role, runs: this.runs(role) };
  }

  async questions(user: UserProfile, eventId: string) {
    const { e, runs } = await this.access(user, eventId);
    const qs = await this.prisma.eventQuestion.findMany({
      where: { eventId: e.id, ...(runs ? {} : { OR: [{ status: { not: 'HIDDEN' } }, { userId: user.id }] }) },
      include: { user: { select: { firstName: true, lastName: true, name: true } }, votes: { select: { userId: true } } },
      orderBy: { createdAt: 'asc' }, take: 300,
    });
    return qs.map(q => ({
      id: q.id, body: q.body, by: shortName(q.user), mine: q.userId === user.id, status: q.status, spotlight: q.spotlight, answer: q.answer,
      votes: q.votes.length, voted: q.votes.some(v => v.userId === user.id), createdAt: q.createdAt,
    })).sort((a, b) => Number(b.spotlight) - Number(a.spotlight) || Number(a.status === 'ANSWERED') - Number(b.status === 'ANSWERED') || b.votes - a.votes || +a.createdAt - +b.createdAt);
  }

  async ask(user: UserProfile, eventId: string, body: string) {
    const { e } = await this.access(user, eventId);
    if (!['PUBLISHED', 'LIVE'].includes(e.status)) throw new BadRequestException('Questions are closed for this event');
    const text = (body ?? '').trim();
    if (text.length < 3) throw new BadRequestException('Write your question first');
    if (text.length > 500) throw new BadRequestException('Keep it under 500 characters');
    if ((await this.prisma.eventQuestion.count({ where: { eventId: e.id, userId: user.id, status: 'OPEN' } })) >= 5) throw new BadRequestException('You have 5 questions waiting. Wait for one to be answered first.');
    await this.prisma.eventQuestion.create({ data: { eventId: e.id, userId: user.id, body: text } });
    return { ok: true };
  }

  async vote(user: UserProfile, questionId: string) {
    const q = await this.prisma.eventQuestion.findUnique({ where: { id: questionId } });
    if (!q || q.status === 'HIDDEN') throw new NotFoundException('Question not found');
    await this.access(user, q.eventId);
    const key = { questionId_userId: { questionId, userId: user.id } };
    const had = await this.prisma.eventQuestionVote.findUnique({ where: key });
    if (had) await this.prisma.eventQuestionVote.delete({ where: key });
    else await this.prisma.eventQuestionVote.create({ data: { questionId, userId: user.id } });
    return { voted: !had };
  }

  async moderate(user: UserProfile, questionId: string, dto: { status?: string; spotlight?: boolean; answer?: string | null }) {
    const q = await this.prisma.eventQuestion.findUnique({ where: { id: questionId } });
    if (!q) throw new NotFoundException('Question not found');
    const { runs } = await this.access(user, q.eventId);
    if (!runs) throw new ForbiddenException('Only hosts can do that');
    if (dto.status && !['OPEN', 'ANSWERED', 'HIDDEN'].includes(dto.status)) throw new BadRequestException('Unknown status');
    // One question on screen at a time
    if (dto.spotlight) await this.prisma.eventQuestion.updateMany({ where: { eventId: q.eventId, spotlight: true }, data: { spotlight: false } });
    await this.prisma.eventQuestion.update({
      where: { id: questionId },
      data: {
        ...(dto.status && { status: dto.status, ...(dto.status !== 'OPEN' && { spotlight: false }) }),
        ...(dto.spotlight !== undefined && { spotlight: dto.spotlight }),
        ...(dto.answer !== undefined && { answer: dto.answer?.trim().slice(0, 1000) || null, ...(dto.answer?.trim() && { status: 'ANSWERED' }) }),
      },
    });
    return { ok: true };
  }

  // ── Polls ──────────────────────────────────────────────────

  async polls(user: UserProfile, eventId: string) {
    const { e, runs } = await this.access(user, eventId);
    const polls = await this.prisma.eventPoll.findMany({ where: { eventId: e.id }, include: { votes: { select: { userId: true, choice: true } } }, orderBy: { createdAt: 'desc' } });
    return polls.map(p => {
      const mine = p.votes.find(v => v.userId === user.id)?.choice ?? null;
      // Results show once you've voted, when the poll closes, or to hosts
      const show = runs || mine !== null || !p.open;
      return { id: p.id, question: p.question, options: p.options, open: p.open, myChoice: mine, total: p.votes.length,
        counts: show ? p.options.map((_, i) => p.votes.filter(v => v.choice === i).length) : null };
    });
  }

  async createPoll(user: UserProfile, eventId: string, dto: { question?: string; options?: string[] }) {
    const { e, runs } = await this.access(user, eventId);
    if (!runs) throw new ForbiddenException('Only hosts can start a poll');
    const question = (dto.question ?? '').trim();
    const options = (dto.options ?? []).map(o => String(o).trim()).filter(Boolean);
    if (!question) throw new BadRequestException('Write the question');
    if (options.length < 2 || options.length > 6) throw new BadRequestException('Give 2 to 6 answers');
    // A new poll closes the one before it
    await this.prisma.eventPoll.updateMany({ where: { eventId: e.id, open: true }, data: { open: false } });
    await this.prisma.eventPoll.create({ data: { eventId: e.id, question: question.slice(0, 300), options: options.map(o => o.slice(0, 120)) } });
    return { ok: true };
  }

  async votePoll(user: UserProfile, pollId: string, choice: number) {
    const p = await this.prisma.eventPoll.findUnique({ where: { id: pollId } });
    if (!p) throw new NotFoundException('Poll not found');
    await this.access(user, p.eventId);
    if (!p.open) throw new BadRequestException('This poll has closed');
    if (!Number.isInteger(choice) || choice < 0 || choice >= p.options.length) throw new BadRequestException('Pick one of the answers');
    await this.prisma.eventPollVote.create({ data: { pollId, userId: user.id, choice } }).catch(() => { throw new BadRequestException('You’ve already voted'); });
    return { ok: true };
  }

  async closePoll(user: UserProfile, pollId: string) {
    const p = await this.prisma.eventPoll.findUnique({ where: { id: pollId } });
    if (!p) throw new NotFoundException('Poll not found');
    const { runs } = await this.access(user, p.eventId);
    if (!runs) throw new ForbiddenException('Only hosts can close a poll');
    await this.prisma.eventPoll.update({ where: { id: pollId }, data: { open: false } });
    return { ok: true };
  }

  // ── Settings: how many people one event room holds ─────────

  /** The room size admins have set; Daily's standard 200 until raised */
  async roomMax(): Promise<number> {
    const row = await this.prisma.platformSetting.findUnique({ where: { key: SETTING } });
    const v = Number((row?.value as { roomMax?: number } | null)?.roomMax);
    return Number.isInteger(v) && v >= 50 && v <= EVENT_ROOM_CEILING ? v : EVENT_ROOM_MAX;
  }

  async settings() {
    const roomMax = await this.roomMax();
    return { roomMax, maxPlaces: roomMax - STAGE_SEATS, standard: EVENT_ROOM_MAX, ceiling: EVENT_ROOM_CEILING };
  }

  /**
   * Raise or lower the room size. Above Daily's standard 200, a test room of that size must open first (Daily
   * support raises our limit). Lowering is refused while an upcoming event offers or has more places than it allows.
   */
  async setRoomMax(roomMax: number) {
    if (!Number.isInteger(roomMax) || roomMax < 50 || roomMax > EVENT_ROOM_CEILING) throw new BadRequestException(`The room size must be between 50 and ${EVENT_ROOM_CEILING}`);
    const places = roomMax - STAGE_SEATS;
    const now = new Date();
    const open = await this.prisma.liveEvent.findMany({ where: { status: { in: ['DRAFT', 'PUBLISHED', 'LIVE'] } }, select: { title: true, startsAt: true, durationMins: true, capacity: true, _count: { select: { registrations: { where: { overflow: false } } } } } });
    const tooBig = open.filter(e => endsAt(e) > now && ((e.capacity ?? 0) > places || e._count.registrations > places));
    if (tooBig.length) throw new BadRequestException(`First lower the places on ${tooBig.map(e => `“${e.title}” (${e.capacity ?? '–'} places, ${e._count.registrations} registered)`).join('; ')}. A room of ${roomMax} offers ${places} places.`);
    if (roomMax > EVENT_ROOM_MAX) {
      const check = await this.daily.canHoldEventRoom(roomMax);
      if (!check.ok) throw new BadRequestException(`Daily won’t open a room for ${roomMax} people yet (${check.reason}). Ask Daily support to raise our limit, then try again.`);
    }
    await this.prisma.platformSetting.upsert({ where: { key: SETTING }, update: { value: { roomMax } }, create: { key: SETTING, value: { roomMax } } });
    return this.settings();
  }

  /** Rich text from the admin form, cleaned of anything that isn't simple formatting; empty → null */
  private cleanDescription(html: string | null | undefined) {
    const clean = cleanHtml(html ?? '').trim();
    return clean.replace(/<[^>]*>/g, '').trim() ? clean.slice(0, 20000) : null;
  }

  // ── Admin ──────────────────────────────────────────────────

  async adminList() {
    const events = await this.prisma.liveEvent.findMany({
      include: { host: { select: { firstName: true, lastName: true, name: true, email: true } }, _count: { select: { registrations: true, questions: true } } },
      orderBy: { startsAt: 'desc' }, take: 200,
    });
    const [joined, streamers] = await Promise.all([
      this.prisma.eventRegistration.groupBy({ by: ['eventId'], where: { eventId: { in: events.map(e => e.id) }, joinedAt: { not: null } }, _count: true }),
      this.prisma.eventRegistration.groupBy({ by: ['eventId'], where: { eventId: { in: events.map(e => e.id) }, overflow: true }, _count: true }),
    ]);
    const att = new Map(joined.map(j => [j.eventId, j._count]));
    const streaming = new Map(streamers.map(j => [j.eventId, j._count]));
    const now = new Date();
    const upcoming = events.filter(e => ['PUBLISHED', 'LIVE'].includes(e.status) && endsAt(e) > now);
    const past = events.filter(e => e.status === 'ENDED').slice(0, 5);
    const pastReg = past.reduce((n, e) => n + e._count.registrations, 0);
    return {
      stats: {
        upcoming: upcoming.length, registered: upcoming.reduce((n, e) => n + e._count.registrations, 0),
        showUp: pastReg ? Math.round(past.reduce((n, e) => n + (att.get(e.id) ?? 0), 0) / pastReg * 100) : null,
        drafts: events.filter(e => e.status === 'DRAFT').length,
      },
      maxPlaces: (await this.roomMax()) - STAGE_SEATS, roomMax: await this.roomMax(),
      events: events.map(e => ({
        id: e.id, slug: e.slug, title: e.title, startsAt: e.startsAt, durationMins: e.durationMins, status: e.status, access: e.access,
        capacity: e.capacity, registered: e._count.registrations - (streaming.get(e.id) ?? 0), streaming: streaming.get(e.id) ?? 0, hasStream: !!e.streamUrl,
        attended: att.get(e.id) ?? 0, questions: e._count.questions,
        host: nameOf(e.host), hasRecording: !!e.recordingId,
      })),
    };
  }

  async adminGet(id: string) {
    const e = await this.load(id);
    const people = await this.prisma.userProfile.findMany({ where: { id: { in: [e.hostId, ...e.speakers.map(s => s.userId).filter((x): x is string => !!x)] } }, select: { id: true, email: true } });
    const email = new Map(people.map(p => [p.id, p.email]));
    const hostRow = e.speakers.find(s => s.userId === e.hostId);
    return {
      id: e.id, slug: e.slug, title: e.title, summary: e.summary, outcomes: e.outcomes, agenda: e.agenda, description: e.description, programmeId: e.programmeId, subjectId: e.subjectId,
      startsAt: e.startsAt, durationMins: e.durationMins, capacity: e.capacity, access: e.access, status: e.status, streamUrl: e.streamUrl,
      hostEmail: email.get(e.hostId) ?? '', hostTitle: hostRow?.title ?? null,
      speakers: e.speakers.filter(s => s.userId !== e.hostId).map(s => ({ name: s.name, title: s.title, email: s.userId ? email.get(s.userId) ?? null : null, cohost: s.cohost })),
    };
  }

  async registrations(id: string) {
    const e = await this.load(id);
    const regs = await this.prisma.eventRegistration.findMany({ where: { eventId: e.id }, include: { user: { select: { firstName: true, lastName: true, name: true, email: true, role: true } } }, orderBy: { createdAt: 'asc' } });
    return regs.map(r => ({ name: nameOf(r.user), email: r.user.email, role: r.user.role, registeredAt: r.createdAt, joinedAt: r.joinedAt, overflow: r.overflow }));
  }

  /** Check and shape what an admin typed */
  private async parse(dto: EventInput, current?: EventWithPeople) {
    const title = dto.title !== undefined ? dto.title.trim() : current?.title;
    if (!title) throw new BadRequestException('Give the event a title');
    const startsAt = dto.startsAt !== undefined ? new Date(dto.startsAt) : current?.startsAt;
    if (!startsAt || isNaN(startsAt.getTime())) throw new BadRequestException('Pick a date and time');
    const durationMins = dto.durationMins ?? current?.durationMins ?? 60;
    if (!Number.isInteger(durationMins) || durationMins < 15 || durationMins > 240) throw new BadRequestException('Length must be 15 to 240 minutes');
    const capacity = dto.capacity !== undefined ? dto.capacity : current?.capacity ?? null;
    const maxPlaces = (await this.roomMax()) - STAGE_SEATS;
    if (capacity != null && (!Number.isInteger(capacity) || capacity < 1 || capacity > maxPlaces)) throw new BadRequestException(`Places must be between 1 and ${maxPlaces} (the event room size set in Events › Room size)`);
    const access = dto.access ?? current?.access ?? 'PUBLIC';
    if (!['PUBLIC', 'STUDENTS'].includes(access)) throw new BadRequestException('Unknown access');
    let hostId = current?.hostId;
    if (dto.hostEmail !== undefined) {
      const host = await this.prisma.userProfile.findFirst({ where: { email: { equals: dto.hostEmail.trim(), mode: 'insensitive' }, deletedAt: null } });
      if (!host || !['TEACHER', 'ADMIN'].includes(host.role)) throw new BadRequestException('The host must be a teacher or admin on CareerPath (use their account email)');
      hostId = host.id;
    }
    if (!hostId) throw new BadRequestException('Choose the host');
    const streamUrl = dto.streamUrl !== undefined ? dto.streamUrl?.trim() || null : current?.streamUrl ?? null;
    if (streamUrl && !youtubeId(streamUrl)) throw new BadRequestException('The live stream must be a YouTube link to the stream, like https://www.youtube.com/live/… or https://youtu.be/…');
    return { title, startsAt, durationMins, capacity, access, hostId, streamUrl };
  }

  private async saveSpeakers(tx: Prisma.TransactionClient, eventId: string, hostId: string, hostTitle: string | null | undefined, speakers: EventInput['speakers']) {
    const host = await tx.userProfile.findUniqueOrThrow({ where: { id: hostId }, select: { firstName: true, lastName: true, name: true, email: true } });
    const rows: Prisma.EventSpeakerCreateManyInput[] = [{ eventId, userId: hostId, name: nameOf(host), title: hostTitle?.trim() || null, cohost: true, sortOrder: 0 }];
    for (const [i, s] of (speakers ?? []).entries()) {
      if (!s?.name?.trim()) continue;
      let userId: string | null = null;
      if (s.email?.trim()) {
        const u = await tx.userProfile.findFirst({ where: { email: { equals: s.email.trim(), mode: 'insensitive' }, deletedAt: null }, select: { id: true } });
        if (!u) throw new BadRequestException(`No CareerPath account for ${s.email.trim()}`);
        userId = u.id;
      }
      if (s.cohost && !userId) throw new BadRequestException(`${s.name.trim()} needs a CareerPath account email to co-host`);
      rows.push({ eventId, userId, name: s.name.trim().slice(0, 80), title: s.title?.trim().slice(0, 120) || null, cohost: !!s.cohost, sortOrder: i + 1 });
    }
    await tx.eventSpeaker.deleteMany({ where: { eventId } });
    await tx.eventSpeaker.createMany({ data: rows });
  }

  async create(admin: UserProfile, dto: EventInput) {
    const p = await this.parse(dto);
    let slug = slugify(p.title);
    if (['mine', 'public', 'questions', 'polls'].includes(slug) || await this.prisma.liveEvent.findUnique({ where: { slug } })) slug = `${slug}-${randomUUID().slice(0, 4)}`;
    return this.prisma.$transaction(async tx => {
      const e = await tx.liveEvent.create({ data: { ...p, slug, summary: dto.summary?.trim() || null, outcomes: dto.outcomes?.trim() || null, agenda: dto.agenda?.trim().slice(0, 4000) || null, description: this.cleanDescription(dto.description), programmeId: dto.programmeId || null, subjectId: dto.subjectId || null, createdById: admin.id } });
      await this.saveSpeakers(tx, e.id, p.hostId, dto.hostTitle, dto.speakers);
      return { id: e.id, slug: e.slug };
    });
  }

  async update(id: string, dto: EventInput) {
    const current = await this.load(id);
    if (['ENDED', 'CANCELLED'].includes(current.status)) throw new BadRequestException('This event is over');
    const p = await this.parse(dto, current);
    if (current.status === 'LIVE' && +p.startsAt !== +current.startsAt) throw new BadRequestException('A live event can’t be moved');
    const [taken, streaming] = await Promise.all([
      this.prisma.eventRegistration.count({ where: { eventId: id, overflow: false } }),
      this.prisma.eventRegistration.count({ where: { eventId: id, overflow: true } }),
    ]);
    if (p.capacity != null && p.capacity < taken) throw new BadRequestException(`${taken} people have places in the room already`);
    if (!p.streamUrl && streaming) throw new BadRequestException(`${streaming} people are registered to watch the live stream. Keep the link, or give them places first.`);
    await this.prisma.$transaction(async tx => {
      await tx.liveEvent.update({ where: { id }, data: { ...p,
        ...(dto.summary !== undefined && { summary: dto.summary?.trim() || null }), ...(dto.outcomes !== undefined && { outcomes: dto.outcomes?.trim() || null }), ...(dto.agenda !== undefined && { agenda: dto.agenda?.trim().slice(0, 4000) || null }), ...(dto.description !== undefined && { description: this.cleanDescription(dto.description) }),
        ...(dto.programmeId !== undefined && { programmeId: dto.programmeId || null }), ...(dto.subjectId !== undefined && { subjectId: dto.subjectId || null }),
        // A new time means new reminders
        ...(+p.startsAt !== +current.startsAt && { remindedDayAt: null, remindedSoonAt: null }) } });
      if (dto.speakers !== undefined || dto.hostEmail !== undefined || dto.hostTitle !== undefined) {
        const keep = current.speakers.filter(s => s.userId !== current.hostId).map(s => ({ name: s.name, title: s.title, cohost: s.cohost, email: null as string | null, userId: s.userId }));
        await this.saveSpeakers(tx, id, p.hostId, dto.hostTitle !== undefined ? dto.hostTitle : current.speakers.find(s => s.userId === current.hostId)?.title, dto.speakers ?? await this.withEmails(keep));
      }
    });
    if (+p.startsAt !== +current.startsAt && current.status === 'PUBLISHED') {
      const regs = await this.prisma.eventRegistration.findMany({ where: { eventId: id }, select: { userId: true } });
      this.notifications.notify(regs.map(r => r.userId), { type: 'live', title: 'Event moved', body: `${p.title} is now ${when(p.startsAt)}.`, href: `/events/${current.slug}` }, {
        subject: `New time: ${p.title}`, badge: 'Live event', title: 'The event has moved.', text: `“${p.title}” has a new time. Your place is kept.`, details: [['New time', when(p.startsAt)]], cta: 'See the event', kind: 'live',
      });
    }
    // More places (say the room was raised for a big event): people watching the stream move into the room, first come first
    const free = p.capacity == null ? streaming : Math.max(0, p.capacity - taken);
    if (streaming && free && current.status === 'PUBLISHED') {
      const moved = await this.prisma.eventRegistration.findMany({ where: { eventId: id, overflow: true }, orderBy: { createdAt: 'asc' }, take: free, select: { id: true, userId: true } });
      await this.prisma.eventRegistration.updateMany({ where: { id: { in: moved.map(m => m.id) } }, data: { overflow: false } });
      this.notifications.notify(moved.map(m => m.userId), { type: 'live', title: 'You have a place in the room', body: `More places opened at ${p.title}. You’ll join the room instead of the stream.`, href: `/events/${current.slug}` });
    }
    return { ok: true };
  }

  private async withEmails(rows: { name: string; title: string | null; cohost: boolean; userId: string | null }[]) {
    const users = await this.prisma.userProfile.findMany({ where: { id: { in: rows.map(r => r.userId).filter((x): x is string => !!x) } }, select: { id: true, email: true } });
    const email = new Map(users.map(u => [u.id, u.email]));
    return rows.map(r => ({ name: r.name, title: r.title, cohost: r.cohost, email: r.userId ? email.get(r.userId) ?? null : null }));
  }

  async publish(id: string) {
    const e = await this.load(id);
    if (e.status !== 'DRAFT') throw new BadRequestException('Only a draft can be published');
    if (endsAt(e) < new Date()) throw new BadRequestException('This event’s time has passed');
    await this.prisma.liveEvent.update({ where: { id }, data: { status: 'PUBLISHED' } });
    return { status: 'PUBLISHED' };
  }

  async cancel(id: string) {
    const e = await this.load(id);
    if (['ENDED', 'CANCELLED'].includes(e.status)) throw new BadRequestException('This event is already over');
    if (e.status === 'LIVE' && e.dailyRoomUrl) await this.daily.closeRoom(this.daily.roomNameFromUrl(e.dailyRoomUrl));
    await this.prisma.liveEvent.update({ where: { id }, data: { status: 'CANCELLED' } });
    const regs = await this.prisma.eventRegistration.findMany({ where: { eventId: id }, select: { userId: true } });
    this.notifications.notify(regs.map(r => r.userId), { type: 'live', title: 'Event cancelled', body: `${e.title} won’t take place.`, href: '/student/events' }, {
      subject: `Cancelled: ${e.title}`, badge: 'Live event', title: 'The event is cancelled.', text: `Sorry: “${e.title}”, planned for ${when(e.startsAt)}, won’t take place.`, cta: 'See other events', href: '/events', kind: 'live',
    });
    return { status: 'CANCELLED' };
  }

  // ── Jobs ───────────────────────────────────────────────────

  /** Every 5 minutes: the day-before and just-before reminders, each sent once */
  @Cron('*/5 * * * *')
  async remind() {
    const now = Date.now();
    const day = await this.prisma.liveEvent.findMany({ where: { status: 'PUBLISHED', remindedDayAt: null, startsAt: { gt: new Date(now + 20 * 3600_000), lte: new Date(now + 26 * 3600_000) } }, include: { registrations: { select: { userId: true } } } });
    for (const e of day) {
      await this.prisma.liveEvent.update({ where: { id: e.id }, data: { remindedDayAt: new Date() } });
      this.notifications.notify(e.registrations.map(r => r.userId), { type: 'live', title: 'Tomorrow', body: `${e.title}: ${when(e.startsAt)}.`, href: `/events/${e.slug}` }, {
        subject: `Tomorrow: ${e.title}`, badge: 'Live event', title: 'See you tomorrow.', text: `“${e.title}” is tomorrow. The room opens 15 minutes early; join from the event page.`, details: [['When', when(e.startsAt)]], cta: 'Open the event', kind: 'live',
      });
    }
    const soon = await this.prisma.liveEvent.findMany({ where: { status: { in: ['PUBLISHED', 'LIVE'] }, remindedSoonAt: null, startsAt: { gt: new Date(now - 5 * MIN), lte: new Date(now + 15 * MIN) } }, include: { registrations: { select: { userId: true } }, speakers: { where: { cohost: true, userId: { not: null } }, select: { userId: true } } } });
    for (const e of soon) {
      await this.prisma.liveEvent.update({ where: { id: e.id }, data: { remindedSoonAt: new Date() } });
      const mins = Math.max(1, Math.round((e.startsAt.getTime() - now) / MIN));
      this.notifications.notify(e.registrations.map(r => r.userId), { type: 'live', title: 'Starting soon', body: `${e.title} starts in ${mins} minutes.`, href: `/events/${e.slug}/live`, pushTag: `event-${e.id}` }, {
        subject: `Starting soon: ${e.title}`, badge: 'Live event', title: `Starts in ${mins} minutes.`, text: `“${e.title}” is about to start. Join from the event page; it opens by itself when the host starts.`, cta: 'Join the event', kind: 'live',
      });
      // The people running it: a nudge to open the room
      this.notifications.notify([...new Set([e.hostId, ...e.speakers.map(s => s.userId!)])], { type: 'live', title: 'Your event starts soon', body: `Open the room and start “${e.title}”.`, href: `/events/${e.slug}/live` });
    }
  }

  /** Every 15 minutes: close events left running an hour past their end */
  @Cron('*/15 * * * *')
  async closeStale() {
    const live = await this.prisma.liveEvent.findMany({ where: { status: 'LIVE' }, select: { id: true, startsAt: true, durationMins: true, dailyRoomUrl: true } });
    for (const e of live) if (endsAt(e).getTime() + 60 * MIN < Date.now()) await this.close(e).catch(err => this.logger.warn(`Could not close event ${e.id}: ${err.message}`));
  }
}
