import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  Request,
  ParseIntPipe,
  DefaultValuePipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { LineScenarioService } from './line-scenario.service';
import { CreateLineScenarioDto, UpdateLineScenarioDto } from './line-scenario.dto';
import { AdminGuard } from '../auth/admin.guard';

@Controller('admin/line-marketing')
@UseGuards(AdminGuard)
export class LineScenarioController {
  constructor(private readonly service: LineScenarioService) {}

  private getTenantId(req: any): string {
    return req.user.tenantId;
  }

  // ========== シナリオ ==========

  @Get('scenarios')
  findAllScenarios(@Request() req: any) {
    return this.service.findAll(this.getTenantId(req));
  }

  @Get('scenarios/:id')
  findOneScenario(@Param('id') id: string, @Request() req: any) {
    return this.service.findOne(this.getTenantId(req), id);
  }

  @Post('scenarios')
  createScenario(@Body() dto: CreateLineScenarioDto, @Request() req: any) {
    return this.service.create(this.getTenantId(req), dto);
  }

  @Patch('scenarios/:id')
  updateScenario(@Param('id') id: string, @Body() dto: UpdateLineScenarioDto, @Request() req: any) {
    return this.service.update(this.getTenantId(req), id, dto);
  }

  @Delete('scenarios/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeScenario(@Param('id') id: string, @Request() req: any) {
    await this.service.remove(this.getTenantId(req), id);
  }

  // ========== 回答統計 ==========

  @Get('stats/:questionId')
  getAnswerStats(@Param('questionId') questionId: string, @Request() req: any) {
    return this.service.getAnswerStats(this.getTenantId(req), questionId);
  }

  // ========== チャットセッション履歴 ==========

  @Get('sessions')
  findSessions(
    @Request() req: any,
    @Query('limit', new DefaultValuePipe(50), ParseIntPipe) limit: number,
  ) {
    return this.service.findSessions(this.getTenantId(req), Math.min(limit, 200));
  }

  // ========== 友だち管理（未予約含む） ==========

  @Get('members')
  findMembers(
    @Request() req: any,
    @Query('consentOnly') consentOnly?: string,
    @Query('limit', new DefaultValuePipe(100), ParseIntPipe) limit?: number,
  ) {
    return this.service.findMembers(this.getTenantId(req), {
      consentOnly: consentOnly === 'true',
      limit: Math.min(limit ?? 100, 500),
    });
  }

  // ========== 配信同意（管理者からの手動更新） ==========

  @Patch('members/:lineUserId/consent')
  updateConsent(
    @Param('lineUserId') lineUserId: string,
    @Body() body: { consent: boolean },
    @Request() req: any,
  ) {
    return this.service.updateMarketingConsent(this.getTenantId(req), lineUserId, body.consent);
  }
}
