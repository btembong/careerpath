import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Promo, UserProfile } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { cleanImageUrl } from '../platform-courses/question-media';

const AUDIENCES = ['VISITOR', 'STUDENT', 'TEACHER'];
const SITES = ['APP', 'WEBSITE'];
const FREQUENCIES = ['ONCE', 'DAILY', 'EVERY'];
const TRIGGERS = ['DELAY', 'SCROLL', 'NOW'];

export interface PromoInput {
  eyebrow?: string | null; headline?: string; body?: string | null; imageUrl?: string | null;
  buttonLabel?: string; buttonUrl?: string; countdownTo?: string | null;
  audience?: string[]; sites?: string[]; startsAt?: string; endsAt?: string;
  frequency?: string; trigger?: string; active?: boolean;
}

/** What a visitor's browser gets: the words and the rules, never the counts */
const forVisitor = (p: Promo) => ({
  id: p.id, eyebrow: p.eyebrow, headline: p.headline, body: p.body, imageUrl: p.imageUrl,
  buttonLabel: p.buttonLabel, buttonUrl: p.buttonUrl, countdownTo: p.countdownTo,
  frequency: p.frequency, trigger: p.trigger, endsAt: p.endsAt,
});

/**
 * Promo popups. Admins write them; one runs at a time between its dates. The app shows it to visitors and
 * signed-in people it's meant for; the main WordPress website shows it through /promo.js. Nobody sees a promo
 * for an event they've already registered for.
 */
@Injectable()
export class PromosService {
  constructor(private prisma: PrismaService) {}

  /** The promo running now for this site and person, or null */
  async current(site: string, user: UserProfile | null) {
    if (!SITES.includes(site)) throw new BadRequestException('Unknown site');
    const who = !user ? 'VISITOR' : user.role === 'STUDENT' ? 'STUDENT' : user.role === 'TEACHER' ? 'TEACHER' : null;
    if (!who) return null; // admins and other staff never get promos
    const now = new Date();
    const p = await this.prisma.promo.findFirst({
      where: { active: true, startsAt: { lte: now }, endsAt: { gt: now }, sites: { has: site }, audience: { has: who } },
      orderBy: { startsAt: 'desc' },
    });
    if (!p) return null;
    // Already did what it asks: registered for the event it points to
    const slug = p.buttonUrl.match(/\/events\/([\w-]+)/)?.[1];
    if (user && slug) {
      const done = await this.prisma.eventRegistration.count({ where: { userId: user.id, event: { slug } } });
      if (done) return null;
    }
    return { ...forVisitor(p), ...(slug ? await this.eventOf(slug) : { event: null, speakers: [] }) };
  }

  /** A promo for an event carries the event's title and time, and its speakers with their photos */
  private async eventOf(slug: string) {
    const e = await this.prisma.liveEvent.findFirst({ where: { slug, status: { in: ['PUBLISHED', 'LIVE'] } }, include: { speakers: { orderBy: { sortOrder: 'asc' } } } });
    if (!e) return { event: null, speakers: [] };
    const people = await this.prisma.userProfile.findMany({ where: { id: { in: e.speakers.map(s => s.userId).filter((x): x is string => !!x) } }, select: { id: true, avatarUrl: true } });
    const photo = new Map(people.map(x => [x.id, x.avatarUrl]));
    return {
      event: { title: e.title, slug: e.slug, startsAt: e.startsAt, durationMins: e.durationMins },
      speakers: e.speakers.slice(0, 8).map(s => ({ name: s.name, title: s.title, host: s.userId === e.hostId, photo: s.userId ? photo.get(s.userId) ?? null : null })),
    };
  }

  async count(id: string, what: 'shown' | 'clicked') {
    await this.prisma.promo.updateMany({ where: { id }, data: { [what]: { increment: 1 } } });
    return { ok: true };
  }

  // ── Admin ──────────────────────────────────────────────────

  list() {
    return this.prisma.promo.findMany({ orderBy: [{ active: 'desc' }, { startsAt: 'desc' }], take: 100 });
  }

