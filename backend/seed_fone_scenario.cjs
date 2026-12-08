/**
 * F-ONE (tenant code: 45801967) 初期シナリオ seed
 *
 * 【実行条件】
 *   - ローカル or ステージング DB のみ
 *   - 本番 DB への適用は別途ユーザー承認を要する
 *
 * 【安全性】
 *   - 既存シナリオ (follow trigger) がある場合は作成しない（重複防止）
 *   - customProfileQuestions は既存 ID を上書きせず追記のみ
 *   - 有効化状態: enabled = false（下書き）
 *
 * 【実行方法】
 *   DATABASE_URL=... node backend/seed_fone_scenario.cjs
 */

'use strict';

const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

const TENANT_CODE = '45801967';

// ──────────────────────────────────────────────
// カスタムプロフィール質問（既存 ID を上書きしない）
// ──────────────────────────────────────────────
const REQUIRED_QUESTIONS = [
  {
    id: 'name',
    label: 'お名前',
    type: 'text',
    placeholder: '田中 太郎',
    required: true,
  },
  {
    id: 'gender',
    label: '性別',
    type: 'radio',
    options: ['男性', '女性', 'その他'],
    required: true,
  },
  {
    id: 'birthday',
    label: '生年月日',
    type: 'text',
    placeholder: '2000-01-15（例: 年‑月‑日）',
    required: false,
  },
  {
    id: 'university',
    label: '大学・専門学校名',
    type: 'text',
    placeholder: '○○大学',
    required: false,
  },
  {
    id: 'grade',
    label: '学年・ご職業',
    type: 'radio',
    options: [
      '大学1年',
      '大学2年',
      '大学3年',
      '大学4年',
      '大学5年以上',
      '専門学生',
      '社会人',
      'その他',
    ],
    required: false,
  },
  {
    id: 'event_experience',
    label: '今までの交流イベントへの参加絏験',
    type: 'radio',
    options: ['ある', 'ない'],
    required: false,
  },
  {
    id: 'future_participation',
    label: '今後F-ONEのイベントに参加予定ですか？',
    type: 'radio',
    options: [
      '参加予定',
      '機会があれば',
      'まだわからない',
    ],
    required: false,
  },
  {
    id: 'interests',
    label: '興味がある内容（複数選择可）',
    type: 'checkbox',
    // "今は特に興味なし" は sendCheckboxNode が自動付与するため含めない
    options: [
      'f→oneのイベント運営メンバー',
      '就活支援や転職エージェントの無料キャリア相談',
      '美容脉毛、無料施術プレゼントキャンペーン',
      '引っ越し不動産会社の仅介手数料半額キャンペーン',
    ],
    required: false,
  },
  {
    id: 'referrer',
    label: '紹介者の名前（任意）',
    type: 'text',
    placeholder: '紹介してくれた方の名前',
    required: false,
  },
];

