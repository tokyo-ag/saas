import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  UseGuards,
  Request,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { LineBlastService, CreateBlastDto, UpdateBlastDto, BlastFilter } from './line-blast.service';
import { AdminGuard } from '../auth/admin.guard';

@Controller('admin/line-blast')
@UseGuards(AdminGuard)
export class LineBlastController {
  constructor(private readonly service: LineBlastService) {}

  private getTenantId(req: any): string {
    return req.user.tenantId;
  }

  @Get()
  findAll(@Request() req: any) {
    return this.service.findAll(this.getTenantId(req));
  }

  @Get(':id')
  findOne(@Param('id') id: string, @Request() req: any) {
    return this.service.findOne(this.getTenantId(req), id);
  }

  @Post()
  create(@Body() dto: CreateBlastDto, @Request() req: any) {
    return this.service.create(this.getTenantId(req), dto);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() dto: UpdateBlastDto, @Request() req: any) {
    return this.service.update(this.getTenantId(req), id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id') id: string, @Request() req: any) {
    await this.service.remove(this.getTenantId(req), id);
  }

  // 配信対象者プレビュー
  @Post('preview')
  preview(@Body() body: { filter: BlastFilter }, @Request() req: any) {
    return this.service.previewTargets(this.getTenantId(req), body.filter ?? {});
  }

  // 配信実行（本番DBでは事前承認必須）
  @Post(':id/execute')
  execute(@Param('id') id: string, @Request() req: any) {
    return this.service.execute(this.getTenantId(req), id);
  }
}
