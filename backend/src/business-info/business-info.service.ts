import { Injectable, NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

const DISCLOSURE_TEXT = '請求があった場合、遅滞なく開示いたします。';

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
  representativeNamePublic?: boolean;
  addressPublic?: boolean;
  phonePublic?: boolean;
}

export interface UpdateVisibilityDto {
  representativeNamePublic: boolean;
  addressPublic: boolean;
  phonePublic: boolean;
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
    const hasUndisclosed = dto.representativeNamePublic === false
      || dto.addressPublic === false
      || dto.phonePublic === false;
    if (hasUndisclosed && !dto.email?.trim()) {
      throw new BadRequestException(
        '非公開項目がある場合、開示請求の窓口となるメールアドレスを登録してください',
      );
    }
    return this.prisma.businessInfo.upsert({
      where: { tenantId },
      create: { tenantId, ...dto },
      update: { ...dto },
    });
  }

  async updateVisibility(tenantId: string, dto: UpdateVisibilityDto) {
    await this.assertPro(tenantId);
    const existing = await this.prisma.businessInfo.findUnique({ where: { tenantId } });
    if (!existing) {
      throw new BadRequestException(
        '公開設定を保存するには、先に事業者情報を登録してください',
      );
    }
    // 非公開設定時はメールアドレスが登録済みであることを確認（開示請求窓口として）
    const hasUndisclosed = dto.representativeNamePublic === false
      || dto.addressPublic === false
      || dto.phonePublic === false;
    if (hasUndisclosed && !existing.email?.trim()) {
      throw new BadRequestException(
        '非公開項目がある場合、開示請求の窓口となるメールアドレスを登録してください',
      );
    }
    return this.prisma.businessInfo.update({
      where: { tenantId },
      data: {
        representativeNamePublic: dto.representativeNamePublic,
        addressPublic: dto.addressPublic,
        phonePublic: dto.phonePublic,
      },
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

    // 全事業者形態で公開設定を尊重（個人事業主も消費者庁ガイドラインに基づき省略可）
    const repPublic = b.representativeNamePublic ?? true;
    const addrPublic = b.addressPublic ?? true;
    const phonePublic = b.phonePublic ?? true;

    const comiuPublicUrl = `https://comiu.link/clubs/${tenantCode}`;
    const tokushouhouUrl = `https://comiu.link/clubs/${tenantCode}/tokushouhou`;

    return {
      companyName: b.companyName ?? b.representativeName,
      // 非公開の場合は開示請求テキストを返す（nullを返さないのでSSR側で条件分岐不要）
      representativeName: repPublic ? b.representativeName : DISCLOSURE_TEXT,
      legalType: b.legalType,
      // 住所: 非公開時は全フィールドを開示請求テキストに統一
      postalCode: addrPublic ? b.postalCode : '',
      prefecture: addrPublic ? b.prefecture : '',
      address1: addrPublic ? b.address1 : DISCLOSURE_TEXT,
      address2: addrPublic ? (b.address2 ?? null) : null,
      phone: phonePublic ? b.phone : DISCLOSURE_TEXT,
      email: b.email,
      businessCategory: b.businessCategory,
      serviceDescription: b.serviceDescription,
      websiteUrl: comiuPublicUrl,
      tokushouhouUrl,
      deliveryInfo: b.deliveryInfo,
      returnPolicy: b.returnPolicy,
      // 公開設定フラグ（SSRページのプレビュー用・注意書き表示に使用）
      representativeNamePublic: repPublic,
      addressPublic: addrPublic,
      phonePublic: phonePublic,
      hasUndisclosedItems: !repPublic || !addrPublic || !phonePublic,
      inquiryEmail: b.email,
    };
  }
}
