import { Injectable, NotFoundException } from '@nestjs/common';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { toRomaji } from '../common/romaji';

const POST_STATUS = ['draft', 'published'] as const;
type PostStatus = (typeof POST_STATUS)[number];

export class UpsertBlogPostDto {
  @IsString()
  @MaxLength(160)
  title!: string;

  @IsString()
  body!: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  excerpt?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @IsString({ each: true })
  @MaxLength(30, { each: true })
  tags!: string[];

  @IsOptional()
  @IsIn(POST_STATUS)
  status?: PostStatus;

  @IsOptional()
  @IsISO8601()
  publishedAt?: string;
}

@Injectable()
export class BlogService {
  constructor(private readonly prisma: PrismaService) {}

  private static readonly SLUG_MAX_LENGTH = 60;

  private async slugify(title: string) {
    const romaji = title.trim() ? await toRomaji(title) : title;
    const full = romaji
      .trim()
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .normalize('NFC');
    if (!full) return `post-${Date.now()}`;
    if (full.length <= BlogService.SLUG_MAX_LENGTH) return full;
    // 文字数上限で単純に切ると単語の途中で終わってしまうため、
    // 上限内に収まる最後のハイフン区切り位置で切る。
    const truncated = full.slice(0, BlogService.SLUG_MAX_LENGTH);
    const lastHyphen = truncated.lastIndexOf('-');
    return (
      (lastHyphen > 0 ? truncated.slice(0, lastHyphen) : truncated) ||
      `post-${Date.now()}`
    );
  }

  private async uniqueSlug(tenantId: string, base: string, excludeId?: string) {
    let slug = base;
    let n = 0;
    while (true) {
      const existing = await this.prisma.blogPost.findFirst({
        where: {
          tenantId,
          slug,
          ...(excludeId ? { NOT: { id: excludeId } } : {}),
        },
        select: { id: true },
      });
      if (!existing) return slug;
      slug = `${base}-${++n}`;
    }
  }

  async list(tenantId: string) {
    return await this.prisma.blogPost.findMany({
      where: { tenantId },
      orderBy: [{ publishedAt: 'desc' }, { createdAt: 'desc' }],
      select: {
        id: true,
        title: true,
        slug: true,
        excerpt: true,
        body: true,
        tags: true,
        status: true,
        publishedAt: true,
        createdAt: true,
        updatedAt: true,
      },
    });
  }

  async get(tenantId: string, id: string) {
    const post = await this.prisma.blogPost.findFirst({
      where: { tenantId, id },
    });
    if (!post) throw new NotFoundException('Post not found');
    return post;
  }

  async create(tenantId: string, dto: UpsertBlogPostDto) {
    const baseSlug = await this.slugify(dto.title);
    const slug = await this.uniqueSlug(tenantId, baseSlug);
    const status = dto.status ?? 'draft';
    return await this.prisma.blogPost.create({
      data: {
        tenantId,
        title: dto.title.trim(),
        slug,
        body: dto.body,
        excerpt: dto.excerpt?.trim() || null,
        tags: dto.tags?.map((t: string) => t.trim()).filter(Boolean) ?? [],
        status,
        publishedAt: status === 'published' ? new Date() : null,
      },
    });
  }

  async update(tenantId: string, id: string, dto: UpsertBlogPostDto) {
    const existing = await this.prisma.blogPost.findFirst({
      where: { tenantId, id },
    });
    if (!existing) throw new NotFoundException('Post not found');
    const status = dto.status ?? existing.status;
    const isPublishing =
      status === 'published' && existing.status !== 'published';
    return await this.prisma.blogPost.update({
      where: { id },
      data: {
        title: dto.title.trim(),
        body: dto.body,
        excerpt: dto.excerpt?.trim() || null,
        tags: dto.tags?.map((t: string) => t.trim()).filter(Boolean) ?? [],
        status,
        ...(dto.publishedAt ? { publishedAt: new Date(dto.publishedAt) } : isPublishing ? { publishedAt: new Date() } : {}),
        ...(status === 'draft' ? { publishedAt: null } : {}),
      },
    });
  }

  // Slugs are normally immutable after creation (to avoid breaking already-shared/indexed
  // links), but old posts created before the slug length cap was tightened can end up with
  // an unreasonably long URL. This lets an admin explicitly opt into a fresh, short slug.
  async regenerateSlug(tenantId: string, id: string) {
    const existing = await this.prisma.blogPost.findFirst({
      where: { tenantId, id },
    });
    if (!existing) throw new NotFoundException('Post not found');
    const baseSlug = await this.slugify(existing.title);
    const slug = await this.uniqueSlug(tenantId, baseSlug, id);
    return await this.prisma.blogPost.update({ where: { id }, data: { slug } });
  }

