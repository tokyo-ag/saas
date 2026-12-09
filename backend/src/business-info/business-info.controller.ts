import {
  Controller,
  Get,
  Put,
  Patch,
  Body,
  Param,
  UseGuards,
  Request,
  Header,
} from '@nestjs/common';
import { BusinessInfoService } from './business-info.service';
import type { UpsertBusinessInfoDto, UpdateVisibilityDto } from './business-info.service';
import { AdminGuard } from '../auth/admin.guard';

@Controller()
export class BusinessInfoController {
  constructor(private readonly service: BusinessInfoService) {}

  @Get('admin/business-info')
  @UseGuards(AdminGuard)
  findMine(@Request() req: any) {
    return this.service.findByTenant(req.user.tenantId);
  }

  @Put('admin/business-info')
  @UseGuards(AdminGuard)
  upsert(@Request() req: any, @Body() dto: UpsertBusinessInfoDto) {
    return this.service.upsert(req.user.tenantId, dto);
  }

  @Get('admin/business-info/visibility')
  @UseGuards(AdminGuard)
  getVisibility(@Request() req: any) {
    return this.service.getVisibility(req.user.tenantId);
  }

  @Patch('admin/business-info/visibility')
  @UseGuards(AdminGuard)
  updateVisibility(@Request() req: any, @Body() dto: UpdateVisibilityDto) {
    return this.service.updateVisibility(req.user.tenantId, dto);
  }

  @Get('public/business-info/:tenantCode')
  @Header('Cache-Control', 'no-store, private')
  findPublic(@Param('tenantCode') tenantCode: string) {
    return this.service.findPublic(tenantCode);
  }

  @Get('public/operator-info')
  @Header('Cache-Control', 'no-store, private')
  getPublicOperatorInfo() {
    return this.service.getPublicOperatorInfo();
  }
}
