import { Injectable, Logger, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios, { AxiosInstance } from 'axios';

/**
 * Thin wrapper around the Daily.co REST API.
 * All video room and token operations go through here.
 *
 * Security rules enforced here:
 *  - Rooms are always time-boxed (nbf + exp on creation)
 *  - Tokens are always per-request, per-user — never cached or reused
 *  - Students get `is_owner: false` tokens; teachers get `is_owner: true`
 *  - Correct answers and room tokens are never sent to the frontend together
 */
@Injectable()
export class DailyService {
  private readonly client: AxiosInstance;
  private readonly domain: string;
  private readonly logger = new Logger(DailyService.name);

  /**
   * DAILY_FAKE=1 stands in for Daily on a developer's computer (no key yet): rooms and tokens are made up and
   * the portal shows the call screens without audio. Refused in production.
   */
  readonly fake: boolean;

  constructor(private config: ConfigService) {
    this.domain = config.getOrThrow<string>('DAILY_DOMAIN');
    this.fake = config.get<string>('DAILY_FAKE') === '1';
    if (this.fake && process.env.NODE_ENV === 'production') {
      this.logger.error('DAILY_FAKE is set but ignored in production');
      this.fake = false;
    }
    if (this.fake) this.logger.warn('[DAILY_FAKE] calls use stand-in rooms: no audio');

    this.client = axios.create({
      baseURL: 'https://api.daily.co/v1',
      headers: {
        Authorization: `Bearer ${config.getOrThrow<string>('DAILY_API_KEY')}`,
        'Content-Type': 'application/json',
      },
      timeout: 10_000,
    });
  }

  /**
   * Create a private, time-boxed Daily.co room for a live class.
   * nbf = class start time, exp = class start + duration
   * Returns the room URL stored on LiveClass.dailyRoomUrl
   */
  async createRoom(options: CreateRoomOptions): Promise<DailyRoom> {
    const { name, startsAt, durationMinutes = 90, maxParticipants } = options;
    const nbf = Math.floor(startsAt.getTime() / 1000);
    const exp = nbf + durationMinutes * 60;

    try {
      const res = await this.client.post<DailyRoom>('/rooms', {
        name,
        privacy: 'private',
        properties: {
          nbf,
          // ── Multi-participant UX ──────────────────────────
          enable_chat: true,
          enable_screenshare: true,
          enable_network_ui: true,
          // Pre-join screen: camera/mic preview before entering
          enable_prejoin_ui: true,
          // Knocking: students appear in a waiting room; teacher admits them
          enable_knocking: true,
          // Auto-admit when teacher is already in the room (reduces friction)
          // Owner can toggle knocking off inside the room
          // ── Participant cap ───────────────────────────────
          // +2 buffer for teacher + potential admin observer
          ...(maxParticipants ? { max_participants: maxParticipants + 2 } : {}),
          // ── Recording ────────────────────────────────────
          // Cloud recording is enabled per-token for owner (teacher)
          // so no room-level recording flag needed here
          // ── Media defaults ───────────────────────────────
          start_video_off: false,
          start_audio_off: true,   // Students join muted — teacher unmutes as needed
          // ── Expiry buffer: allow 15 min grace after class ends ──
          exp: exp + 15 * 60,
        },
      });
      this.logger.log(`Created Daily.co room: ${res.data.name} (max: ${maxParticipants ?? 'unlimited'})`);
      return res.data;
    } catch (err: any) {
      this.logger.error('Failed to create Daily.co room', err.response?.data ?? err.message);
      throw new InternalServerErrorException('Could not create video room');
    }
  }

  /**
   * A live event room in broadcast mode: only owners (hosts and co-hosts) send video and sound, everyone
   * else watches, so it stays smooth on phones. No pre-join screen or waiting room; our own Q&A replaces chat.
   * Our Daily plan allows at most 200 people in a room (checked 2 December 2026).
   */
  async createEventRoom(name: string, durationMinutes: number, maxParticipants: number): Promise<DailyRoom> {
    if (this.fake) return { id: name, name, url: `https://fake-events.daily.co/${name}`, created_at: new Date().toISOString(), privacy: 'private' } as unknown as DailyRoom;
    try {
      const res = await this.client.post<DailyRoom>('/rooms', { name, privacy: 'private', properties: this.eventRoomProperties(durationMinutes, maxParticipants) });
      this.logger.log(`Created Daily event room: ${res.data.name} (up to ${maxParticipants})`);
      return res.data;
    } catch (err: any) {
      this.logger.error('Failed to create event room', err.response?.data ?? err.message);
      // Daily refused the size (our limit was lowered on their side): open the room at the standard size
      if (maxParticipants > EVENT_ROOM_MAX && /max_participants/i.test(JSON.stringify(err.response?.data ?? ''))) {
        this.logger.warn(`Event room ${name}: Daily refused ${maxParticipants} people, opening it for ${EVENT_ROOM_MAX}`);
        return this.createEventRoom(name, durationMinutes, EVENT_ROOM_MAX);
      }
      throw new InternalServerErrorException('Could not open the event room');
    }
  }

  /**
   * Broadcast room settings. Above 200 people Daily's "large calls" settings apply (their scaling guide):
   * terse logging and Prebuilt's large-call mode, on the SFU (Daily's default).
   */
  private eventRoomProperties(durationMinutes: number, maxParticipants: number) {
    return {
      owner_only_broadcast: true,
      max_participants: maxParticipants,
      enable_prejoin_ui: false, enable_knocking: false, enable_chat: false,
      enable_screenshare: true, enable_network_ui: true,
      start_video_off: false, start_audio_off: false,
      ...(maxParticipants > EVENT_ROOM_MAX && { enable_terse_logging: true, experimental_optimize_large_calls: true }),
      // Runs over by up to an hour before the room closes itself
      exp: Math.floor(Date.now() / 1000) + (durationMinutes + 60) * 60,
      eject_at_room_exp: true,
    };
  }

  /**
   * Whether Daily lets us open an event room this large: makes a short-lived test room and deletes it.
   * Daily's limit above 200 is raised by their support, so this is checked before an admin raises ours.
   */
  async canHoldEventRoom(maxParticipants: number): Promise<{ ok: boolean; reason?: string }> {
    if (this.fake) return { ok: true };
    const name = `cpa-sizecheck-${Date.now()}`;
    try {
      await this.client.post('/rooms', { name, privacy: 'private', properties: { ...this.eventRoomProperties(5, maxParticipants), exp: Math.floor(Date.now() / 1000) + 300 } });
      await this.client.delete(`/rooms/${name}`).catch(() => {});
      return { ok: true };
    } catch (err: any) {
      const info = err.response?.data?.info ?? err.response?.data?.error ?? err.message;
      return { ok: false, reason: String(info) };
    }
  }

  /**
   * A voice call room: audio only, no waiting room or pre-join screen, closes 3 hours after it opens.
   */
  async createCallRoom(name: string, maxParticipants: number): Promise<DailyRoom> {
    if (this.fake) return { id: name, name, url: `https://fake-calls.daily.co/${name}`, created_at: new Date().toISOString(), privacy: 'private' } as unknown as DailyRoom;
    try {
      const res = await this.client.post<DailyRoom>('/rooms', {
        name, privacy: 'private',
        properties: {
          exp: Math.floor(Date.now() / 1000) + 3 * 3600,
          max_participants: maxParticipants,
          start_video_off: true, start_audio_off: false,
          enable_prejoin_ui: false, enable_knocking: false, enable_screenshare: false, enable_chat: false,
          eject_at_room_exp: true,
        },
      });
      return res.data;
    } catch (err: any) {
      this.logger.error('Failed to create call room', err.response?.data ?? err.message);
      throw new InternalServerErrorException('Could not start the call');
    }
  }

  /**
   * Issue a per-request, per-user meeting token.
   * Owner tokens (teachers) can mute/remove participants and manage the room.
   * Never reuse or cache a token across users.
   */
  async createToken(options: CreateTokenOptions): Promise<string> {
    const { roomName, userId, userName, isOwner, exp } = options;
    if (this.fake && roomName.startsWith('call-')) return `fake.${userId}`;

    try {
      const res = await this.client.post<{ token: string }>('/meeting-tokens', {
        properties: {
          room_name: roomName,
          user_id: userId,
          user_name: userName,
          is_owner: isOwner,
          exp: exp ? Math.floor(exp.getTime() / 1000) : undefined,
          // Enable data channels for Excalidraw whiteboard sync
          enable_recording: isOwner ? 'cloud' : undefined,
        },
      });
      return res.data.token;
    } catch (err: any) {
      this.logger.error('Failed to create Daily.co token', err.response?.data ?? err.message);
      throw new InternalServerErrorException('Could not issue video token');
    }
  }

  /**
   * Who was in a room, from Daily's meeting history: seconds each person (by the user_id in their token)
   * spent in it, across every meeting held there. null when it can't be told (Daily faked or unreachable).
   */
  async roomAttendance(roomName: string): Promise<Map<string, number> | null> {
    if (this.fake) return null;
    try {
      const res = await this.client.get('/meetings', { params: { room: roomName, limit: 20 } });
      const seconds = new Map<string, number>();
      for (const m of res.data?.data ?? []) {
        for (const p of m.participants ?? []) {
          if (!p.user_id) continue;
          seconds.set(p.user_id, (seconds.get(p.user_id) ?? 0) + (Number(p.duration) || 0));
        }
      }
      return seconds;
    } catch (err: any) {
      if (err.response?.status === 404) return new Map();
      this.logger.warn(`Could not read meetings for ${roomName}: ${err.response?.status ?? err.message}`);
      return null;
    }
  }

  /** How many people are connected to a room right now; null when it can't be told (Daily faked or unreachable). */
  async roomPresence(roomName: string): Promise<number | null> {
    if (this.fake) return null;
    try {
      const res = await this.client.get(`/rooms/${encodeURIComponent(roomName)}/presence`);
      return typeof res.data?.total_count === 'number' ? res.data.total_count : (res.data?.data ?? []).length;
    } catch (err: any) {
      // A room that's gone has nobody in it
      if (err.response?.status === 404) return 0;
      return null;
    }
  }

  /**
   * Force-close a room when a class ends.
   * Ejects all participants and makes the room inaccessible.
   */
  async closeRoom(roomName: string): Promise<void> {
    if (this.fake && roomName.startsWith('call-')) return;
    try {
      await this.client.delete(`/rooms/${roomName}`);
      this.logger.log(`Closed Daily.co room: ${roomName}`);
    } catch (err: any) {
      // Log but don't throw — closing failure must not crash the end-class flow
      this.logger.error(`Failed to close room ${roomName}`, err.response?.data ?? err.message);
    }
  }

  /** One recording, straight from Daily: used to check a webhook's claim before trusting it. */
  async getRecording(id: string): Promise<{ id: string; room_name: string; status: string; duration?: number } | null> {
    try { return (await this.client.get(`/recordings/${encodeURIComponent(id)}`)).data; }
    catch (err: any) { this.logger.warn(`Recording ${id} not found at Daily: ${err.response?.status ?? err.message}`); return null; }
  }

  /** Finished recordings for a room, newest first. */
  async listRecordings(roomName: string): Promise<{ id: string; room_name: string; status: string; start_ts?: number }[]> {
    try {
      const res = await this.client.get('/recordings', { params: { room_name: roomName, limit: 20 } });
      return (res.data?.data ?? []).filter((r: any) => r.room_name === roomName && r.status === 'finished');
    } catch (err: any) { this.logger.warn(`Could not list recordings for ${roomName}: ${err.response?.status ?? err.message}`); return []; }
  }

  /** A short-lived link to watch or download a recording: by default long enough for one viewing. */
  async recordingLink(id: string, validForSecs = 3 * 3600): Promise<{ url: string; expires: number } | null> {
    try {
      const res = await this.client.get(`/recordings/${encodeURIComponent(id)}/access-link`, { params: { valid_for_secs: Math.round(validForSecs) } });
      return res.data?.download_link ? { url: res.data.download_link, expires: res.data.expires } : null;
    } catch (err: any) { this.logger.warn(`No access link for recording ${id}: ${err.response?.status ?? err.message}`); return null; }
  }

  /** Extract the room name from a Daily.co room URL. */
  roomNameFromUrl(url: string): string {
    return url.split('/').pop() ?? url;
  }
}

// ── Types ─────────────────────────────────────────────────

/**
 * Daily's standard room size: 200 people. Larger rooms (up to 1,000) need Daily support to raise our domain's
 * limit first; the events setting in the admin raises ours only after a test room of that size works.
 */
export const EVENT_ROOM_MAX = 200;
/** The most an admin may set: Daily's "large calls" ceiling (beyond that is interactive live streaming) */
export const EVENT_ROOM_CEILING = 1000;

export interface CreateRoomOptions {
  name: string;
  startsAt: Date;
  durationMinutes?: number;
  /** Cohort student count — used to cap the room. Teacher + 2 buffer added automatically. */
  maxParticipants?: number;
}

export interface CreateTokenOptions {
  roomName: string;
  userId: string;
  userName: string;
  isOwner: boolean;
  exp?: Date;
}

export interface DailyRoom {
  id: string;
  name: string;
  url: string;
  privacy: string;
  created_at: string;
}
