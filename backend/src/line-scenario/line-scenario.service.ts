import { Injectable, Logger, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { LineMessagingService } from '../line-messaging/line-messaging.service';
import type {
  CreateLineScenarioDto,
  UpdateLineScenarioDto,
  ScenarioNode,
  CustomProfileQuestion,
} from './line-scenario.dto';

// F-ONE専用機能: 将来的に全テナント展開時はこの定数を削除し、テナントフラグに移行
const LINE_MARKETING_ALLOWED_TENANT_CODES = new Set(['45801967']);

@Injectable()
export class LineScenarioService {
  private readonly logger = new Logger(LineScenarioService.name);

  constructor(
    private prisma: PrismaService,
    private lineMessaging: LineMessagingService,
  ) {}

  private assertAllowed(tenantCode: string | null | undefined, plan?: string | null) {
    if (!tenantCode || !LINE_MARKETING_ALLOWED_TENANT_CODES.has(tenantCode)) {
      throw new ForbiddenException('LINEマーケティング機能はF-ONEのみ利用可能です');
    }
    if (plan === 'free' || !plan) {
      throw new ForbiddenException('LINEマーケティング機能はPROプランが必要です');
    }
  }

  // ========== シナリオ CRUD ==========

  async findAll(tenantId: string) {
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { code: true, plan: true } });
    this.assertAllowed(tenant?.code, tenant?.plan);
    return this.prisma.lineScenario.findMany({
      where: { tenantId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(tenantId: string, id: string) {
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { code: true, plan: true } });
    this.assertAllowed(tenant?.code, tenant?.plan);
    const scenario = await this.prisma.lineScenario.findFirst({ where: { id, tenantId } });
    if (!scenario) throw new NotFoundException('シナリオが見つかりません');
    return scenario;
  }

  async create(tenantId: string, dto: CreateLineScenarioDto) {
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { code: true, plan: true } });
    this.assertAllowed(tenant?.code, tenant?.plan);
    return this.prisma.lineScenario.create({
      data: {
        tenantId,
        name: dto.name,
        enabled: dto.enabled ?? false,
        triggerType: dto.triggerType,
        triggerValue: dto.triggerValue ?? null,
        nodes: dto.nodes as any,
      },
    });
  }

  async update(tenantId: string, id: string, dto: UpdateLineScenarioDto) {
    await this.findOne(tenantId, id);
    return this.prisma.lineScenario.update({
      where: { id },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.enabled !== undefined && { enabled: dto.enabled }),
        ...(dto.triggerType !== undefined && { triggerType: dto.triggerType }),
        ...(dto.triggerValue !== undefined && { triggerValue: dto.triggerValue }),
        ...(dto.nodes !== undefined && { nodes: dto.nodes as any }),
      },
    });
  }

  async remove(tenantId: string, id: string) {
    await this.findOne(tenantId, id);
    return this.prisma.lineScenario.delete({ where: { id } });
  }

  // ========== チャットボット実行 ==========

  async handleIncomingMessage(
    tenantId: string,
    tenantCode: string,
    lineUserId: string,
    text: string,
    replyToken: string,
    accessToken: string,
  ): Promise<void> {
    if (!LINE_MARKETING_ALLOWED_TENANT_CODES.has(tenantCode)) return;

    const activeSession = await this.prisma.lineChatSession.findFirst({
      where: { tenantId, lineUserId, completedAt: null },
      include: { scenario: true },
      orderBy: { updatedAt: 'desc' },
    });

    if (activeSession) {
      await this.processSessionAnswer(activeSession, text, replyToken, accessToken, lineUserId, tenantId);
      return;
    }

    const scenario = await this.prisma.lineScenario.findFirst({
      where: { tenantId, enabled: true, triggerType: 'keyword', triggerValue: text.trim() },
    });

    if (scenario) {
      await this.startScenario(tenantId, lineUserId, scenario, replyToken, accessToken);
    }
  }

  async handleFollowEvent(
    tenantId: string,
    tenantCode: string,
    lineUserId: string,
    replyToken: string,
    accessToken: string,
  ): Promise<void> {
    if (!LINE_MARKETING_ALLOWED_TENANT_CODES.has(tenantCode)) return;

    const scenario = await this.prisma.lineScenario.findFirst({
      where: { tenantId, enabled: true, triggerType: 'follow' },
      orderBy: { createdAt: 'asc' },
    });

    if (scenario) {
      await this.startScenario(tenantId, lineUserId, scenario, replyToken, accessToken);
    }
  }

  async handlePostbackEvent(
    tenantId: string,
    tenantCode: string,
    lineUserId: string,
    data: string,
    replyToken: string,
    accessToken: string,
  ): Promise<void> {
    if (!LINE_MARKETING_ALLOWED_TENANT_CODES.has(tenantCode)) return;

    const activeSession = await this.prisma.lineChatSession.findFirst({
      where: { tenantId, lineUserId, completedAt: null },
      include: { scenario: true },
      orderBy: { updatedAt: 'desc' },
    });

    if (activeSession) {
      await this.processSessionAnswer(activeSession, data, replyToken, accessToken, lineUserId, tenantId);
      return;
    }

    const scenario = await this.prisma.lineScenario.findFirst({
      where: { tenantId, enabled: true, triggerType: 'postback', triggerValue: data },
    });
    if (scenario) {
      await this.startScenario(tenantId, lineUserId, scenario, replyToken, accessToken);
    }
  }

  private async startScenario(
    tenantId: string,
    lineUserId: string,
    scenario: { id: string; nodes: any },
    replyToken: string,
    accessToken: string,
  ): Promise<void> {
    const nodes = scenario.nodes as ScenarioNode[];
    if (!nodes.length) return;

    // 未完了セッションをクリア
    await this.prisma.lineChatSession.updateMany({
      where: { tenantId, lineUserId, completedAt: null },
      data: { completedAt: new Date() },
    });

    // テナントのカスタム質問とメンバーの既回答を取得
    const [tenantData, member] = await Promise.all([
      this.prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { customProfileQuestions: true },
      }),
      this.prisma.member.findUnique({
        where: { tenantId_lineUserId: { tenantId, lineUserId } },
        select: { customAnswers: true, grade: true, gender: true, lineMarketingConsent: true },
      }),
    ]);

    const profileQuestions = (tenantData?.customProfileQuestions as CustomProfileQuestion[] | null) ?? [];
    const existingAnswers = (member?.customAnswers as Record<string, string | string[]> | null) ?? {};

    // skipIfAnswered=trueのprofile_questionノードをスキップして最初の有効ノードを探す
    const firstActiveNode = this.findNextActiveNode(nodes, nodes[0].id, profileQuestions, existingAnswers, member);

    if (!firstActiveNode) {
      // 全ノードスキップ（全回答済み）
      return;
    }

    await this.prisma.lineChatSession.create({
      data: {
        tenantId,
        lineUserId,
        scenarioId: scenario.id,
        currentNodeId: firstActiveNode.id,
        answers: {},
      },
    });

    await this.sendNode(firstActiveNode, replyToken, accessToken, profileQuestions);
  }

  private findNextActiveNode(
    nodes: ScenarioNode[],
    fromNodeId: string,
    profileQuestions: CustomProfileQuestion[],
    existingAnswers: Record<string, string | string[]>,
    member: { grade?: string | null; gender?: string | null; lineMarketingConsent?: boolean } | null,
  ): ScenarioNode | null {
    let currentNodeId: string | null | undefined = fromNodeId;
    while (currentNodeId) {
      const node = nodes.find((n) => n.id === currentNodeId);
      if (!node) return null;
      if (node.type === 'end') return node;

      if (node.type === 'profile_question' && node.questionId) {
        const shouldSkip = node.skipIfAnswered !== false; // default: skip if answered
        if (shouldSkip) {
          const alreadyAnswered = this.isAlreadyAnswered(node.questionId, existingAnswers, member);
          if (alreadyAnswered) {
            currentNodeId = node.nextNodeId;
            continue;
          }
        }
      }

      if (node.type === 'consent' && node.consentType === 'lineMarketing') {
        const alreadyConsented = member?.lineMarketingConsent === true;
        if (alreadyConsented) {
          currentNodeId = node.nextNodeId;
          continue;
        }
      }

      return node;
    }
    return null;
  }

  private isAlreadyAnswered(
    questionId: string,
    existingAnswers: Record<string, string | string[]>,
    member: { grade?: string | null; gender?: string | null } | null,
  ): boolean {
    if (questionId === 'grade') return !!member?.grade;
    if (questionId === 'gender') return !!member?.gender;
    const val = existingAnswers[questionId];
    if (Array.isArray(val)) return val.length > 0;
    return !!val;
  }

  private async processSessionAnswer(
    session: { id: string; currentNodeId: string; answers: any; scenario: { nodes: any }; tenantId: string; lineUserId: string },
    answer: string,
    replyToken: string,
    accessToken: string,
    lineUserId: string,
    tenantId: string,
  ): Promise<void> {
    const nodes = session.scenario.nodes as ScenarioNode[];
    const currentNode = nodes.find((n) => n.id === session.currentNodeId);
    if (!currentNode) return;

    const updatedAnswers = { ...(session.answers as Record<string, string>), [currentNode.id]: answer };

    // プロフィール保存
    await this.saveNodeAnswer(tenantId, lineUserId, currentNode, answer);

    // 次ノード特定（Quick Reply分岐）
    let nextNodeId: string | null | undefined = currentNode.nextNodeId;
    if (currentNode.quickReplies?.length) {
      const matched = currentNode.quickReplies.find((qr) => qr.value === answer || qr.label === answer);
      if (matched) {
        nextNodeId = matched.nextNodeId ?? null;
        if (matched.redirectUrl) {
          // URL誘導を先に送信
          await this.lineMessaging.replyMessage(accessToken, replyToken, [
            {
              type: 'template',
              altText: '詳細はこちら',
              template: {
                type: 'buttons',
                text: '詳細をご確認ください',
                actions: [{ type: 'uri', label: '詳細を見る', uri: matched.redirectUrl }],
              },
            },
          ]);
          await this.prisma.lineChatSession.update({
            where: { id: session.id },
            data: { answers: updatedAnswers, completedAt: new Date() },
          });
          return;
        }
      }
    }

    // 次の有効ノードを探す（スキップ対応）
    const [tenantData, member] = await Promise.all([
      this.prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { customProfileQuestions: true },
      }),
      this.prisma.member.findUnique({
        where: { tenantId_lineUserId: { tenantId, lineUserId } },
        select: { customAnswers: true, grade: true, gender: true, lineMarketingConsent: true },
      }),
    ]);
    const profileQuestions = (tenantData?.customProfileQuestions as CustomProfileQuestion[] | null) ?? [];
    const existingAnswers = (member?.customAnswers as Record<string, string | string[]> | null) ?? {};

    const nextNode = nextNodeId
      ? this.findNextActiveNode(nodes, nextNodeId, profileQuestions, existingAnswers, member)
      : null;

    if (!nextNode || nextNode.type === 'end') {
      await this.prisma.lineChatSession.update({
        where: { id: session.id },
        data: { answers: updatedAnswers, completedAt: new Date() },
      });
      if (nextNode?.type === 'end' && nextNode.text) {
        await this.lineMessaging.replyMessage(accessToken, replyToken, [
          { type: 'text', text: nextNode.text },
        ]);
      }
      return;
    }

    await this.prisma.lineChatSession.update({
      where: { id: session.id },
      data: { answers: updatedAnswers, currentNodeId: nextNode.id },
    });
    await this.sendNode(nextNode, replyToken, accessToken, profileQuestions);
  }

  private async saveNodeAnswer(
    tenantId: string,
    lineUserId: string,
    node: ScenarioNode,
    answer: string,
  ): Promise<void> {
    try {
      if (node.type === 'consent' && node.consentType === 'lineMarketing') {
        const consented = answer === 'はい' || answer === 'agree' || answer === '同意する';
        await this.prisma.member.updateMany({
          where: { tenantId, lineUserId },
          data: {
            lineMarketingConsent: consented,
            ...(consented ? {} : { lineMarketingOptOutAt: new Date() }),
          },
        });
        return;
      }

      if (node.type === 'profile_question' && node.questionId) {
        await this.saveToProfile(tenantId, lineUserId, node.questionId, answer);
        return;
      }

      if (node.profileField) {
        await this.saveToProfile(tenantId, lineUserId, node.profileField, answer);
      }
    } catch (err) {
      this.logger.error(`saveNodeAnswer failed: node=${node.id} err=${err}`);
    }
  }

  private async sendNode(
    node: ScenarioNode,
    replyToken: string,
    accessToken: string,
    profileQuestions: CustomProfileQuestion[],
  ): Promise<void> {
    // profile_questionノード: Tenant.customProfileQuestionsからQuick Reply自動生成
    if (node.type === 'profile_question' && node.questionId) {
      const question = profileQuestions.find((q) => q.id === node.questionId);
      if (!question) {
        // 質問が見つからない場合はデフォルトテキスト送信
        await this.lineMessaging.replyMessage(accessToken, replyToken, [
          { type: 'text', text: node.text || 'ご回答をテキストで送信してください' },
        ]);
        return;
      }

      if (question.type === 'text') {
        await this.lineMessaging.replyMessage(accessToken, replyToken, [
          { type: 'text', text: question.label + (question.placeholder ? `\n（例: ${question.placeholder}）` : '') },
        ]);
        return;
      }

      // radio / select / checkbox → Quick Reply（最大13個）
      const options = question.options ?? [];
      await this.lineMessaging.replyMessage(accessToken, replyToken, [
        {
          type: 'text',
          text: question.label,
          quickReply: {
            items: options.slice(0, 13).map((opt) => ({
              type: 'action',
              action: { type: 'message', label: opt.slice(0, 20), text: opt },
            })),
          },
        },
      ]);
      return;
    }

    // consentノード: 同意確認Quick Reply
    if (node.type === 'consent') {
      await this.lineMessaging.replyMessage(accessToken, replyToken, [
        {
          type: 'text',
          text: node.text,
          quickReply: {
            items: [
              { type: 'action', action: { type: 'message', label: '同意する', text: '同意する' } },
              { type: 'action', action: { type: 'message', label: '同意しない', text: '同意しない' } },
            ],
          },
        },
      ]);
      return;
    }

    if (node.type === 'redirect' && node.redirectUrl) {
      await this.lineMessaging.replyMessage(accessToken, replyToken, [
        {
          type: 'template',
          altText: node.text || '詳細はこちら',
          template: {
            type: 'buttons',
            text: node.text || '詳細はこちら',
            actions: [{ type: 'uri', label: '詳細を見る', uri: node.redirectUrl }],
          },
        },
      ]);
      return;
    }

    if (!node.quickReplies?.length) {
      await this.lineMessaging.replyMessage(accessToken, replyToken, [
        { type: 'text', text: node.text },
      ]);
      return;
    }

    await this.lineMessaging.replyMessage(accessToken, replyToken, [
      {
        type: 'text',
        text: node.text,
        quickReply: {
          items: node.quickReplies.slice(0, 13).map((qr) => ({
            type: 'action',
            action: { type: 'message', label: qr.label.slice(0, 20), text: qr.value },
          })),
        },
      },
    ]);
  }

  private async saveToProfile(
    tenantId: string,
    lineUserId: string,
    profileField: string,
    value: string,
  ): Promise<void> {
    if (profileField === 'grade') {
      await this.prisma.member.updateMany({
        where: { tenantId, lineUserId },
        data: { grade: value },
      });
    } else if (profileField === 'gender') {
      const member = await this.prisma.member.findUnique({
        where: { tenantId_lineUserId: { tenantId, lineUserId } },
      });
      if (member && !member.gender) {
        await this.prisma.member.update({
          where: { tenantId_lineUserId: { tenantId, lineUserId } },
          data: { gender: value },
        });
      }
    } else {
      // customAnswers[questionId] に保存
      const questionId = profileField.startsWith('customAnswers.') ? profileField.slice('customAnswers.'.length) : profileField;
      const member = await this.prisma.member.findUnique({
        where: { tenantId_lineUserId: { tenantId, lineUserId } },
      });
      const existing = (member?.customAnswers as Record<string, unknown>) ?? {};
      const merged: Record<string, unknown> = { ...existing, [questionId]: value };
      await this.prisma.member.updateMany({
        where: { tenantId, lineUserId },
        data: { customAnswers: merged as any },
      });
    }
  }

  // ========== 配信同意管理 ==========

  async updateMarketingConsent(tenantId: string, lineUserId: string, consent: boolean): Promise<void> {
    await this.prisma.member.updateMany({
      where: { tenantId, lineUserId },
      data: {
        lineMarketingConsent: consent,
        ...(consent ? {} : { lineMarketingOptOutAt: new Date() }),
      },
    });
  }

  // ========== 回答統計（CMS表示用） ==========

  async getAnswerStats(tenantId: string, questionId: string) {
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { code: true, plan: true, customProfileQuestions: true },
    });
    this.assertAllowed(tenant?.code, tenant?.plan);

    const questions = (tenant?.customProfileQuestions as CustomProfileQuestion[] | null) ?? [];
    const question = questions.find((q) => q.id === questionId);
    if (!question) throw new NotFoundException('質問が見つかりません');

    const members = await this.prisma.member.findMany({
      where: { tenantId },
      select: { customAnswers: true },
    });

    const counts: Record<string, number> = {};
    for (const m of members) {
      const answers = m.customAnswers as Record<string, string | string[]> | null;
      if (!answers) continue;
      const val = answers[questionId];
      if (!val) continue;
      const values = Array.isArray(val) ? val : [val];
      for (const v of values) {
        counts[v] = (counts[v] ?? 0) + 1;
      }
    }

    return { question, counts, totalResponded: Object.values(counts).reduce((a, b) => a + b, 0) };
  }

  // ========== 回答履歴 ==========

  async findSessions(tenantId: string, limit = 50) {
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { code: true, plan: true } });
    this.assertAllowed(tenant?.code, tenant?.plan);
    return this.prisma.lineChatSession.findMany({
      where: { tenantId },
      include: { scenario: { select: { name: true } } },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }

  // ========== 友だち（未予約含む）管理 ==========

  async findMembers(tenantId: string, params: { consentOnly?: boolean; limit?: number }) {
    const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { code: true, plan: true } });
    this.assertAllowed(tenant?.code, tenant?.plan);
    return this.prisma.member.findMany({
      where: {
        tenantId,
        ...(params.consentOnly ? { lineMarketingConsent: true } : {}),
      },
      select: {
        id: true,
        lineDisplayName: true,
        linePictureUrl: true,
        name: true,
        grade: true,
        gender: true,
        customAnswers: true,
        lineMarketingConsent: true,
        lineMarketingOptOutAt: true,
        createdAt: true,
        _count: { select: { reservations: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: params.limit ?? 100,
    });
  }
}
