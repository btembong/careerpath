import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserProfile } from '@prisma/client';
import { UserRole } from '@cpa/shared';
import { JwtAuthGuard } from '../auth/guards/jwt.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { PromoInput, PromosService } from './promos.service';

/**
 * For anyone, signed in or not: the app's visitors and the main WordPress website (through /promo.js, which is
 * why this path, and only this one, also accepts requests from careerpathafrica.com).
 */
@ApiTags('promos')
@Controller('promos/public')
export class PromosPublicController {
  constructor(private readonly svc: PromosService) {}

  @Get('current')
  @ApiOperation({ summary: 'Public: the promo running now for visitors on this site (app or website), or null' })
  current(@Query('site') site: string) { return this.svc.current(site === 'website' ? 'WEBSITE' : 'APP', null); }

  @Post(':id/shown')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 60_000, limit: 20 } })
  shown(@Param('id') id: string) { return this.svc.count(id, 'shown'); }

  @Post(':id/clicked')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { ttl: 60_000, limit: 20 } })
  clicked(@Param('id') id: string) { return this.svc.count(id, 'clicked'); }
}

@ApiTags('promos')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('promos')
export class PromosController {
  constructor(private readonly svc: PromosService) {}

  @Get('current')
  @ApiOperation({ summary: 'The promo running now for this signed-in person on the app, or null' })
  current(@CurrentUser() user: UserProfile) { return this.svc.current('APP', user); }
}

@ApiTags('promos')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@Controller('admin/promos')
export class PromosAdminController {
  constructor(private readonly svc: PromosService) {}

  @Get()
  @ApiOperation({ summary: 'Admin: every promo, with how often it was shown and clicked' })
  list() { return this.svc.list(); }

  @Post()
  @ApiOperation({ summary: 'Admin: a new promo (switching it on switches off any that overlaps)' })
  create(@CurrentUser() admin: UserProfile, @Body() dto: PromoInput) { return this.svc.create(admin, dto); }

  @Patch(':id')
  @ApiOperation({ summary: 'Admin: change a promo, or switch it on or off' })
  update(@Param('id') id: string, @Body() dto: PromoInput) { return this.svc.update(id, dto); }

  @Delete(':id')
  @ApiOperation({ summary: 'Admin: delete a promo' })
  remove(@Param('id') id: string) { return this.svc.remove(id); }
}