  private parse(dto: PromoInput, current?: Promo) {
    const text = (v: string | null | undefined, max: number) => (v == null ? null : String(v).trim().slice(0, max) || null);
    const headline = dto.headline !== undefined ? text(dto.headline, 120) : current?.headline;
    if (!headline) throw new BadRequestException('Write the headline');
    const buttonLabel = dto.buttonLabel !== undefined ? text(dto.buttonLabel, 40) : current?.buttonLabel;
    if (!buttonLabel) throw new BadRequestException('Write the button’s words');
    const buttonUrl = dto.buttonUrl !== undefined ? text(dto.buttonUrl, 500) : current?.buttonUrl;
    if (!buttonUrl || !(/^\/[^\s/]/.test(buttonUrl) || /^https:\/\/\S+$/.test(buttonUrl))) throw new BadRequestException('The button needs a link: a page on the app (/events/…) or a full https:// link');
    const startsAt = dto.startsAt !== undefined ? new Date(dto.startsAt) : current?.startsAt;
    const endsAt = dto.endsAt !== undefined ? new Date(dto.endsAt) : current?.endsAt;
    if (!startsAt || !endsAt || isNaN(+startsAt) || isNaN(+endsAt)) throw new BadRequestException('Pick when it starts and ends');
    if (endsAt <= startsAt) throw new BadRequestException('It must end after it starts');
    const countdownTo = dto.countdownTo !== undefined ? (dto.countdownTo ? new Date(dto.countdownTo) : null) : current?.countdownTo ?? null;
    if (countdownTo && isNaN(+countdownTo)) throw new BadRequestException('The countdown date isn’t valid');
    const list = (v: string[] | undefined, allowed: string[], cur: string[] | undefined, what: string) => {
      const out = v !== undefined ? [...new Set((v ?? []).filter(x => allowed.includes(x)))] : cur ?? [];
      if (!out.length) throw new BadRequestException(`Pick at least one ${what}`);
      return out;
    };
    const frequency = dto.frequency ?? current?.frequency ?? 'DAILY';
    const trigger = dto.trigger ?? current?.trigger ?? 'DELAY';
    if (!FREQUENCIES.includes(frequency) || !TRIGGERS.includes(trigger)) throw new BadRequestException('Unknown setting');
    return {
      headline, buttonLabel, buttonUrl, startsAt, endsAt, countdownTo, frequency, trigger,
      eyebrow: dto.eyebrow !== undefined ? text(dto.eyebrow, 60) : current?.eyebrow ?? null,
      body: dto.body !== undefined ? text(dto.body, 400) : current?.body ?? null,
      imageUrl: dto.imageUrl !== undefined ? cleanImageUrl(dto.imageUrl) : current?.imageUrl ?? null,
      audience: list(dto.audience, AUDIENCES, current?.audience, 'audience'),
      sites: list(dto.sites, SITES, current?.sites, 'site'),
    };
  }

  /** Switching one on switches off any other that overlaps it: one promo at a time */
  private async onlyOne(id: string, startsAt: Date, endsAt: Date) {
    await this.prisma.promo.updateMany({ where: { id: { not: id }, active: true, startsAt: { lt: endsAt }, endsAt: { gt: startsAt } }, data: { active: false } });
  }

  async create(admin: UserProfile, dto: PromoInput) {
    const data = this.parse(dto);
    const p = await this.prisma.promo.create({ data: { ...data, active: !!dto.active, createdById: admin.id } });
    if (p.active) await this.onlyOne(p.id, p.startsAt, p.endsAt);
    return p;
  }

  async update(id: string, dto: PromoInput) {
    const current = await this.prisma.promo.findUnique({ where: { id } });
    if (!current) throw new NotFoundException('Promo not found');
    const data = this.parse(dto, current);
    const p = await this.prisma.promo.update({ where: { id }, data: { ...data, ...(dto.active !== undefined && { active: !!dto.active }) } });
    if (p.active) await this.onlyOne(p.id, p.startsAt, p.endsAt);
    return p;
  }

  async remove(id: string) {
    await this.prisma.promo.deleteMany({ where: { id } });
    return { deleted: true };
  }
}