// ──────────────────────────────────────────────
// シナリオノード定義
// ──────────────────────────────────────────────
function buildNodes(frontendUrl) {
  const reserveUrl = `${frontendUrl}/e/${TENANT_CODE}`;
  const publicUrl = `${frontendUrl}/clubs/${TENANT_CODE}/ibento-komyuniti-f-one`;

  // 登録完了 Flex Message（黒×アンティークゴールド）
  const completionFlex = {
    type: 'bubble',
    styles: {
      body: { backgroundColor: '#1B1F2E' },
      footer: { backgroundColor: '#1B1F2E' },
    },
    body: {
      type: 'box',
      layout: 'vertical',
      spacing: 'md',
      contents: [
        {
          type: 'text',
          text: 'プロフィール登録完了！🎉',
          weight: 'bold',
          size: 'lg',
          color: '#C9A84C',
          align: 'center',
        },
        {
          type: 'text',
          text: 'F-ONEでは、さまざまなイベントを開催しています。\n気になるイベントがあれば、ざひ遷びに来てくださいね✨',
          size: 'sm',
          color: '#C0BDD4',
          wrap: true,
          align: 'center',
          margin: 'md',
        },
      ],
    },
    footer: {
      type: 'box',
      layout: 'vertical',
      spacing: 'sm',
      contents: [
        {
          type: 'button',
          action: {
            type: 'uri',
            label: '開催予定のイベントを見る',
            uri: reserveUrl,
          },
          style: 'primary',
          color: '#C9A84C',
        },
        {
          type: 'button',
          action: {
            type: 'uri',
            label: '公式サイトを見る',
            uri: publicUrl,
          },
          style: 'secondary',
          color: '#2A2240',
        },
      ],
    },
  };

  return [
    // ① ウェルカムメッセージ
    {
      id: 'welcome',
      type: 'message',
      text: '友だち追加ありがとうございます！✨\n\nF-ONEは、東京を中心に交流会や季節イベントを開催しているイベントコミュニティです。\n\nイベントへの参加にあたり、簡単なプロフィール登録をお願いします！',
      quickReplies: [
        {
          label: 'プロフィール登録を始める',
          value: '__start_profile__',
          nextNodeId: 'q_name',
        },
      ],
      nextNodeId: null,
    },
    // ② 名前
    {
      id: 'q_name',
      type: 'profile_question',
      questionId: 'name',
      text: 'お名前を教えてください',
      skipIfAnswered: true,
      nextNodeId: 'q_gender',
    },
    // ③ 性別
    {
      id: 'q_gender',
      type: 'profile_question',
      questionId: 'gender',
      text: '性別を教えてください',
      skipIfAnswered: true,
      nextNodeId: 'q_birthday',
    },
    // ④ 生年月日
    {
      id: 'q_birthday',
      type: 'profile_question',
      questionId: 'birthday',
      text: '生年月日を教えてください',
      skipIfAnswered: true,
      optional: true,
      nextNodeId: 'q_university',
    },
    // ⑤ 大学・専門学校名
    {
      id: 'q_university',
      type: 'profile_question',
      questionId: 'university',
      text: '大学・専門学校名を教えてください',
      skipIfAnswered: true,
      optional: true,
      nextNodeId: 'q_grade',
    },
    // ⑥ 学年・職業
    {
      id: 'q_grade',
      type: 'profile_question',
      questionId: 'grade',
      text: '学年またはご職業を教えてください',
      skipIfAnswered: true,
      nextNodeId: 'q_experience',
    },
    // ⑦ 参加経験
    {
      id: 'q_experience',
      type: 'profile_question',
      questionId: 'event_experience',
      text: '今までの交流イベントへの参加絏験を教えてください',
      skipIfAnswered: true,
      nextNodeId: 'q_future',
    },
    // ⑧ 今後参加予定
    {
      id: 'q_future',
      type: 'profile_question',
      questionId: 'future_participation',
      text: '今後F-ONEのイベントに参加予定ですか？',
      skipIfAnswered: true,
      nextNodeId: 'q_interests',
    },
    // ⑨ 興味ある内容（複数選択・任意）
    {
      id: 'q_interests',
      type: 'profile_question',
      questionId: 'interests',
      text: '興味がある内容を選んでください（複数選择可・任意）',
      skipIfAnswered: false,
      optional: true,
      nextNodeId: 'q_referrer',
    },
    // ⑩ 紹介者（任意）
    {
      id: 'q_referrer',
      type: 'profile_question',
      questionId: 'referrer',
      text: '紹介者の名前があれば教えてください（任意）',
      skipIfAnswered: true,
      optional: true,
      nextNodeId: 'consent',
    },
    // ⑪ 配信同意
    {
      id: 'consent',
      type: 'consent',
      consentType: 'lineMarketing',
      text: 'F-ONEからイベント情報およびお知らせのLINE配信に同意いただけますか？\n\nイベント情報のみ配信する場合は「同意する」を、またはいつでも配信停止できます。',
      nextNodeId: 'completion',
    },
    // ⑫ 登録完了メッセージ（Flex Message）
    {
      id: 'completion',
      type: 'message',
      text: '登録完了！🎉',
      flexContents: completionFlex,
      nextNodeId: 'end',
    },
    // ⑬ 終了
    {
      id: 'end',
      type: 'end',
      text: '',
    },
  ];
}

async function main() {
  console.log('F-ONE 初期シナリオ seed 開始');

  // テナント取得
  const tenant = await prisma.tenant.findFirst({
    where: { code: TENANT_CODE },
    select: { id: true, code: true, customProfileQuestions: true },
  });

  if (!tenant) {
    console.error(`テナントが見つかりません: code=${TENANT_CODE}`);
    process.exit(1);
  }

  console.log(`テナント確認: id=${tenant.id} code=${tenant.code}`);

  // ── customProfileQuestions 追記 ──
  const existing = Array.isArray(tenant.customProfileQuestions)
    ? tenant.customProfileQuestions
    : [];
  const existingIds = new Set(existing.map((q) => q.id));
  const toAdd = REQUIRED_QUESTIONS.filter((q) => !existingIds.has(q.id));

  if (toAdd.length > 0) {
    const merged = [...existing, ...toAdd];
    await prisma.tenant.update({
      where: { id: tenant.id },
      data: { customProfileQuestions: merged },
    });
    console.log(`customProfileQuestions 追加: ${toAdd.map((q) => q.id).join(', ')}`);
  } else {
    console.log('customProfileQuestions: 追加不要（全て既存）');
  }

  // ── follow シナリオ重複チェック ──
  const existing_scenario = await prisma.lineScenario.findFirst({
    where: { tenantId: tenant.id, triggerType: 'follow' },
    select: { id: true, name: true, enabled: true },
  });

  if (existing_scenario) {
    console.log(
      `follow シナリオが既存するため作成をスキップ: id=${existing_scenario.id} name="${existing_scenario.name}" enabled=${existing_scenario.enabled}`,
    );
    console.log('完了（スキップ）');
    return;
  }

  // ── シナリオ作成 ──
  const frontendUrl = process.env.FRONTEND_URL ?? 'https://comiu.link';
  const nodes = buildNodes(frontendUrl);

  const scenario = await prisma.lineScenario.create({
    data: {
      tenantId: tenant.id,
      name: 'F-ONE 友だち追加プロフィール登録',
      enabled: false, // 初期状態は下書き（無効）
      triggerType: 'follow',
      triggerValue: null,
      nodes: nodes,
    },
  });

  console.log(`シナリオ作成完了: id=${scenario.id} name="${scenario.name}" enabled=${scenario.enabled}`);
  console.log(`ノード数: ${nodes.length}`);
  console.log('完了！管理画面から内容を確認し、準備ができたら有効化してください。');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