  // 旧スラグ上限（60文字）より前に作られた記事を一括で短縮するための、
  // 一度きりの移行用アクション。個別のregenerateSlugと同じロジックを使う。
  async regenerateLongSlugs(tenantId: string) {
    const posts = await this.prisma.blogPost.findMany({
      where: { tenantId },
      select: { id: true, slug: true },
    });
    const targets = posts.filter(
      (p) => p.slug.length > BlogService.SLUG_MAX_LENGTH,
    );
    const updated: { id: string; slug: string }[] = [];
    for (const post of targets) {
      const result = await this.regenerateSlug(tenantId, post.id);
      updated.push({ id: result.id, slug: result.slug });
    }
    return { updated };
  }

  // 昔ながらのSEO手法（キーワードを空白区切りで並べただけの説明文）は、今のGoogleでは
  // 逆にスパム的と評価されやすいため検出対象にする。文の終わりを示す句読点が一切なく、
  // かつ空白区切りの単語が複数ある場合をキーワード羅列とみなす。
  private looksLikeKeywordExcerpt(excerpt: string | null): boolean {
    if (!excerpt) return false;
    if (/[。！？!?]/.test(excerpt)) return false;
    const segments = excerpt.split(/[\s　、,]+/).filter(Boolean);
    return segments.length >= 2;
  }

  private buildExcerptFromBody(body: string): string {
    const cleaned = body
      .replace(/!\[.*?\]\(.*?\)/g, '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/^#{1,6}\s*/gm, '')
      .replace(/[*_~`>|]/g, '')
      .replace(/^[-*+・]\s*/gm, '')
      .replace(/^\d+[.)．]\s*/gm, '')
      .replace(/^Q[:.：。]\s*/gim, '')
      .replace(/^A[:.：。]\s*/gim, '')
      .replace(/^!\s?/gm, '')
      .replace(/^-{3,}$/gm, '')
      .replace(/\n+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return cleaned.slice(0, 120);
  }

  // 空白区切りのキーワード羅列になっている旧来の概要を、本文から作った
  // 自然な説明文に一括で置き換える一度きりの移行用アクション
  async regenerateKeywordExcerpts(tenantId: string) {
    const posts = await this.prisma.blogPost.findMany({
      where: { tenantId },
      select: { id: true, excerpt: true, body: true },
    });
    const targets = posts.filter((p) => this.looksLikeKeywordExcerpt(p.excerpt));
    const updated: { id: string; excerpt: string }[] = [];
    for (const post of targets) {
      const excerpt = this.buildExcerptFromBody(post.body);
      if (!excerpt) continue;
      await this.prisma.blogPost.update({ where: { id: post.id }, data: { excerpt } });
      updated.push({ id: post.id, excerpt });
    }
    return { updated };
  }

  async remove(tenantId: string, id: string) {
    const existing = await this.prisma.blogPost.findFirst({
      where: { tenantId, id },
      select: { id: true },
    });
    if (!existing) throw new NotFoundException('Post not found');
    await this.prisma.blogPost.delete({ where: { id } });
  }

  async listPublic(tenantId: string) {
    return await this.prisma.blogPost.findMany({
      where: { tenantId, status: 'published' },
      orderBy: { publishedAt: 'desc' },
      select: {
        id: true,
        title: true,
        slug: true,
        excerpt: true,
        tags: true,
        publishedAt: true,
        createdAt: true,
      },
    });
  }

  async getPublic(tenantCode: string, slug: string) {
    const post = await this.prisma.blogPost.findFirst({
      where: {
        slug,
        status: 'published',
        tenant: { code: tenantCode, deletedAt: null, bannedAt: null },
      },
      include: {
        tenant: {
          select: {
            id: true,
            code: true,
            name: true,
            lineDisplayName: true,
            linePictureUrl: true,
            iconUrl: true,
            isIndexAllowed: true,
            plan: true,
            indexExempt: true,
          },
        },
      },
    });
    if (!post) throw new NotFoundException('Post not found');
    const t = post.tenant;
    const effectiveIndex = t.indexExempt || (t.plan !== 'free' && t.isIndexAllowed);
    return {
      ...post,
      tenant: {
        ...t,
        isIndexAllowed: effectiveIndex,
      },
    };
  }

  async listByTags(tags: string[], limit = 10) {
    const posts = await this.prisma.blogPost.findMany({
      where: {
        status: 'published',
        tags: { hasSome: tags },
        tenant: { deletedAt: null, bannedAt: null, code: { not: null } },
      },
      orderBy: { publishedAt: 'desc' },
      take: limit,
      select: {
        id: true,
        title: true,
        slug: true,
        excerpt: true,
        body: true,
        tags: true,
        publishedAt: true,
        tenant: {
          select: {
            code: true,
            name: true,
            lineDisplayName: true,
            linePictureUrl: true,
            iconUrl: true,
          },
        },
      },
    });
    return (posts as Array<{ body: string; [k: string]: unknown }>).map(
      ({ body, ...post }) => ({
        ...post,
        coverImageUrl: body.match(/!\[[^\]]*]\(([^)]+)\)/)?.[1] ?? null,
      }),
    );
  }
}
