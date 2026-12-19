import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Patch,
  Body,
  Param,
  Query,
  UseGuards,
  BadRequestException,
  Req,
  createParamDecorator,
  ExecutionContext,
} from '@nestjs/common';
import { IsString, IsNotEmpty, IsEnum, IsNumber, Min, Max, IsBoolean } from 'class-validator';
import { Request } from 'express';
import { SuperadminGuard } from '../auth/superadmin.guard';
import {
  SuperadminService,
  CreateTenantDto,
  UpdateTenantDto,
  BanUserDto,
  UpdateOfficialSiteDto,
  UpsertOfficialArticleDto,
  UpsertAreaHubSettingDto,
} from './superadmin.service';
import { AppFeeService, PaymentType } from '../app-fee/app-fee.service';
import { PayTosService, CreateTosVersionDto, UpdateTosVersionDto } from '../pay-tos/pay-tos.service';

const SuperadminId = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string => {
    const req = ctx.switchToHttp().getRequest<{ user?: { sub: string } }>();
    return req.user?.sub ?? 'superadmin';
  },
);

class UpsertFeeConfigDto {
  @IsString()
  @IsNotEmpty({ message: 'tenantId は必須です' })
  tenantId!: string;

  @IsEnum(['event_advance', 'payment_link', 'subscription'], {
    message: 'paymentType は event_advance / payment_link / subscription のいずれかです',
  })
  paymentType!: string;

  @IsNumber({}, { message: 'feeRate は数値で指定してください' })
  @Min(0, { message: 'feeRate は0以上です' })
  @Max(1, { message: 'feeRate は1以下です' })
  feeRate!: number;

  @IsBoolean({ message: 'enabled は boolean です' })
  enabled!: boolean;
}

@UseGuards(SuperadminGuard)
@Controller('superadmin')
export class SuperadminController {
  constructor(
    private readonly service: SuperadminService,
    private readonly appFee: AppFeeService,
    private readonly payTos: PayTosService,
  ) {}

  @Get('tenants')
  list() {
    return this.service.listTenants();
  }

  @Post('tenants')
  create(@Body() dto: CreateTenantDto) {
    return this.service.createTenant(dto);
  }

  @Put('tenants/:id')
  update(@Param('id') id: string, @Body() dto: UpdateTenantDto) {
    return this.service.updateTenant(id, dto);
  }

  @Patch('tenants/:id/deactivate')
  deactivate(@Param('id') id: string) {
    return this.service.deactivateTenant(id);
  }

  @Patch('tenants/:id/restore')
  restore(@Param('id') id: string) {
    return this.service.restoreTenant(id);
  }

  @Patch('tenants/:id/ban')
  ban(@Param('id') id: string) {
    return this.service.banTenant(id);
  }

  @Delete('tenants/:id')
  purge(@Param('id') id: string) {
    return this.service.deleteTenant(id);
  }

  @Patch('tenants/:id/paypay')
  togglePaypay(
    @Param('id') id: string,
    @Body('enabled') enabled: boolean,
  ) {
    return this.service.togglePaypay(id, Boolean(enabled));
  }

  @Get('tenants/:id/impersonate')
  impersonate(@Param('id') id: string) {
    return this.service.impersonate(id);
  }

  @Post('tenants/:id/billing-checkout')
  billingCheckout(@Param('id') id: string, @Body('plan') plan: string) {
    if (plan !== 'standard' && plan !== 'pro') {
      throw new BadRequestException('plan must be standard or pro');
    }
    return this.service.createBillingCheckoutForTenant(id, plan as 'standard' | 'pro');
  }

  @Get('banned-users')
  listBanned() {
    return this.service.listBannedUsers();
  }

  @Post('banned-users')
  banUser(@Body() dto: BanUserDto) {
    return this.service.banUser(dto);
  }

  @Delete('banned-users/:lineUserId')
  unbanUser(@Param('lineUserId') lineUserId: string) {
    return this.service.unbanUser(lineUserId);
  }

  @Get('errors')
  getErrorLogs() {
    return this.service.getErrorLogs();
  }

