import {
  Controller,
  Get,
  Put,
  Post,
  Patch,
  Delete,
  Param,
  Body,
  BadRequestException,
  UseGuards,
  Headers,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { AdminGuard } from '../auth/admin.guard';
import { TenantService, UpdateTenantDto } from './tenant.service';
import { TenantId } from '../auth/tenant-id.decorator';
import { AppFeeService } from '../app-fee/app-fee.service';
import { StripeService } from '../stripe/stripe.service';

@UseGuards(AdminGuard)
@Controller('admin/tenant')
export class TenantController {
  constructor(
    private readonly tenantService: TenantService,
    private readonly appFee: AppFeeService,
    private readonly stripeService: StripeService,
  ) {}

  @Get('fee-configs')
  async getFeeConfigs(@TenantId() tenantId: string) {
    const info = await this.appFee.getAdminFeeDisplayInfo(tenantId);

    // disabled=スーパー管理者無効 | not_connected=Connect未連携 | not_requested=未申請
    // pending=審査中 | available=利用可能
    let paypayStatus: 'disabled' | 'not_connected' | 'not_requested' | 'pending' | 'available';
    if (!info.paypayEnabled) {
      paypayStatus = 'disabled';
    } else if (!info.stripeAccountId) {
      paypayStatus = 'not_connected';
    } else {
      try {
        const caps = await this.stripeService.getConnectAccountCapabilities(info.stripeAccountId);
        const capStatus = (caps as Record<string, string>)['paypay_payments'];
        if (capStatus === 'active') paypayStatus = 'available';
        else if (capStatus === 'inactive' || capStatus === 'pending') paypayStatus = 'pending';
        else paypayStatus = 'not_requested';
      } catch {
        paypayStatus = 'not_requested';
      }
    }

    return {
      paypayStatus,
      paypayWanted: info.paypayWanted,
      configs: info.configs,
    };
  }

  @Patch('paypay')
  async updatePaypay(
    @TenantId() tenantId: string,
    @Body('wanted') wanted: boolean,
  ) {
    if (typeof wanted !== 'boolean') {
      throw new BadRequestException('wanted は boolean で指定してください');
    }
    return this.tenantService.updatePaypayWanted(tenantId, wanted);
  }

  @Get()
  findOne(@TenantId() tenantId: string) {
    return this.tenantService.findOne(tenantId);
  }

  @Put()
  update(
    @TenantId() tenantId: string,
    @Body() dto: UpdateTenantDto,
    @Headers('x-reauth-token') reauthToken: string | undefined,
    @Req() req: Request & { user: { accountId: string } },
  ) {
    return this.tenantService.update(
      tenantId,
      dto,
      req.user.accountId,
      reauthToken,
    );
  }

  @Patch('staff-view')
  toggleStaffView(
    @TenantId() tenantId: string,
    @Body() body: { enabled: boolean },
  ) {
    return this.tenantService.toggleStaffView(tenantId, body.enabled);
  }

  @Post('staff-view/regenerate')
  regenerateStaffView(@TenantId() tenantId: string) {
    return this.tenantService.regenerateStaffViewToken(tenantId);
  }

  @Get('stats')
  getStats(@TenantId() tenantId: string) {
    return this.tenantService.getDashboardStats(tenantId);
  }

  @Get('growth')
  getGrowth(@TenantId() tenantId: string) {
    return this.tenantService.getGrowthData(tenantId);
  }

  @Get('activity')
  getActivity(@TenantId() tenantId: string) {
    return this.tenantService.getActivityFeed(tenantId);
  }

  @Post('sync-line-profile')
  syncLineProfile(@TenantId() tenantId: string) {
    return this.tenantService.syncLineProfile(tenantId);
  }

  @Get('support')
  getSupportMessages(@TenantId() tenantId: string) {
    return this.tenantService.getSupportMessages(tenantId);
  }

  @Post('support')
  sendSupportMessage(
    @TenantId() tenantId: string,
    @Body('content') content: string,
  ) {
    return this.tenantService.sendSupportMessage(tenantId, content);
  }

  // コラボイベント申請のプルダウンで相手団体を選ぶための一覧。
  // 選択に必要な団体IDと団体名だけを返し、予約データ等は一切含めない。
  @Get('collab-tenants')
  listTenantsForCollab(@TenantId() tenantId: string) {
    return this.tenantService.listTenantsForCollab(tenantId);
  }

  @Patch('collab-requests/:messageId')
  respondToCollabRequest(
    @TenantId() tenantId: string,
    @Param('messageId') messageId: string,
    @Body('status') status: 'approved' | 'rejected',
  ) {
    if (status !== 'approved' && status !== 'rejected') {
      throw new BadRequestException('status must be approved or rejected');
    }
    return this.tenantService.respondToCollabRequest(
      tenantId,
      messageId,
      status,
    );
  }

  @Post('collab-requests/sync')
  syncApprovedCollabRequests(@TenantId() tenantId: string) {
    return this.tenantService.syncApprovedCollabRequests(tenantId);
  }

  @Post('billing/checkout')
  billingCheckout(@TenantId() tenantId: string, @Body('plan') plan: string) {
    if (plan !== 'standard' && plan !== 'pro') {
      throw new BadRequestException('plan must be standard or pro');
    }
    return this.tenantService.createBillingCheckout(tenantId, plan);
  }

  @Post('billing/portal')
  billingPortal(@TenantId() tenantId: string) {
    return this.tenantService.createBillingPortalSession(tenantId);
  }

  @Get('reviews')
  listTenantReviews(@TenantId() tenantId: string) {
    return this.tenantService.listTenantReviews(tenantId);
  }

  @Patch('reviews/:reviewId')
  updateTenantReview(
    @TenantId() tenantId: string,
    @Param('reviewId') reviewId: string,
    @Body() body: { isPublished?: boolean; content?: string },
  ) {
    return this.tenantService.updateTenantReview(tenantId, reviewId, body);
  }

  @Delete('reviews/:reviewId')
  deleteTenantReview(
    @TenantId() tenantId: string,
    @Param('reviewId') reviewId: string,
  ) {
    return this.tenantService.deleteTenantReview(tenantId, reviewId);
  }

  @Get('review-collect-stats')
  getReviewCollectStats(@TenantId() tenantId: string) {
    return this.tenantService.getReviewCollectStats(tenantId);
  }
}
