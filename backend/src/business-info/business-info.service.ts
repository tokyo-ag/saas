import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export interface UpsertBusinessInfoDto {
  legalType: string;
  companyName?: string;
  representativeName: string;
  postalCode: string;
  prefecture: string;
  address1: string;
  address2?: string;
  phone: string;
  email: string;
  businessCategory: string;
  serviceDescription: string;
  deliveryInfo?: string;
  returnPolicy?: string;
}

@Injectable()
export class BusinessInfoService {
  constructor(private prisma: PrismaService) {}

  private async assertPro(tenantId: string): Promise<void> {
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { plan: true } });
    if (tenant?.plan === 'free' || !tenant?.plan) {
      throw new ForbiddenException('事業者登録はPROプランでご利用いただけます');
    }
  }

  async findByTenant(tenantId: string) {
    await this.assertPro(tenantId);
    return this.prisma.businessInfo.findUnique({ where: { tenantId } });
  }

  async upsert(tenantId: string, dto: UpsertBusinessInfoDto) {
    await this.assertPro(tenantId);
    return this.prisma.businessInfo.upsert({
      where: { tenantId },
      create: { tenantId, ...dto },
      update: { ...dto },
    });
  }

  async findPublic(tenantCode: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { code: tenantCode },
      include: { businessInfo: true },
    });
    if (!tenant || !tenant.businessInfo) {
      throw new NotFoundException('事業者情報が登録されていません');
    }
    const b = tenant.businessInfo;
    // COMIUのcanonical URLを自動生成
    const comiuPublicUrl = `https://comiu.link/clubs/${tenantCode}`;
    const tokushouhouUrl = `https://comiu.link/clubs/${tenantCode}/tokushouhou`;
    return {
      companyName: b.companyName ?? b.representativeName,
      representativeName: b.representativeName,
      legalType: b.legalType,
      postalCode: b.postalCode,
      prefecture: b.prefecture,
      address1: b.address1,
      address2: b.address2,
      phone: b.phone,
      email: b.email,
      businessCategory: b.businessCategory,
      serviceDescription: b.serviceDescription,
      websiteUrl: comiuPublicUrl,
      tokushouhouUrl,
      deliveryInfo: b.deliveryInfo,
      returnPolicy: b.returnPolicy,
    };
  }
}
