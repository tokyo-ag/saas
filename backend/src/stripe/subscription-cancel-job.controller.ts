import { Controller, Get, Post, Param, Body, UseGuards, Req } from '@nestjs/common';
import { Request } from 'express';
import { SubscriptionCancelJobService } from './subscription-cancel-job.service';
import { SuperadminGuard } from '../auth/superadmin.guard';

interface AdminRetryBody {
  reason: string;
}

interface JwtUser {
  accountId?: string;
  tenantId?: string;
  isSuperadmin?: boolean;
}

@Controller('admin/subscription-cancel-jobs')
@UseGuards(SuperadminGuard)
export class SubscriptionCancelJobController {
  constructor(private readonly svc: SubscriptionCancelJobService) {}

  /** failed_permanent / skipped / needs_investigation ジョブの一覧取得 (SUB-CANCEL-16) */
  @Get()
  async list() {
    return this.svc.listFailedPermanentJobs();
  }

  /**
   * 管理者による手動再処理 (SUB-CANCEL-16/21)
   * AUTH-01: adminId はリクエスト本文ではなく JWT ペイロードから取得する
   */
  @Post(':id/retry')
  async retry(
    @Param('id') id: string,
    @Body() body: AdminRetryBody,
    @Req() req: Request & { user: JwtUser },
  ) {
    // 認証済みJWTから操作者IDを取得（AUTH-01: 本文のadminIdを使わない）
    const operatorId = req.user?.accountId ?? req.user?.tenantId ?? 'unknown';
    return this.svc.adminRetryJob(id, operatorId, body.reason ?? '');
  }
}
