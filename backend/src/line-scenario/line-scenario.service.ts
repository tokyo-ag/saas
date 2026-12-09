import { Injectable, Logger, NotFoundException, ForbiddenException, BadRequestException } from '@nestjs/common';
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
  ): Promise<boolean> {
    if (!LINE_MARKETING_ALLOWED_TENANT_CODES.has(tenantCode)) return false;

    const scenario = await this.prisma.lineScenario.findFirst({
      where: { tenantId, enabled: true, triggerType: 'follow' },
      orderBy: { createdAt: 'asc' },
    });

    if (scenario) {
      await this.startScenario(tenantId, lineUserId, scenario, replyToken, accessToken);
      return true;
    }
    return false;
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
      // checkbox専用Postbackの処理（旧inline checkbox後方互換）
      const checkboxOp = this.parseCheckboxPostback(data);
      if (checkboxOp) {
        await this.processCheckboxPostback(activeSession, checkboxOp, replyToken, accessToken, lineUserId, tenantId);
        return;
      }
      // datetimepicker: "date_pick:{nodeId}" → 日付値はevent.postback.paramsから来るが
      // LINE SDK経由ではdataに日付が付加されないため、params利用が必要。
      // ここではdataをそのまま渡す（webhook.service.tsでparamsを付加する必要あり）
      if (data.startsWith('date_pick:')) {
        // date_pick:{nodeId} だけで来た場合はno-op（paramsなしの誤発火）
        return;
      }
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

  private async processCheckboxPostback(
    session: { id: string; currentNodeId: string; answers: any; scenario: { nodes: any }; tenantId: string; lineUserId: string },
    op: { action: string; nodeId: string; value?: string },
    replyToken: string,
    accessToken: string,
    lineUserId: string,
    tenantId: string,
  ): Promise<void> {
    const nodes = session.scenario.nodes as ScenarioNode[];
    const currentNode = nodes.find((n) => n.id === op.nodeId);
    if (!currentNode || currentNode.type !== 'profile_question') return;

    const [tenantData] = await Promise.all([
      this.prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { customProfileQuestions: true },
      }),
    ]);
    const profileQuestions = (tenantData?.customProfileQuestions as CustomProfileQuestion[] | null) ?? [];
    const question = profileQuestions.find((q) => q.id === currentNode.questionId);
    if (!question || question.type !== 'checkbox') return;

    // 選択状態はセッションのansewers['checkbox_state:{nodeId}']に保持
    const stateKey = `checkbox_state:${op.nodeId}`;
    const sessionAnswers = session.answers as Record<string, any>;
    let currentSelected: string[] = Array.isArray(sessionAnswers[stateKey]) ? sessionAnswers[stateKey] : [];

    if (op.action === 'toggle' && op.value) {
      const noneOption = '今は特に興味なし';
      if (op.value === noneOption) {
        // 「今は特に興味なし」は排他：他の選択を全解除
        currentSelected = currentSelected.includes(noneOption) ? [] : [noneOption];
      } else {
        // 通常選択：「今は特に興味なし」を解除
        const withoutNone = currentSelected.filter((s) => s !== noneOption);
        if (withoutNone.includes(op.value)) {
          currentSelected = withoutNone.filter((s) => s !== op.value);
        } else {
          currentSelected = [...withoutNone, op.value];
        }
      }

      // 選択状態を更新してFlex Messageを再送
      await this.prisma.lineChatSession.update({
        where: { id: session.id },
        data: { answers: { ...sessionAnswers, [stateKey]: currentSelected } },
      });
      // 旧Flex Message inline checkbox（LIFFなし後方互換）: liffIdなしで送信
      await this.sendCheckboxNode(currentNode, replyToken, accessToken, question.label, question.options ?? [], currentSelected);
      return;
    }

    if (op.action === 'confirm') {
      // 「今は特に興味なし」のみ or 空の場合は空配列として保存
      const noneOption = '今は特に興味なし';
      const finalSelected = currentSelected.includes(noneOption) ? [] : currentSelected;

      // プロフィールに保存（配列として）
      if (currentNode.questionId) {
        const member = await this.prisma.member.findUnique({
          where: { tenantId_lineUserId: { tenantId, lineUserId } },
        });
        const existing = (member?.customAnswers as Record<string, unknown>) ?? {};
        await this.prisma.member.updateMany({
          where: { tenantId, lineUserId },
          data: { customAnswers: { ...existing, [currentNode.questionId]: finalSelected } as any },
        });
      }

      // 次ノードへ進む
      const profileQuestionsAll = profileQuestions;
      const memberNow = await this.prisma.member.findUnique({
        where: { tenantId_lineUserId: { tenantId, lineUserId } },
        select: { customAnswers: true, grade: true, gender: true, lineMarketingConsent: true, name: true },
      });
      const existingAnswersNow = (memberNow?.customAnswers as Record<string, string | string[]> | null) ?? {};
      const nextNode = currentNode.nextNodeId
        ? this.findNextActiveNode(nodes, currentNode.nextNodeId, profileQuestionsAll, existingAnswersNow, memberNow)
        : null;

      await this.prisma.lineChatSession.update({
        where: { id: session.id },
        data: {
          answers: { ...sessionAnswers, [currentNode.id]: finalSelected },
          currentNodeId: nextNode?.id ?? currentNode.id,
          ...(!nextNode || nextNode.type === 'end' ? { completedAt: new Date() } : {}),
        },
      });

      if (!nextNode || nextNode.type === 'end') {
        if (nextNode?.text) {
          await this.lineMessaging.replyMessage(accessToken, replyToken, [
            { type: 'text', text: nextNode.text },
          ]);
        }
      } else {
        await this.sendNode(nextNode, replyToken, accessToken, profileQuestionsAll, {
          tenantId, lineUserId,
        });
      }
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

    // テナントのカスタム質問・LIFF情報とメンバーの既回答を取得
    const [tenantData, member] = await Promise.all([
      this.prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { customProfileQuestions: true, liffId: true },
      }),
      this.prisma.member.findUnique({
        where: { tenantId_lineUserId: { tenantId, lineUserId } },
        select: { customAnswers: true, grade: true, gender: true, lineMarketingConsent: true, name: true },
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

    await this.sendNode(firstActiveNode, replyToken, accessToken, profileQuestions, {
      tenantId, lineUserId, liffId: tenantData?.liffId ?? null,
    });
  }

  private findNextActiveNode(
    nodes: ScenarioNode[],
    fromNodeId: string,
    profileQuestions: CustomProfileQuestion[],
    existingAnswers: Record<string, string | string[]>,
    member: { grade?: string | null; gender?: string | null; lineMarketingConsent?: boolean; name?: string | null } | null,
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
    member: { grade?: string | null; gender?: string | null; name?: string | null } | null,
  ): boolean {
    if (questionId === 'name') return !!member?.name;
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

    // プロフィール情報を早期取得（バリデーション・次ノード検索に共用）
    const [tenantData, member] = await Promise.all([
      this.prisma.tenant.findUnique({
        where: { id: tenantId },
        select: { customProfileQuestions: true, liffId: true },
      }),
      this.prisma.member.findUnique({
        where: { tenantId_lineUserId: { tenantId, lineUserId } },
        select: { customAnswers: true, grade: true, gender: true, lineMarketingConsent: true, name: true },
      }),
    ]);
    const profileQuestions = (tenantData?.customProfileQuestions as CustomProfileQuestion[] | null) ?? [];
    const existingAnswers = (member?.customAnswers as Record<string, string | string[]> | null) ?? {};

    // バリデーション: 不正入力は保存せず再案内して終了
    const reAskMessages = this.buildReAskMessagesIfInvalid(currentNode, answer, profileQuestions);
    if (reAskMessages) {
      await this.lineMessaging.replyMessage(accessToken, replyToken, reAskMessages);
      return;
    }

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
    await this.sendNode(nextNode, replyToken, accessToken, profileQuestions, {
      tenantId, lineUserId, liffId: tenantData?.liffId ?? null,
    });
  }

  // checkbox型: LIFFページへのボタンを送信（通知なし複数選択）
  // liffIdがない場合はFlex Messageにフォールバック（後方互換）
  private async sendCheckboxNode(
    node: ScenarioNode,
    replyToken: string,
    accessToken: string,
    label: string,
    options: string[],
    selected: string[],
    opts?: { tenantId?: string; lineUserId?: string; liffId?: string | null; push?: boolean },
  ): Promise<void> {
    const liffId = opts?.liffId;
    const tenantId = opts?.tenantId;

    // LIFFが設定されている場合はLIFFページへ誘導（選択するたびの通知を防止）
    if (liffId && tenantId) {
      const liffPath = `/liff/${tenantId}/scenario/checkbox?nodeId=${encodeURIComponent(node.id)}`;
      const liffUrl = `https://liff.line.me/${liffId}?liff.state=${encodeURIComponent(liffPath)}`;
      const displayLabel = node.optional ? '選択する（任意）' : '選択する';
      const flex: any = {
        type: 'flex',
        altText: label,
        contents: {
          type: 'bubble',
          body: {
            type: 'box',
            layout: 'vertical',
            spacing: 'sm',
            contents: [
              { type: 'text', text: label, weight: 'bold', size: 'md', wrap: true },
              { type: 'text', text: '複数選択できます', size: 'xs', color: '#888888' },
            ],
          },
          footer: {
            type: 'box',
            layout: 'vertical',
            contents: [
              {
                type: 'button',
                action: { type: 'uri', label: displayLabel, uri: liffUrl },
                style: 'primary',
                color: '#06C755',
              },
              ...(node.optional ? [{
                type: 'button',
                action: {
                  type: 'postback',
                  label: 'スキップ',
                  data: `checkbox_confirm:${node.id}`,
                  displayText: 'スキップ',
                },
                style: 'secondary',
                margin: 'xs',
              }] : []),
            ],
          },
        },
      };
      if (opts?.push && opts?.lineUserId) {
        await this.lineMessaging.pushMessages(accessToken, opts.lineUserId, [flex]);
      } else {
        await this.lineMessaging.replyMessage(accessToken, replyToken, [flex]);
      }
      return;
    }

    // LIFFなし: 旧来のFlex Message inline checkbox（後方互換）
    const noneOption = '今は特に興味なし';
    const allOptions = [...options.slice(0, 10), noneOption];

    const bubbleContents = allOptions.map((opt) => {
      const isSelected = selected.includes(opt);
      const isNone = opt === noneOption;
      return {
        type: 'button',
        action: {
          type: 'postback',
          label: (isSelected ? '✓ ' : '') + opt.slice(0, 20),
          data: `checkbox_toggle:${node.id}:${opt}`,
          displayText: isSelected ? `「${opt}」の選択を解除` : `「${opt}」を選択`,
        },
        style: isSelected ? 'primary' : 'secondary',
        color: isSelected ? (isNone ? '#888888' : '#06C755') : undefined,
        height: 'sm',
        margin: 'xs',
      };
    });

    const hasSelection = selected.length > 0;
    const confirmButton = {
      type: 'button',
      action: {
        type: 'postback',
        label: hasSelection ? `決定（${selected.length}件選択中）` : '選択せずに進む',
        data: `checkbox_confirm:${node.id}`,
        displayText: hasSelection ? `${selected.join('、')}を選択しました` : 'スキップ',
      },
      style: 'primary',
      color: '#1B1F2E',
      margin: 'md',
    };

    const flex: any = {
      type: 'flex',
      altText: label,
      contents: {
        type: 'bubble',
        body: {
          type: 'box',
          layout: 'vertical',
          spacing: 'xs',
          contents: [
            { type: 'text', text: label, weight: 'bold', size: 'md', wrap: true, margin: 'none' },
            { type: 'text', text: '複数選択できます', size: 'xs', color: '#888888', margin: 'xs' },
            ...bubbleContents,
            confirmButton,
          ],
        },
      },
    };

    if (opts?.push && opts?.lineUserId) {
      await this.lineMessaging.pushMessages(accessToken, opts.lineUserId, [flex]);
    } else {
      await this.lineMessaging.replyMessage(accessToken, replyToken, [flex]);
    }
  }

  // checkboxのPostbackデータ解析・状態管理
  // 不正入力時: 再案内メッセージを返す。有効入力なら null を返す
  private buildReAskMessagesIfInvalid(
    node: ScenarioNode,
    answer: string,
    profileQuestions: CustomProfileQuestion[],
  ): any[] | null {
    // optional スキップは常に有効
    if (node.optional && (answer === 'スキップ' || answer === 'skip')) return null;

    if (node.type === 'consent') {
      if (answer === '同意する' || answer === '同意しない') return null;
      return [{
        type: 'text',
        text: '「同意する」または「同意しない」をお選びください。',
        quickReply: {
          items: [
            { type: 'action', action: { type: 'postback', label: '同意する', data: '同意する', displayText: '同意する' } },
            { type: 'action', action: { type: 'postback', label: '同意しない', data: '同意しない', displayText: '同意しない' } },
          ],
        },
      }];
    }

    if (node.type === 'profile_question' && node.questionId) {
      const question = profileQuestions.find((q) => q.id === node.questionId);
      if (!question) return null;

      if (question.type === 'radio' || question.type === 'select') {
        const opts = question.options ?? [];
        if (!opts.includes(answer)) {
          return [{
            type: 'text',
            text: `${question.lineLabel ?? question.label}\n（選択肢からお選びください）`,
            quickReply: {
              items: opts.slice(0, 13).map((opt) => ({
                type: 'action',
                action: { type: 'postback', label: opt.slice(0, 20), data: opt, displayText: opt },
              })),
            },
          }];
        }
      }

      if (question.type === 'date') {
        // YYYY-MM-DD 形式 or 未入力チェック
        if (!/^\d{4}-\d{2}-\d{2}$/.test(answer)) {
          const today = new Date().toISOString().slice(0, 10);
          const skipItem = node.optional
            ? [{ type: 'action', action: { type: 'postback', label: 'スキップ', data: 'スキップ', displayText: 'スキップ' } }]
            : [];
          return [{
            type: 'text',
            text: `${question.lineLabel ?? question.label}\n日付を選択してください（例: 2000-01-15）`,
            quickReply: {
              items: [
                {
                  type: 'action',
                  action: {
                    type: 'datetimepicker',
                    label: '日付を選ぶ',
                    data: `date_pick:${node.id}`,
                    mode: 'date',
                    max: today,
                  },
                },
                ...skipItem,
              ],
            },
          }];
        }
        // 未来日付チェック
        const today2 = new Date().toISOString().slice(0, 10);
        if (answer > today2) {
          return [{ type: 'text', text: '未来の日付は選択できません。もう一度お選びください。' }];
        }
        // 妥当性チェック（月・日の範囲）
        const d = new Date(answer);
        if (isNaN(d.getTime())) {
          return [{ type: 'text', text: '有効な日付を入力してください（例: 2000-01-15）' }];
        }
      }

      if (question.type === 'text' && answer.trim() === '') {
        const displayLabel = question.lineLabel ?? question.label;
        const skipItem = node.optional
          ? [{ type: 'action', action: { type: 'postback', label: 'スキップ', data: 'スキップ', displayText: 'スキップ' } }]
          : [];
        return [{
          type: 'text',
          text: displayLabel + '\n（テキストで入力してください）',
          ...(skipItem.length ? { quickReply: { items: skipItem } } : {}),
        }];
      }
    }

    return null; // 有効な入力
  }

  private parseCheckboxPostback(data: string): { action: string; nodeId: string; value?: string } | null {
    if (data.startsWith('checkbox_toggle:')) {
      const parts = data.split(':');
      return { action: 'toggle', nodeId: parts[1], value: parts.slice(2).join(':') };
    }
    if (data.startsWith('checkbox_confirm:')) {
      const nodeId = data.replace('checkbox_confirm:', '');
      return { action: 'confirm', nodeId };
    }
    return null;
  }

  private async saveNodeAnswer(
    tenantId: string,
    lineUserId: string,
    node: ScenarioNode,
    answer: string,
  ): Promise<void> {
    try {
      // optional ノードのスキップ処理（保存不要）
      if (node.optional && (answer === 'スキップ' || answer === 'skip')) return;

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
    opts?: { tenantId?: string; lineUserId?: string; liffId?: string | null; push?: boolean },
  ): Promise<void> {
    const send = async (messages: unknown[]) => {
      if (opts?.push && opts?.lineUserId) {
        await this.lineMessaging.pushMessages(accessToken, opts.lineUserId, messages);
      } else {
        await this.lineMessaging.replyMessage(accessToken, replyToken, messages);
      }
    };

    // flexContents が設定されている場合は Flex Message として送信
    if (node.flexContents) {
      await send([{ type: 'flex', altText: node.text || 'メッセージ', contents: node.flexContents }]);
      return;
    }

    // profile_questionノード: Tenant.customProfileQuestionsからQuick Reply自動生成
    if (node.type === 'profile_question' && node.questionId) {
      const question = profileQuestions.find((q) => q.id === node.questionId);
      if (!question) {
        await send([{ type: 'text', text: node.text || 'ご回答をテキストで送信してください' }]);
        return;
      }

      const displayLabel = question.lineLabel ?? question.label;
      const today = new Date().toISOString().slice(0, 10);

      if (question.type === 'date') {
        const skipItem = node.optional
          ? [{ type: 'action', action: { type: 'postback', label: 'スキップ', data: 'スキップ', displayText: 'スキップ' } }]
          : [];
        await send([{
          type: 'text',
          text: displayLabel,
          quickReply: {
            items: [
              {
                type: 'action',
                action: {
                  type: 'datetimepicker',
                  label: '日付を選ぶ',
                  data: `date_pick:${node.id}`,
                  mode: 'date',
                  max: today,
                },
              },
              ...skipItem,
            ],
          },
        }]);
        return;
      }

      if (question.type === 'text') {
        const optionalSuffix = node.optional ? '\n（任意）' : '';
        const baseText = displayLabel + optionalSuffix;
        if (node.optional) {
          await send([{
            type: 'text',
            text: baseText,
            quickReply: {
              items: [
                { type: 'action', action: { type: 'postback', label: 'スキップ', data: 'スキップ', displayText: 'スキップ' } },
              ],
            },
          }]);
        } else {
          await send([{ type: 'text', text: baseText }]);
        }
        return;
      }

      const options = question.options ?? [];

      if (question.type === 'checkbox') {
        await this.sendCheckboxNode(node, replyToken, accessToken, displayLabel, options, [], {
          tenantId: opts?.tenantId,
          lineUserId: opts?.lineUserId,
          liffId: opts?.liffId,
          push: opts?.push,
        });
        return;
      }

      // radio / select → Quick Reply（最大13個）postback action
      await send([{
        type: 'text',
        text: displayLabel,
        quickReply: {
          items: options.slice(0, 13).map((opt) => ({
            type: 'action',
            action: { type: 'postback', label: opt.slice(0, 20), data: opt, displayText: opt },
          })),
        },
      }]);
      return;
    }

    // consentノード: 同意確認Quick Reply（postback）
    if (node.type === 'consent') {
      await send([{
        type: 'text',
        text: node.text,
        quickReply: {
          items: [
            { type: 'action', action: { type: 'postback', label: '同意する', data: '同意する', displayText: '同意する' } },
            { type: 'action', action: { type: 'postback', label: '同意しない', data: '同意しない', displayText: '同意しない' } },
          ],
        },
      }]);
      return;
    }

    if (node.type === 'redirect' && node.redirectUrl) {
      await send([{
        type: 'template',
        altText: node.text || '詳細はこちら',
        template: {
          type: 'buttons',
          text: node.text || '詳細はこちら',
          actions: [{ type: 'uri', label: '詳細を見る', uri: node.redirectUrl }],
        },
      }]);
      return;
    }

    if (!node.quickReplies?.length) {
      await send([{ type: 'text', text: node.text }]);
      return;
    }

    // quickReplies を postback action で送信（後方互換: message action も受け付ける）
    await send([{
      type: 'text',
      text: node.text,
      quickReply: {
        items: node.quickReplies.slice(0, 13).map((qr) => ({
          type: 'action',
          action: {
            type: 'postback',
            label: qr.label.slice(0, 20),
            data: qr.value,
            displayText: qr.label.slice(0, 20),
          },
        })),
      },
    }]);
  }

  private async saveToProfile(
    tenantId: string,
    lineUserId: string,
    profileField: string,
    value: string,
  ): Promise<void> {
    if (profileField === 'name') {
      const member = await this.prisma.member.findUnique({
        where: { tenantId_lineUserId: { tenantId, lineUserId } },
      });
      if (member && !member.name) {
        await this.prisma.member.update({
          where: { tenantId_lineUserId: { tenantId, lineUserId } },
          data: { name: value },
        });
      }
      return;
    }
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

  // ========== LIFF 複数選択 API ==========

  /** LIFF checkboxページ用: 現在回答待ちのチェックボックス質問情報を返す */
  async getLiffCheckboxInfo(tenantId: string, lineUserId: string, nodeId: string) {
    const session = await this.prisma.lineChatSession.findFirst({
      where: { tenantId, lineUserId, completedAt: null },
      include: { scenario: true },
      orderBy: { updatedAt: 'desc' },
    });
    if (!session) throw new NotFoundException('有効なセッションが見つかりません');
    if (session.currentNodeId !== nodeId) {
      throw new BadRequestException('このノードは現在の回答対象ではありません');
    }

    const nodes = session.scenario.nodes as unknown as ScenarioNode[];
    const node = nodes.find((n) => n.id === nodeId);
    if (!node || node.type !== 'profile_question') {
      throw new BadRequestException('有効なチェックボックスノードではありません');
    }

    const tenantData = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { customProfileQuestions: true },
    });
    const questions = (tenantData?.customProfileQuestions as CustomProfileQuestion[] | null) ?? [];
    const question = questions.find((q) => q.id === node.questionId);
    if (!question || question.type !== 'checkbox') {
      throw new BadRequestException('チェックボックス質問が見つかりません');
    }

    // 既存の一時選択状態（トグル中に保存されたもの）
    const sessionAnswers = session.answers as Record<string, any>;
    const stateKey = `checkbox_state:${nodeId}`;
    const currentSelected: string[] = Array.isArray(sessionAnswers[stateKey]) ? sessionAnswers[stateKey] : [];

    return {
      sessionId: session.id,
      label: question.lineLabel ?? question.label,
      options: question.options ?? [],
      optional: node.optional ?? false,
      currentSelected,
    };
  }

  /** LIFF checkboxページ用: 選択確定・次ノードをpushで送信 */
  async submitLiffCheckboxAnswer(
    tenantId: string,
    lineUserId: string,
    nodeId: string,
    selected: string[],
    accessToken: string,
  ) {
    // セッション検証
    const session = await this.prisma.lineChatSession.findFirst({
      where: { tenantId, lineUserId, completedAt: null },
      include: { scenario: true },
      orderBy: { updatedAt: 'desc' },
    });
    if (!session) throw new NotFoundException('有効なセッションが見つかりません');
    if (session.currentNodeId !== nodeId) {
      throw new BadRequestException('このノードは現在の回答対象ではありません（古い画面からの送信）');
    }

    const nodes = session.scenario.nodes as unknown as ScenarioNode[];
    const currentNode = nodes.find((n) => n.id === nodeId);
    if (!currentNode || currentNode.type !== 'profile_question') {
      throw new BadRequestException('有効なノードではありません');
    }

    // 質問・選択肢バリデーション
    const tenantData = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { customProfileQuestions: true },
    });
    const questions = (tenantData?.customProfileQuestions as CustomProfileQuestion[] | null) ?? [];
    const question = questions.find((q) => q.id === currentNode.questionId);
    if (!question || question.type !== 'checkbox') {
      throw new BadRequestException('チェックボックス質問が見つかりません');
    }

    const noneOption = '今は特に興味なし';
    const validOptions = new Set([...(question.options ?? []), noneOption]);
    const invalid = selected.filter((s) => !validOptions.has(s));
    if (invalid.length > 0) {
      throw new BadRequestException('無効な選択肢が含まれています');
    }

    // 「今は特に興味なし」選択時は空配列として保存
    const finalSelected = selected.includes(noneOption) ? [] : selected;

    // プロフィール保存
    if (currentNode.questionId) {
      const member = await this.prisma.member.findUnique({
        where: { tenantId_lineUserId: { tenantId, lineUserId } },
      });
      const existing = (member?.customAnswers as Record<string, unknown>) ?? {};
      await this.prisma.member.updateMany({
        where: { tenantId, lineUserId },
        data: { customAnswers: { ...existing, [currentNode.questionId]: finalSelected } as any },
      });
    }

    // 次ノード特定
    const member = await this.prisma.member.findUnique({
      where: { tenantId_lineUserId: { tenantId, lineUserId } },
      select: { customAnswers: true, grade: true, gender: true, lineMarketingConsent: true, name: true },
    });
    const existingAnswers = (member?.customAnswers as Record<string, string | string[]> | null) ?? {};
    const nextNode = currentNode.nextNodeId
      ? this.findNextActiveNode(nodes, currentNode.nextNodeId, questions, existingAnswers, member)
      : null;

    const sessionAnswers = session.answers as Record<string, any>;
    // checkbox_state（一時選択状態）はクリア、確定値を保存
    const { [`checkbox_state:${nodeId}`]: _removed, ...restAnswers } = sessionAnswers;
    await this.prisma.lineChatSession.update({
      where: { id: session.id },
      data: {
        answers: { ...restAnswers, [currentNode.id]: finalSelected },
        currentNodeId: nextNode?.id ?? currentNode.id,
        ...(!nextNode || nextNode.type === 'end' ? { completedAt: new Date() } : {}),
      },
    });

    // 次ノードをpushで送信（ベストエフォート: 失敗しても回答は保存済み）
    try {
      if (!nextNode || nextNode.type === 'end') {
        if (nextNode?.type === 'end' && nextNode.text) {
          await this.lineMessaging.pushMessages(accessToken, lineUserId, [
            { type: 'text', text: nextNode.text },
          ]);
        }
      } else {
        await this.sendNode(nextNode, '', accessToken, questions, {
          tenantId,
          lineUserId,
          push: true,
        });
      }
    } catch (err) {
      this.logger.error(`LIFF checkbox: 次ノードのpush送信に失敗 nodeId=${nodeId}: ${err}`);
    }

    return { ok: true };
  }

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