  @Delete('errors')
  clearErrorLogs() {
    return this.service.clearErrorLogs();
  }

  @Get('support')
  getSupportThreads() {
    return this.service.getSupportThreads();
  }

  @Get('support/:lineUserId')
  getSupportMessages(@Param('lineUserId') lineUserId: string) {
    return this.service.getSupportMessages(lineUserId);
  }

  @Post('support/:lineUserId/reply')
  replySupportMessage(
    @Param('lineUserId') lineUserId: string,
    @Body('content') content: string,
  ) {
    return this.service.replySupportMessage(lineUserId, content);
  }

  @Get('tenants/:tenantId/events')
  listTenantEventsForCollab(@Param('tenantId') tenantId: string) {
    return this.service.listTenantEventsForCollab(tenantId);
  }

  @Get('collab-groups')
  listCollabGroups() {
    return this.service.listCollabGroups();
  }

  @Post('collab-groups')
  createCollabGroup(@Body() body: { eventIds: string[]; label?: string }) {
    return this.service.createCollabGroup(body.eventIds, body.label);
  }

  @Patch('collab-groups/:id')
  updateCollabGroup(
    @Param('id') id: string,
    @Body() body: { label?: string; active?: boolean },
  ) {
    return this.service.updateCollabGroup(id, body);
  }

  @Post('collab-groups/:id/events')
  addCollabGroupEvent(
    @Param('id') id: string,
    @Body('eventId') eventId: string,
  ) {
    return this.service.addCollabEventLink(id, eventId);
  }

  @Delete('collab-groups/:id/events/:eventId')
  removeCollabGroupEvent(
    @Param('id') id: string,
    @Param('eventId') eventId: string,
  ) {
    return this.service.removeCollabEventLink(id, eventId);
  }

  @Delete('collab-groups/:id')
  deleteCollabGroup(@Param('id') id: string) {
    return this.service.deleteCollabGroup(id);
  }

  @Get('official-site')
  getOfficialSite() {
    return this.service.getOfficialSite();
  }

  @Put('official-site')
  updateOfficialSite(@Body() dto: UpdateOfficialSiteDto) {
    return this.service.updateOfficialSite(dto);
  }

  @Get('official-articles')
  listOfficialArticles() {
    return this.service.listOfficialArticles();
  }

  @Get('area-hub-summary')
  getAreaHubSummary() {
    return this.service.getAreaHubSummary();
  }

  @Get('area-hub-settings')
  getAreaHubSetting(
    @Query('category') category: string,
    @Query('area') area?: string,
  ) {
    return this.service.getAreaHubSetting(category, area ?? '');
  }

  @Put('area-hub-settings')
  upsertAreaHubSetting(
    @Query('category') category: string,
    @Query('area') area: string | undefined,
    @Body() dto: UpsertAreaHubSettingDto,
  ) {
    return this.service.upsertAreaHubSetting(category, area ?? '', dto);
  }

  @Post('official-articles')
  createOfficialArticle(@Body() dto: UpsertOfficialArticleDto) {
    return this.service.createOfficialArticle(dto);
  }

  @Put('official-articles/:id')
  updateOfficialArticle(
    @Param('id') id: string,
    @Body() dto: UpsertOfficialArticleDto,
  ) {
    return this.service.updateOfficialArticle(id, dto);
  }

  @Delete('official-articles/:id')
  deleteOfficialArticle(@Param('id') id: string) {
    return this.service.deleteOfficialArticle(id);
  }

  @Put('public-pages/backfill-card-colors')
  backfillPublicPageCardColors() {
    return this.service.backfillPublicPageCardColors();
  }

  // ─── Application Fee管理 ─────────────────────────────────────────────────

  @Get('fee-configs')
  listFeeConfigs() {
    return this.appFee.listAllConfigs();
  }

  @Get('fee-configs/:tenantId')
  listTenantFeeConfigs(@Param('tenantId') tenantId: string) {
    return this.appFee.listTenantConfigs(tenantId);
  }

