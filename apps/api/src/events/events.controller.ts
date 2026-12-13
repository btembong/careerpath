import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserProfile } from '@prisma/client';
import { UserRole } from '@cpa/shared';
import { JwtAuthGuard } from '../auth/guards/jwt.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { EventInput, EventsService } from './events.service';

/** Event pages anyone can open, signed in or not */
@ApiTags('events')
@Controller('events/public')
export class EventsPublicController {
  constructor(private readonly svc: EventsService) {}

  @Get()
  @ApiOperation({ summary: 'Public: upcoming and live events' })
  list() { return this.svc.listPublic(); }

  @Get(':slug')
  @ApiOperation({ summary: 'Public: one event, with its speakers and places left' })
  one(@Param('slug') slug: string) { return this.svc.getPublic(slug); }
}

@ApiTags('events')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('events')
export class EventsController {
  constructor(private readonly svc: EventsService) {}

  @Get('mine')
  @ApiOperation({ summary: 'My events: registered, hosting, and others coming up' })
  mine(@CurrentUser() user: UserProfile) { return this.svc.mine(user); }

  @Get(':slug/me')
  @ApiOperation({ summary: 'Whether I am registered for an event, my role in it, and whether I can register' })
  me(@CurrentUser() user: UserProfile, @Param('slug') slug: string) { return this.svc.myStatus(user, slug); }

  @Post(':id/register')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Register for an event (places are checked in one transaction)' })
  register(@CurrentUser() user: UserProfile, @Param('id') id: string) { return this.svc.register(user, id); }

  @Delete(':id/register')
  @ApiOperation({ summary: 'Give up my place (only before I have joined)' })
  unregister(@CurrentUser() user: UserProfile, @Param('id') id: string) { return this.svc.unregister(user, id); }

  @Get(':id/room')
  @ApiOperation({ summary: 'The room page: the event, my role, people watching, and whether I can start it' })
  room(@CurrentUser() user: UserProfile, @Param('id') id: string) { return this.svc.room(user, id); }

  @Post(':id/start')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Host: open the broadcast room (from 30 minutes before) and tell everyone registered' })
  start(@CurrentUser() user: UserProfile, @Param('id') id: string) { return this.svc.start(user, id); }

  @Post(':id/end')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Host: end the event, close the room and keep the whiteboard' })
  end(@CurrentUser() user: UserProfile, @Param('id') id: string) { return this.svc.end(user, id); }

  @Post(':id/token')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'A pass into the Daily room: hosts send video, everyone else watches (counts as attending)' })
  token(@CurrentUser() user: UserProfile, @Param('id') id: string) { return this.svc.token(user, id); }

  @Get(':id/questions')
  @ApiOperation({ summary: 'Q&A: questions with upvotes (hosts also see hidden ones)' })
  questions(@CurrentUser() user: UserProfile, @Param('id') id: string) { return this.svc.questions(user, id); }

  @Post(':id/questions')
  @ApiOperation({ summary: 'Ask a question (before or during the event)' })
  ask(@CurrentUser() user: UserProfile, @Param('id') id: string, @Body() body: { body: string }) { return this.svc.ask(user, id, body?.body); }

  @Post('questions/:qid/vote')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Upvote a question, or take the vote back' })
  vote(@CurrentUser() user: UserProfile, @Param('qid') qid: string) { return this.svc.vote(user, qid); }

  @Patch('questions/:qid')
  @ApiOperation({ summary: 'Host: mark answered, hide, put on screen, or answer in writing' })
  moderate(@CurrentUser() user: UserProfile, @Param('qid') qid: string, @Body() body: { status?: string; spotlight?: boolean; answer?: string | null }) { return this.svc.moderate(user, qid, body ?? {}); }

  @Get(':id/polls')
  @ApiOperation({ summary: 'Polls: results once you have voted, when closed, or for hosts' })
  polls(@CurrentUser() user: UserProfile, @Param('id') id: string) { return this.svc.polls(user, id); }

  @Post(':id/polls')
  @ApiOperation({ summary: 'Host: start a poll (closes the one before)' })
  createPoll(@CurrentUser() user: UserProfile, @Param('id') id: string, @Body() body: { question?: string; options?: string[] }) { return this.svc.createPoll(user, id, body ?? {}); }

  @Post('polls/:pid/vote')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Vote in a poll, once' })
  votePoll(@CurrentUser() user: UserProfile, @Param('pid') pid: string, @Body() body: { choice: number }) { return this.svc.votePoll(user, pid, Number(body?.choice)); }

  @Post('polls/:pid/close')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Host: close a poll and show everyone the results' })
  closePoll(@CurrentUser() user: UserProfile, @Param('pid') pid: string) { return this.svc.closePoll(user, pid); }
}

@ApiTags('events')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@Controller('admin/events')
export class EventsAdminController {
  constructor(private readonly svc: EventsService) {}

  @Get()
  @ApiOperation({ summary: 'Admin: every event with registered and attended counts' })
  list() { return this.svc.adminList(); }

  @Get('settings')
  @ApiOperation({ summary: 'Admin: how many people one event room holds (places = room size less 10 for the stage)' })
  settings() { return this.svc.settings(); }

  @Patch('settings')
  @ApiOperation({ summary: 'Admin: change the room size; above 200 a test room at Daily must open first' })
  setSettings(@Body() body: { roomMax: number }) { return this.svc.setRoomMax(Number(body?.roomMax)); }

  @Get(':id')
  @ApiOperation({ summary: 'Admin: one event, for editing' })
  one(@Param('id') id: string) { return this.svc.adminGet(id); }

  @Get(':id/registrations')
  @ApiOperation({ summary: 'Admin: who registered and who joined' })
  registrations(@Param('id') id: string) { return this.svc.registrations(id); }

  @Post()
  @ApiOperation({ summary: 'Admin: create an event (a draft until published)' })
  create(@CurrentUser() user: UserProfile, @Body() body: EventInput) { return this.svc.create(user, body ?? {}); }

  @Patch(':id')
  @ApiOperation({ summary: 'Admin: change an event; a new time tells everyone registered' })
  update(@Param('id') id: string, @Body() body: EventInput) { return this.svc.update(id, body ?? {}); }

  @Post(':id/publish')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Admin: open registration' })
  publish(@Param('id') id: string) { return this.svc.publish(id); }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Admin: cancel, and tell everyone registered' })
  cancel(@Param('id') id: string) { return this.svc.cancel(id); }
}
