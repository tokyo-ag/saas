import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  UseGuards,
  Query,
} from '@nestjs/common';
import {
  LiffService,
  CreateReservationDto,
  SubmitReviewDto,
  SendMessageDto,
} from './liff.service';
import { LiffGuard } from '../auth/liff.guard';
import { LiffUser } from '../auth/liff-user.decorator';
import { LineScenarioService } from '../line-scenario/line-scenario.service';

// /api/liff/:tenantId/... という URL で受け付ける
@Controller('liff/:tenantId')
export class LiffController {
  constructor(
    private readonly liffService: LiffService,
    private readonly lineScenarioService: LineScenarioService,
  ) {}

  // ---- 認証不要（公開） ----

  @Get()
  getTenantInfo(@Param('tenantId') tenantId: string) {
    return this.liffService.getTenantInfo(tenantId);
  }

  @Post('access')
  recordAccess(@Param('tenantId') tenantId: string) {
    return this.liffService.recordAccess(tenantId);
  }

  @Get('events')
  getEvents(@Param('tenantId') tenantId: string) {
    return this.liffService.getEvents(tenantId);
  }

  @Get('activity')
  getRecentActivity(@Param('tenantId') tenantId: string) {
    return this.liffService.getRecentActivity(tenantId);
  }

  @Get('reviews')
  getPublishedTenantReviews(@Param('tenantId') tenantId: string) {
    return this.liffService.getPublishedTenantReviews(tenantId);
  }

  @Get('events/:eventId')
  getEvent(
    @Param('tenantId') tenantId: string,
    @Param('eventId') eventId: string,
  ) {
    return this.liffService.getEvent(tenantId, eventId);
  }

  // ---- 認証必須（LINEトークン検証） ----

  @UseGuards(LiffGuard)
  @Get('events/:eventId/my-reservation')
  getMyReservation(
    @Param('tenantId') tenantId: string,
    @Param('eventId') eventId: string,
    @LiffUser() lineUserId: string,
  ) {
    return this.liffService.getMyReservation(tenantId, eventId, lineUserId);
  }

  @UseGuards(LiffGuard)
  @Get('events/:eventId/reservation-preview')
  getReservationPreview(
    @Param('tenantId') tenantId: string,
    @Param('eventId') eventId: string,
    @LiffUser() lineUserId: string,
  ) {
    return this.liffService.getReservationPreview(
      tenantId,
      eventId,
      lineUserId,
    );
  }

  // 旧フロントが残っている間も、予約時メッセージを正しく返す。
  @UseGuards(LiffGuard)
  @Get('events/:eventId/remind-preview')
  getLegacyReservationPreview(
    @Param('tenantId') tenantId: string,
    @Param('eventId') eventId: string,
    @LiffUser() lineUserId: string,
  ) {
    return this.liffService.getReservationPreview(
      tenantId,
      eventId,
      lineUserId,
    );
  }

  @UseGuards(LiffGuard)
  @Get('my-reservations')
  getMyReservations(
    @Param('tenantId') tenantId: string,
    @LiffUser() lineUserId: string,
  ) {
    return this.liffService.getMyReservations(tenantId, lineUserId);
  }

  @UseGuards(LiffGuard)
  @Get('review')
  getMyTenantReview(
    @Param('tenantId') tenantId: string,
    @LiffUser() lineUserId: string,
  ) {
    return this.liffService.getMyTenantReview(tenantId, lineUserId);
  }

  @UseGuards(LiffGuard)
  @Post('review')
  submitTenantReview(
    @Param('tenantId') tenantId: string,
    @LiffUser() lineUserId: string,
    @Body() dto: SubmitReviewDto,
  ) {
    return this.liffService.submitTenantReview(tenantId, lineUserId, dto);
  }

  @UseGuards(LiffGuard)
  @Post('reservations')
  createReservation(
    @Param('tenantId') tenantId: string,
    @LiffUser() lineUserId: string,
    @Body() dto: CreateReservationDto,
  ) {
    return this.liffService.createReservation(tenantId, lineUserId, dto);
  }

  @UseGuards(LiffGuard)
  @Delete('reservations/:reservationId')
  cancelReservation(
    @Param('tenantId') tenantId: string,
    @Param('reservationId') reservationId: string,
    @LiffUser() lineUserId: string,
  ) {
    return this.liffService.cancelReservation(
      tenantId,
      reservationId,
      lineUserId,
    );
  }

  @UseGuards(LiffGuard)
  @Post('join')
  joinTenant(
    @Param('tenantId') tenantId: string,
    @LiffUser() lineUserId: string,
    @Body() body: { lineDisplayName?: string; linePictureUrl?: string },
  ) {
    return this.liffService.joinTenant(
      tenantId,
      lineUserId,
      body.lineDisplayName,
      body.linePictureUrl,
    );
  }

  @UseGuards(LiffGuard)
  @Get('profile')
  getProfile(
    @Param('tenantId') tenantId: string,
    @LiffUser() lineUserId: string,
  ) {
    return this.liffService.getProfile(tenantId, lineUserId);
  }

  @UseGuards(LiffGuard)
  @Patch('profile')
  updateProfile(
    @Param('tenantId') tenantId: string,
    @LiffUser() lineUserId: string,
    @Body()
    body: {
      name?: string;
      grade?: string;
      gender?: string;
      level?: string;
      comment?: string;
      customAnswers?: Record<string, string | string[]>;
    },
  ) {
    return this.liffService.updateProfile(tenantId, lineUserId, body);
  }

  @UseGuards(LiffGuard)
  @Patch('profile/line')
  syncLineProfile(
    @Param('tenantId') tenantId: string,
    @LiffUser() lineUserId: string,
    @Body() body: { lineDisplayName?: string; linePictureUrl?: string },
  ) {
    return this.liffService.syncLineProfile(tenantId, lineUserId, body);
  }

  @UseGuards(LiffGuard)
  @Get('support')
  getSupportMessages(
    @Param('tenantId') tenantId: string,
    @LiffUser() lineUserId: string,
  ) {
    return this.liffService.getSupportMessages(lineUserId);
  }

  // ---- シナリオ: チェックボックス複数選択（LIFF） ----

  @UseGuards(LiffGuard)
  @Get('scenario/checkbox')
  getLiffCheckboxInfo(
    @Param('tenantId') tenantId: string,
    @LiffUser() lineUserId: string,
    @Query('nodeId') nodeId: string,
  ) {
    return this.lineScenarioService.getLiffCheckboxInfo(tenantId, lineUserId, nodeId);
  }

  @UseGuards(LiffGuard)
  @Post('scenario/checkbox')
  async submitLiffCheckbox(
    @Param('tenantId') tenantId: string,
    @LiffUser() lineUserId: string,
    @Body() body: { nodeId: string; selected: string[] },
  ) {
    const tenant = await this.liffService.resolveTenantWithToken(tenantId);
    return this.lineScenarioService.submitLiffCheckboxAnswer(
      tenant.id,
      lineUserId,
      body.nodeId,
      body.selected ?? [],
      tenant.lineChannelAccessToken ?? '',
    );
  }

  @UseGuards(LiffGuard)
  @Post('support')
  sendSupportMessage(
    @Param('tenantId') tenantId: string,
    @LiffUser() lineUserId: string,
    @Body() dto: SendMessageDto,
  ) {
    return this.liffService.sendSupportMessage(
      lineUserId,
      tenantId,
      dto.content,
    );
  }
}
