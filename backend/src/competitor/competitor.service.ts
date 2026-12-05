import {
  Injectable,
  NotFoundException,
  ConflictException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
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

const COMPETITOR_INCLUDE = {
  plans: {
    orderBy: { sortOrder: 'asc' as const },
    include: {
      paymentFees: { orderBy: { sortOrder: 'asc' as const } },
      features: true,
    },
  },
  features: {
    where: { planId: null },
  },
} satisfies Prisma.CompetitorInclude;

@Injectable()
export class CompetitorService {
  constructor(private readonly prisma: PrismaService) {}

  // ─── Competitor CRUD ───────────────────────────────────────────────

  async listCompetitors(opts: { status?: string } = {}) {
    return this.prisma.competitor.findMany({
      where: opts.status ? { status: opts.status } : undefined,
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
      include: {
        plans: { orderBy: { sortOrder: 'asc' }, select: { id: true, planName: true, planType: true } },
        _count: { select: { features: true } },
      },
    });
  }

  async getCompetitor(id: string) {
    const c = await this.prisma.competitor.findUnique({
      where: { id },
      include: COMPETITOR_INCLUDE,
    });
    if (!c) throw new NotFoundException('競合サービスが見つかりません');
    return c;
  }

  async getCompetitorBySlug(slug: string) {
    const c = await this.prisma.competitor.findUnique({
      where: { slug },
      include: COMPETITOR_INCLUDE,
    });
    if (!c) throw new NotFoundException('競合サービスが見つかりません');
    return c;
  }

  async createCompetitor(dto: CreateCompetitorDto) {
    const existing = await this.prisma.competitor.findUnique({ where: { slug: dto.slug } });
    if (existing) throw new ConflictException(`slug "${dto.slug}" は既に使用されています`);
    return this.prisma.competitor.create({
      data: {
        slug: dto.slug,
        name: dto.name,
        officialUrl: dto.officialUrl,
        logoUrl: dto.logoUrl,
        tagline: dto.tagline,
        summary: dto.summary,
        targetAudience: dto.targetAudience,
        sortOrder: dto.sortOrder ?? 0,
        status: dto.status ?? 'draft',
        surveyedAt: dto.surveyedAt ? new Date(dto.surveyedAt) : undefined,
      },
    });
  }

  async updateCompetitor(id: string, dto: UpdateCompetitorDto) {
    await this.getCompetitor(id);
    if (dto.slug) {
      const existing = await this.prisma.competitor.findFirst({
        where: { slug: dto.slug, id: { not: id } },
      });
      if (existing) throw new ConflictException(`slug "${dto.slug}" は既に使用されています`);
    }
    return this.prisma.competitor.update({
      where: { id },
      data: {
        ...(dto.slug !== undefined && { slug: dto.slug }),
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.officialUrl !== undefined && { officialUrl: dto.officialUrl }),
        ...(dto.logoUrl !== undefined && { logoUrl: dto.logoUrl }),
        ...(dto.tagline !== undefined && { tagline: dto.tagline }),
        ...(dto.summary !== undefined && { summary: dto.summary }),
        ...(dto.targetAudience !== undefined && { targetAudience: dto.targetAudience }),
        ...(dto.sortOrder !== undefined && { sortOrder: dto.sortOrder }),
        ...(dto.status !== undefined && { status: dto.status }),
        ...(dto.surveyedAt !== undefined && { surveyedAt: new Date(dto.surveyedAt) }),
      },
      include: COMPETITOR_INCLUDE,
    });
  }

  async deleteCompetitor(id: string) {
    await this.getCompetitor(id);
    await this.prisma.competitor.delete({ where: { id } });
    return { deleted: true };
  }

  // ─── CompetitorPlan CRUD ───────────────────────────────────────────

  async createPlan(competitorId: string, dto: CreatePlanDto) {
    await this.getCompetitor(competitorId);
    return this.prisma.competitorPlan.create({
      data: {
        competitorId,
        planName: dto.planName,
        planType: dto.planType,
        initialFeeJpy: dto.initialFeeJpy,
        monthlyFeeJpy: dto.monthlyFeeJpy,
        contractPeriod: dto.contractPeriod,
        taxIncluded: dto.taxIncluded ?? true,
        notes: dto.notes,
        sourceUrl: dto.sourceUrl,
        confirmedAt: dto.confirmedAt ? new Date(dto.confirmedAt) : undefined,
        sortOrder: dto.sortOrder ?? 0,
      },
      include: { paymentFees: true },
    });
  }

  async updatePlan(planId: string, dto: UpdatePlanDto) {
    const plan = await this.prisma.competitorPlan.findUnique({ where: { id: planId } });
    if (!plan) throw new NotFoundException('プランが見つかりません');
    return this.prisma.competitorPlan.update({
      where: { id: planId },
      data: {
        ...(dto.planName !== undefined && { planName: dto.planName }),
        ...(dto.planType !== undefined && { planType: dto.planType }),
        ...(dto.initialFeeJpy !== undefined && { initialFeeJpy: dto.initialFeeJpy }),
        ...(dto.monthlyFeeJpy !== undefined && { monthlyFeeJpy: dto.monthlyFeeJpy }),
        ...(dto.contractPeriod !== undefined && { contractPeriod: dto.contractPeriod }),
        ...(dto.taxIncluded !== undefined && { taxIncluded: dto.taxIncluded }),
        ...(dto.notes !== undefined && { notes: dto.notes }),
        ...(dto.sourceUrl !== undefined && { sourceUrl: dto.sourceUrl }),
        ...(dto.confirmedAt !== undefined && { confirmedAt: new Date(dto.confirmedAt) }),
        ...(dto.sortOrder !== undefined && { sortOrder: dto.sortOrder }),
      },
      include: { paymentFees: true },
    });
  }

  async deletePlan(planId: string) {
    const plan = await this.prisma.competitorPlan.findUnique({ where: { id: planId } });
    if (!plan) throw new NotFoundException('プランが見つかりません');
    await this.prisma.competitorPlan.delete({ where: { id: planId } });
    return { deleted: true };
  }

  // ─── CompetitorPaymentFee CRUD ─────────────────────────────────────

  async createPaymentFee(planId: string, dto: CreatePaymentFeeDto) {
    const plan = await this.prisma.competitorPlan.findUnique({ where: { id: planId } });
    if (!plan) throw new NotFoundException('プランが見つかりません');
    return this.prisma.competitorPaymentFee.create({
      data: {
        planId,
        paymentType: dto.paymentType,
        paymentMethod: dto.paymentMethod,
        feeRate: dto.feeRate !== undefined ? new Prisma.Decimal(dto.feeRate) : undefined,
        fixedFeeJpy: dto.fixedFeeJpy,
        withdrawalFeeJpy: dto.withdrawalFeeJpy,
        minFeeJpy: dto.minFeeJpy,
        feePaidBy: dto.feePaidBy,
        applicableCondition: dto.applicableCondition,
        taxIncluded: dto.taxIncluded ?? true,
        sourceUrl: dto.sourceUrl,
        confirmedAt: dto.confirmedAt ? new Date(dto.confirmedAt) : undefined,
        notes: dto.notes,
        sortOrder: dto.sortOrder ?? 0,
      },
    });
  }

  async updatePaymentFee(feeId: string, dto: UpdatePaymentFeeDto) {
    const fee = await this.prisma.competitorPaymentFee.findUnique({ where: { id: feeId } });
    if (!fee) throw new NotFoundException('手数料情報が見つかりません');
    return this.prisma.competitorPaymentFee.update({
      where: { id: feeId },
      data: {
        ...(dto.paymentType !== undefined && { paymentType: dto.paymentType }),
        ...(dto.paymentMethod !== undefined && { paymentMethod: dto.paymentMethod }),
        ...(dto.feeRate !== undefined && { feeRate: new Prisma.Decimal(dto.feeRate) }),
        ...(dto.fixedFeeJpy !== undefined && { fixedFeeJpy: dto.fixedFeeJpy }),
        ...(dto.withdrawalFeeJpy !== undefined && { withdrawalFeeJpy: dto.withdrawalFeeJpy }),
        ...(dto.minFeeJpy !== undefined && { minFeeJpy: dto.minFeeJpy }),
        ...(dto.feePaidBy !== undefined && { feePaidBy: dto.feePaidBy }),
        ...(dto.applicableCondition !== undefined && { applicableCondition: dto.applicableCondition }),
        ...(dto.taxIncluded !== undefined && { taxIncluded: dto.taxIncluded }),
        ...(dto.sourceUrl !== undefined && { sourceUrl: dto.sourceUrl }),
        ...(dto.confirmedAt !== undefined && { confirmedAt: new Date(dto.confirmedAt) }),
        ...(dto.notes !== undefined && { notes: dto.notes }),
        ...(dto.sortOrder !== undefined && { sortOrder: dto.sortOrder }),
      },
    });
  }

  async deletePaymentFee(feeId: string) {
    const fee = await this.prisma.competitorPaymentFee.findUnique({ where: { id: feeId } });
    if (!fee) throw new NotFoundException('手数料情報が見つかりません');
    await this.prisma.competitorPaymentFee.delete({ where: { id: feeId } });
    return { deleted: true };
  }

  // ─── Feature definitions ───────────────────────────────────────────

  async listFeatureCategories() {
    return this.prisma.competitorFeatureCategory.findMany({
      orderBy: { sortOrder: 'asc' },
      include: {
        definitions: { orderBy: { sortOrder: 'asc' } },
      },
    });
  }

  async createFeatureCategory(dto: CreateFeatureCategoryDto) {
    const existing = await this.prisma.competitorFeatureCategory.findUnique({
      where: { slug: dto.slug },
    });
    if (existing) throw new ConflictException(`slug "${dto.slug}" は既に使用されています`);
    return this.prisma.competitorFeatureCategory.create({
      data: { slug: dto.slug, label: dto.label, sortOrder: dto.sortOrder ?? 0 },
    });
  }

  async updateFeatureCategory(id: string, dto: UpdateFeatureCategoryDto) {
    const cat = await this.prisma.competitorFeatureCategory.findUnique({ where: { id } });
    if (!cat) throw new NotFoundException('カテゴリが見つかりません');
    return this.prisma.competitorFeatureCategory.update({
      where: { id },
      data: {
        ...(dto.slug !== undefined && { slug: dto.slug }),
        ...(dto.label !== undefined && { label: dto.label }),
        ...(dto.sortOrder !== undefined && { sortOrder: dto.sortOrder }),
      },
    });
  }

  async deleteFeatureCategory(id: string) {
    const cat = await this.prisma.competitorFeatureCategory.findUnique({ where: { id } });
    if (!cat) throw new NotFoundException('カテゴリが見つかりません');
    await this.prisma.competitorFeatureCategory.delete({ where: { id } });
    return { deleted: true };
  }

  async createFeatureDefinition(categoryId: string, dto: CreateFeatureDefinitionDto) {
    const cat = await this.prisma.competitorFeatureCategory.findUnique({ where: { id: categoryId } });
    if (!cat) throw new NotFoundException('カテゴリが見つかりません');
    const existing = await this.prisma.competitorFeatureDefinition.findUnique({
      where: { key: dto.key },
    });
    if (existing) throw new ConflictException(`key "${dto.key}" は既に使用されています`);
    return this.prisma.competitorFeatureDefinition.create({
      data: {
        categoryId,
        key: dto.key,
        label: dto.label,
        description: dto.description,
        sortOrder: dto.sortOrder ?? 0,
      },
    });
  }

  async updateFeatureDefinition(id: string, dto: UpdateFeatureDefinitionDto) {
    const def = await this.prisma.competitorFeatureDefinition.findUnique({ where: { id } });
    if (!def) throw new NotFoundException('機能定義が見つかりません');
    return this.prisma.competitorFeatureDefinition.update({
      where: { id },
      data: {
        ...(dto.key !== undefined && { key: dto.key }),
        ...(dto.label !== undefined && { label: dto.label }),
        ...(dto.description !== undefined && { description: dto.description }),
        ...(dto.sortOrder !== undefined && { sortOrder: dto.sortOrder }),
      },
    });
  }

  async deleteFeatureDefinition(id: string) {
    const def = await this.prisma.competitorFeatureDefinition.findUnique({ where: { id } });
    if (!def) throw new NotFoundException('機能定義が見つかりません');
    await this.prisma.competitorFeatureDefinition.delete({ where: { id } });
    return { deleted: true };
  }

  // ─── CompetitorFeature upsert ──────────────────────────────────────

  async upsertFeatures(competitorId: string, features: UpsertFeatureDto[]) {
    await this.getCompetitor(competitorId);
    const nullPlanFeatures = features.filter((f) => !f.planId);
    const withPlanFeatures = features.filter((f) => !!f.planId);

    const ops: ReturnType<typeof this.prisma.$executeRaw>[] = [];

    for (const f of nullPlanFeatures) {
      ops.push(
        this.prisma.$executeRaw`
          INSERT INTO competitor_features
            (id, competitor_id, plan_id, feature_key, status, note, source_url, confirmed_at)
          VALUES (
            gen_random_uuid(),
            ${competitorId}::uuid,
            NULL,
            ${f.featureKey},
            ${f.status},
            ${f.note ?? null},
            ${f.sourceUrl ?? null},
            ${f.confirmedAt ? new Date(f.confirmedAt) : null}
          )
          ON CONFLICT (competitor_id, feature_key) WHERE plan_id IS NULL
            DO UPDATE SET
              status = EXCLUDED.status,
              note = EXCLUDED.note,
              source_url = EXCLUDED.source_url,
              confirmed_at = EXCLUDED.confirmed_at
        `,
      );
    }

    for (const f of withPlanFeatures) {
      const planUuid = f.planId as string;
      ops.push(
        this.prisma.$executeRaw`
          INSERT INTO competitor_features
            (id, competitor_id, plan_id, feature_key, status, note, source_url, confirmed_at)
          VALUES (
            gen_random_uuid(),
            ${competitorId}::uuid,
            ${planUuid}::uuid,
            ${f.featureKey},
            ${f.status},
            ${f.note ?? null},
            ${f.sourceUrl ?? null},
            ${f.confirmedAt ? new Date(f.confirmedAt) : null}
          )
          ON CONFLICT (competitor_id, plan_id, feature_key) WHERE plan_id IS NOT NULL
            DO UPDATE SET
              status = EXCLUDED.status,
              note = EXCLUDED.note,
              source_url = EXCLUDED.source_url,
              confirmed_at = EXCLUDED.confirmed_at
        `,
      );
    }

    await this.prisma.$transaction(ops);
    return { upserted: features.length };
  }

  // ─── Public (published only) ───────────────────────────────────────

  async listPublishedCompetitors() {
    return this.prisma.competitor.findMany({
      where: { status: 'published' },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
      include: COMPETITOR_INCLUDE,
    });
  }

  async getPublishedCompetitorBySlug(slug: string) {
    const c = await this.prisma.competitor.findFirst({
      where: { slug, status: 'published' },
      include: COMPETITOR_INCLUDE,
    });
    if (!c) throw new NotFoundException('競合サービスが見つかりません');
    return c;
  }
}
