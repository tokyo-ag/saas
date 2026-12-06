import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Query,
  Body,
  UseGuards,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { AdminGuard } from '../auth/admin.guard';
import { MembersService } from './members.service';
import { TenantId } from '../auth/tenant-id.decorator';

@UseGuards(AdminGuard)
@Controller('admin/members')
export class MembersController {
  constructor(private readonly membersService: MembersService) {}

  @Get()
  findAll(
    @TenantId() tenantId: string,
    @Query('name') name?: string,
    @Query('grade') grade?: string,
    @Query('gender') gender?: string,
    @Query('level') level?: string,
  ) {
    return this.membersService.findAll(tenantId, { name, grade, gender, level });
  }

  @Post('sync-line-profiles')
  syncLineProfiles(@TenantId() tenantId: string) {
    return this.membersService.syncLineProfiles(tenantId);
  }

  @Get(':memberId')
  findOne(@TenantId() tenantId: string, @Param('memberId') memberId: string) {
    return this.membersService.findOne(tenantId, memberId);
  }

  @Patch(':memberId/block')
  block(@TenantId() tenantId: string, @Param('memberId') memberId: string) {
    return this.membersService.block(tenantId, memberId);
  }

  @Patch(':memberId/unblock')
  unblock(@TenantId() tenantId: string, @Param('memberId') memberId: string) {
    return this.membersService.unblock(tenantId, memberId);
  }

  @Patch(':memberId/gender')
  updateGender(
    @TenantId() tenantId: string,
    @Param('memberId') memberId: string,
    @Body() body: { gender: string },
    @Req() req: Request & { user?: { accountId?: string } },
  ) {
    return this.membersService.updateGender(tenantId, memberId, body.gender, req.user?.accountId);
  }

  @Delete(':memberId')
  remove(@TenantId() tenantId: string, @Param('memberId') memberId: string) {
    return this.membersService.remove(tenantId, memberId);
  }
}
