import { Controller, Get, Post, Param, Body, UseGuards } from '@nestjs/common';
import { SubscriptionCancelJobService } from './subscription-cancel-job.service';
import { SuperAdminGuard } from '../auth/superadmin.guard';

interface AdminRetryBody {
  adminId: string;
  reason: string;
}

@Controller('admin/subscription-cancel-jobs')
@UseGuards(SuperAdminGuard)
export class SubscriptionCancelJobController {
  constructor(private readonly svc: SubscriptionCancelJobService) {}

  /** failed_permanent / skipped ジョブの一覧取得 (SUB-CANCEL-16) */
  @Get()
  async list() {
    return this.svc.listFailedPermanentJobs();
  }

  /** 管理者による手動再処理 (SUB-CANCEL-16/21) */
  @Post(':id/retry')
  async retry(@Param('id') id: string, @Body() body: AdminRetryBody) {
    return this.svc.adminRetryJob(id, body.adminId ?? 'unknown', body.reason ?? '');
  }
}
