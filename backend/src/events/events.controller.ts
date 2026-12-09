import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Param,
  Body,
  Res,
  HttpCode,
  HttpStatus,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { AdminOrMobileManageGuard } from '../auth/admin-or-mobile-manage.guard';
import { EventsService } from './events.service';
import { CreateEventDto } from './dto/create-event.dto';
import { UpdateEventDto } from './dto/update-event.dto';
import { TenantId } from '../auth/tenant-id.decorator';

@UseGuards(AdminOrMobileManageGuard)
@Controller('admin/events')
export class EventsController {
  constructor(private readonly eventsService: EventsService) {}

  @Get()
  findAll(@TenantId() tenantId: string) {
    return this.eventsService.findAllWithCounts(tenantId);
  }

  @Get(':eventId')
  findOne(@TenantId() tenantId: string, @Param('eventId') eventId: string) {
    return this.eventsService.findOne(tenantId, eventId);
  }

  @Post()
  create(@TenantId() tenantId: string, @Body() dto: CreateEventDto) {
    return this.eventsService.create(tenantId, dto);
  }

  @Put(':eventId')
  update(
    @TenantId() tenantId: string,
    @Param('eventId') eventId: string,
    @Body() dto: UpdateEventDto,
  ) {
    return this.eventsService.update(tenantId, eventId, dto);
  }

  @Delete(':eventId')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@TenantId() tenantId: string, @Param('eventId') eventId: string) {
    return this.eventsService.remove(tenantId, eventId);
  }

  @Get(':eventId/reservations')
  getReservations(
    @TenantId() tenantId: string,
    @Param('eventId') eventId: string,
  ) {
    return this.eventsService.getReservations(tenantId, eventId);
  }

  @Post(':eventId/remind')
  sendRemind(@TenantId() tenantId: string, @Param('eventId') eventId: string) {
    return this.eventsService.sendRemind(tenantId, eventId);
  }

  @Post(':eventId/checkin')
  checkin(
    @TenantId() tenantId: string,
    @Param('eventId') eventId: string,
    @Body() body: { memberId: string },
  ) {
    return this.eventsService.checkin(tenantId, eventId, body.memberId);
  }

  @Post(':eventId/message')
  sendMessage(
    @TenantId() tenantId: string,
    @Param('eventId') eventId: string,
    @Body() body: { content: string; sendLine: boolean },
  ) {
    return this.eventsService.sendMessage(
      tenantId,
      eventId,
      body.content,
      body.sendLine,
    );
  }

  @Patch(':eventId/roster-share')
  toggleRosterShare(
    @TenantId() tenantId: string,
    @Param('eventId') eventId: string,
    @Body() body: { enabled: boolean },
  ) {
    return this.eventsService.toggleRosterShare(
      tenantId,
      eventId,
      body.enabled,
    );
  }

  @Get(':eventId/change-notification/preview')
  getChangeNotificationPreview(
    @TenantId() tenantId: string,
    @Param('eventId') eventId: string,
  ) {
    return this.eventsService.getChangeNotificationPreview(tenantId, eventId);
  }

  @Get(':eventId/change-notification/history')
  getChangeNotificationHistory(
    @TenantId() tenantId: string,
    @Param('eventId') eventId: string,
  ) {
    return this.eventsService.getChangeNotificationHistory(tenantId, eventId);
  }

  @Post(':eventId/change-notification')
  sendChangeNotification(
    @TenantId() tenantId: string,
    @Param('eventId') eventId: string,
    @Body()
    body: {
      notificationTitle: string;
      reason?: string;
      newLocation?: string;
      newTime?: string;
      newContent?: string;
      freeMessage?: string;
      isTest?: boolean;
      testLineUserId?: string;
    },
  ) {
    return this.eventsService.sendChangeNotification(tenantId, eventId, body);
  }

  @Post(':eventId/collab-request')
  requestCollab(
    @TenantId() tenantId: string,
    @Param('eventId') eventId: string,
    @Body()
    body: { targetTenantIds?: string[]; targetTenantId?: string },
  ) {
    const targetTenantIds = Array.isArray(body.targetTenantIds)
      ? body.targetTenantIds
      : body.targetTenantId
        ? [body.targetTenantId]
        : [];
    return this.eventsService.requestCollab(tenantId, eventId, targetTenantIds);
  }

  @Get(':eventId/export')
  async exportCsv(
    @TenantId() tenantId: string,
    @Param('eventId') eventId: string,
    @Res() res: Response,
  ) {
    const csv = await this.eventsService.exportCsv(tenantId, eventId);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="event-${eventId}.csv"`,
    );
    res.send('﻿' + csv);
  }
}
