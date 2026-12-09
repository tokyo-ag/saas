import { Injectable, NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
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

export interface VisibilityStatus {
  representativeNamePublic: boolean;
  addressPublic: boolean;
  phonePublic: boolean;
  hasBusinessInfo: boolean;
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
    const [info, tenant] = await Promise.all([
      this.prisma.businessInfo.findUnique({ where: { tenantId } }),
      this.prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { representativeNamePublic: true, addressPublic: true, phonePublic: true },
      }),
    ]);
    if (!info) return null;
    // Tenantの公開設定でBusinessInfoの値を上書き（Tenantが権威ある設定ソース）
    return {
      ...info,
      representativeNamePublic: tenant?.representativeNamePublic ?? info.representativeNamePublic ?? true,
      addressPublic: tenant?.addressPublic ?? info.addressPublic ?? true,
      phonePublic: tenant?.phonePublic ?? info.phonePublic ?? true,
    };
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

  async getVisibility(tenantId: string): Promise<VisibilityStatus> {
    await this.assertPro(tenantId);
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { representativeNamePublic: true, addressPublic: true, phonePublic: true },
    });
    const hasBusinessInfo = !!(await this.prisma.businessInfo.findUnique({
      where: { tenantId },
      select: { id: true },
    }));
    return {
      representativeNamePublic: tenant?.representativeNamePublic ?? true,
      addressPublic: tenant?.addressPublic ?? true,
      phonePublic: tenant?.phonePublic ?? true,
      hasBusinessInfo,
    };
  }

  async updateVisibility(tenantId: string, dto: UpdateVisibilityDto): Promise<VisibilityStatus> {
    await this.assertPro(tenantId);
    const existing = await this.prisma.businessInfo.findUnique({
      where: { tenantId },
      select: { email: true },
    });
    // 非公開設定時のメールチェック:
    // BusinessInfo登録済みの場合のみ確認（未登録の場合はプリセット保存を許可）
    const hasUndisclosed = dto.representativeNamePublic === false
      || dto.addressPublic === false
      || dto.phonePublic === false;
    if (existing && hasUndisclosed && !existing.email?.trim()) {
      throw new BadRequestException(
        '非公開項目がある場合、事業者情報のメールアドレスを登録してから公開設定を変更してください',
      );
    }
    // 公開設定はTenantに保存（BusinessInfo未登録でも保存可能）
    await this.prisma.tenant.update({
      where: { id: tenantId },
      data: {
        representativeNamePublic: dto.representativeNamePublic,
        addressPublic: dto.addressPublic,
        phonePublic: dto.phonePublic,
      },
    });
    // BusinessInfoが存在する場合は同期
    if (existing) {
      await this.prisma.businessInfo.update({
        where: { tenantId },
        data: {
          representativeNamePublic: dto.representativeNamePublic,
          addressPublic: dto.addressPublic,
          phonePublic: dto.phonePublic,
        },
      });
    }
    return {
      representativeNamePublic: dto.representativeNamePublic,
      addressPublic: dto.addressPublic,
      phonePublic: dto.phonePublic,
      hasBusinessInfo: !!existing,
    };
  }

  async getPublicOperatorInfo() {
    const DISCLOSURE = DISCLOSURE_TEXT;
    const rows = await this.prisma.$queryRaw<Array<{
      operator_name: string | null;
      operator_phone: string | null;
      inquiry_email: string | null;
      operator_name_public: boolean;
      address_public: boolean;
      phone_public: boolean;
    }>>(Prisma.sql`
      SELECT operator_name, operator_phone, inquiry_email,
             operator_name_public, address_public, phone_public
      FROM official_site_settings WHERE id = 'default' LIMIT 1
    `);
    const r = rows[0];
    if (!r) return null;
    return {
      operatorName: r.operator_name_public ? (r.operator_name ?? null) : DISCLOSURE,
      operatorPhone: r.phone_public ? (r.operator_phone ?? null) : DISCLOSURE,
      inquiryEmail: r.inquiry_email ?? null,
      operatorNamePublic: r.operator_name_public,
      addressPublic: r.address_public,
      phonePublic: r.phone_public,
      hasUndisclosedItems: !r.operator_name_public || !r.address_public || !r.phone_public,
    };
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

    // 公開設定はTenant（常に存在）から読む。BusinessInfoの値はフォールバック。
    // Tenantに保存された値が最新の設定（PATCH /visibility で更新）
    const repPublic = tenant.representativeNamePublic ?? b.representativeNamePublic ?? true;
    const addrPublic = tenant.addressPublic ?? b.addressPublic ?? true;
    const phonePublic = tenant.phonePublic ?? b.phonePublic ?? true;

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