  @Put('fee-configs')
  upsertFeeConfig(
    @Body() dto: UpsertFeeConfigDto,
    @SuperadminId() changedBy: string,
  ) {
    if (!dto.tenantId || !dto.paymentType) {
      throw new BadRequestException('tenantId と paymentType は必須です');
    }
    return this.appFee.upsertTenantConfig(
      dto.tenantId,
      dto.paymentType as PaymentType,
      dto.feeRate,
      dto.enabled,
      changedBy,
    );
  }

  @Get('fee-history')
  getFeeHistory(@Query('tenantId') tenantId?: string) {
    return this.appFee.getConfigHistory(tenantId ?? undefined);
  }

  @Get('revenue-report')
  getRevenueReport(@Query('from') from: string, @Query('to') to: string) {
    if (!from || !to) {
      throw new BadRequestException('from と to クエリパラメータは必須です（ISO8601形式）');
    }
    const fromDate = new Date(from);
    const toDate = new Date(to);
    if (isNaN(fromDate.getTime()) || isNaN(toDate.getTime())) {
      throw new BadRequestException('日付形式が不正です（ISO8601形式で指定してください）');
    }
    return this.appFee.getRevenueReport(fromDate, toDate);
  }

  // ─── COMIU PAY 利用規約管理 ──────────────────────────────────────────────

  @Get('tos-versions')
  listTosVersions() {
    return this.payTos.listAllVersions();
  }

  @Get('tos-versions/:id')
  getTosVersionDetail(@Param('id') id: string) {
    return this.payTos.getVersionDetail(id);
  }

  @Post('tos-versions')
  createTosVersion(@Body() dto: CreateTosVersionDto) {
    return this.payTos.createVersion(dto);
  }

  @Patch('tos-versions/:id')
  updateTosVersion(@Param('id') id: string, @Body() dto: UpdateTosVersionDto) {
    return this.payTos.updateDraftVersion(id, dto);
  }

  @Post('tos-versions/:id/publish')
  publishTosVersion(@Param('id') id: string) {
    return this.payTos.publishVersion(id);
  }

  @Post('tos-versions/:id/set-current')
  setCurrentTosVersion(@Param('id') id: string) {
    return this.payTos.setCurrentVersion(id);
  }

  @Patch('tos-versions/:id/requires-re')
  setTosRequiresRe(@Param('id') id: string, @Body() body: { requiresRe: boolean }) {
    return this.payTos.setRequiresRe(id, body.requiresRe);
  }

  @Get('tos-consent-overview')
  getTosConsentOverview() {
    return this.payTos.getConsentOverview();
  }

  @Get('tos-consents')
  listAllTosConsents(@Query('limit') limit?: string) {
    return this.payTos.listAllConsents(limit ? parseInt(limit, 10) : 100);
  }

  @Get('tenants/:tenantId/tos-consents')
  listTenantTosConsents(@Param('tenantId') tenantId: string) {
    return this.payTos.listTenantConsents(tenantId);
  }

  // ── COMIU運営元事業者情報 ──────────────────────────────────────────────────

  @Get('operator-info')
  getOperatorInfo() {
    return this.service.getOperatorInfo();
  }

  @Put('operator-info')
  updateOperatorInfo(@Body() body: {
    operatorName?: string;
    operatorPhone?: string;
    inquiryEmail?: string;
    operatorNamePublic?: boolean;
    addressPublic?: boolean;
    phonePublic?: boolean;
  }) {
    return this.service.updateOperatorInfo(body);
  }

  // ─── Pickup Items (Phase 9) ─────────────────────────────────────────────────

  @Get('pickup-items')
  listPickupItems() {
    return this.service.listPickupItems();
  }

  @Post('pickup-items')
  createPickupItem(@Body() body: { itemType: string; itemId?: string; sortOrder?: number }) {
    return this.service.createPickupItem(body);
  }

  @Patch('pickup-items/:id')
  updatePickupItem(
    @Param('id') id: string,
    @Body() body: { active?: boolean; sortOrder?: number; itemId?: string },
  ) {
    return this.service.updatePickupItem(id, body);
  }

  @Delete('pickup-items/:id')
  deletePickupItem(@Param('id') id: string) {
    return this.service.deletePickupItem(id);
  }
}
