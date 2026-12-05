import {
  Controller,
  Get,
  Post,
  Patch,
  Put,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { SuperadminGuard } from '../auth/superadmin.guard';
import { CompetitorService } from './competitor.service';
import { CreateCompetitorDto } from './dto/create-competitor.dto';
import { UpdateCompetitorDto } from './dto/update-competitor.dto';
import { CreatePlanDto } from './dto/create-plan.dto';
import { UpdatePlanDto } from './dto/update-plan.dto';
import { CreatePaymentFeeDto } from './dto/create-payment-fee.dto';
import { UpdatePaymentFeeDto } from './dto/update-payment-fee.dto';
import {
  CreateFeatureCategoryDto,
  UpdateFeatureCategoryDto,
} from './dto/create-feature-category.dto';
import {
  CreateFeatureDefinitionDto,
  UpdateFeatureDefinitionDto,
} from './dto/create-feature-definition.dto';
import { UpsertFeatureDto } from './dto/upsert-feature.dto';
import { IsArray, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

class UpsertFeaturesBody {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => UpsertFeatureDto)
  features: UpsertFeatureDto[];
}

@UseGuards(SuperadminGuard)
@Controller('superadmin')
export class CompetitorController {
  constructor(private readonly competitorService: CompetitorService) {}

  // ─── Competitor ────────────────────────────────────────────────────

  @Get('competitors')
  listCompetitors(@Query('status') status?: string) {
    return this.competitorService.listCompetitors(status ? { status } : {});
  }

  @Post('competitors')
  createCompetitor(@Body() dto: CreateCompetitorDto) {
    return this.competitorService.createCompetitor(dto);
  }

  @Get('competitors/:id')
  getCompetitor(@Param('id') id: string) {
    return this.competitorService.getCompetitor(id);
  }

  @Patch('competitors/:id')
  updateCompetitor(@Param('id') id: string, @Body() dto: UpdateCompetitorDto) {
    return this.competitorService.updateCompetitor(id, dto);
  }

  @Delete('competitors/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteCompetitor(@Param('id') id: string) {
    await this.competitorService.deleteCompetitor(id);
  }

  // ─── Plans ─────────────────────────────────────────────────────────

  @Post('competitors/:id/plans')
  createPlan(@Param('id') competitorId: string, @Body() dto: CreatePlanDto) {
    return this.competitorService.createPlan(competitorId, dto);
  }

  @Patch('competitors/:id/plans/:planId')
  updatePlan(@Param('planId') planId: string, @Body() dto: UpdatePlanDto) {
    return this.competitorService.updatePlan(planId, dto);
  }

  @Delete('competitors/:id/plans/:planId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deletePlan(@Param('planId') planId: string) {
    await this.competitorService.deletePlan(planId);
  }

  // ─── Payment Fees ──────────────────────────────────────────────────

  @Post('competitors/:id/plans/:planId/payment-fees')
  createPaymentFee(
    @Param('planId') planId: string,
    @Body() dto: CreatePaymentFeeDto,
  ) {
    return this.competitorService.createPaymentFee(planId, dto);
  }

  @Patch('competitors/:id/plans/:planId/payment-fees/:feeId')
  updatePaymentFee(@Param('feeId') feeId: string, @Body() dto: UpdatePaymentFeeDto) {
    return this.competitorService.updatePaymentFee(feeId, dto);
  }

  @Delete('competitors/:id/plans/:planId/payment-fees/:feeId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deletePaymentFee(@Param('feeId') feeId: string) {
    await this.competitorService.deletePaymentFee(feeId);
  }

  // ─── Features (bulk upsert) ────────────────────────────────────────

  @Put('competitors/:id/features')
  upsertFeatures(@Param('id') competitorId: string, @Body() body: UpsertFeaturesBody) {
    return this.competitorService.upsertFeatures(competitorId, body.features);
  }

  // ─── Feature Categories ────────────────────────────────────────────

  @Get('feature-categories')
  listFeatureCategories() {
    return this.competitorService.listFeatureCategories();
  }

  @Post('feature-categories')
  createFeatureCategory(@Body() dto: CreateFeatureCategoryDto) {
    return this.competitorService.createFeatureCategory(dto);
  }

  @Patch('feature-categories/:id')
  updateFeatureCategory(
    @Param('id') id: string,
    @Body() dto: UpdateFeatureCategoryDto,
  ) {
    return this.competitorService.updateFeatureCategory(id, dto);
  }

  @Delete('feature-categories/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteFeatureCategory(@Param('id') id: string) {
    await this.competitorService.deleteFeatureCategory(id);
  }

  // ─── Feature Definitions ───────────────────────────────────────────

  @Post('feature-categories/:catId/definitions')
  createFeatureDefinition(
    @Param('catId') categoryId: string,
    @Body() dto: CreateFeatureDefinitionDto,
  ) {
    return this.competitorService.createFeatureDefinition(categoryId, dto);
  }

  @Patch('feature-definitions/:id')
  updateFeatureDefinition(
    @Param('id') id: string,
    @Body() dto: UpdateFeatureDefinitionDto,
  ) {
    return this.competitorService.updateFeatureDefinition(id, dto);
  }

  @Delete('feature-definitions/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteFeatureDefinition(@Param('id') id: string) {
    await this.competitorService.deleteFeatureDefinition(id);
  }
}
