import { IsString, IsBoolean, IsOptional, IsArray, IsIn, MaxLength } from 'class-validator';

export interface ScenarioQuickReply {
  label: string;       // ボタンラベル（最大20文字）
  value: string;       // 保存値
  nextNodeId?: string; // 分岐先ノードID（nullなら終了）
  redirectUrl?: string; // 選択時にURLを追加送信
}

export interface ScenarioNode {
  id: string;
  // profile_question: Tenant.customProfileQuestionsのquestionIdを参照し動的にQuick Reply生成
  type: 'question' | 'message' | 'redirect' | 'end' | 'profile_question' | 'consent';
  text: string;
  // --- type: 'question' 専用 ---
  quickReplies?: ScenarioQuickReply[];
  // --- type: 'profile_question' 専用 ---
  questionId?: string;    // Tenant.customProfileQuestions[].id を参照
  skipIfAnswered?: boolean; // 回答済みならこのノードをスキップ（default: true）
  // --- type: 'redirect' 専用 ---
  redirectUrl?: string;
  // --- type: 'consent' 専用 ---
  consentType?: 'lineMarketing'; // 同意タイプ
  // --- 共通 ---
  profileField?: string;    // 保存先: 'grade'|'gender'|'customAnswers.xxx' 等（profile_question以外で使用）
  optional?: boolean;       // true: ユーザーが「スキップ」で回答をスキップ可能
  flexContents?: any;       // set するとテキストの代わりに Flex Message を送信
  nextNodeId?: string | null; // quickRepliesなしの場合のデフォルト遷移
}

export class CreateLineScenarioDto {
  @IsString() @MaxLength(100)
  name: string;

  @IsBoolean() @IsOptional()
  enabled?: boolean;

  @IsString() @IsIn(['follow', 'keyword', 'postback'])
  triggerType: string;

  @IsString() @IsOptional() @MaxLength(100)
  triggerValue?: string;

  @IsArray()
  nodes: ScenarioNode[];
}

export class UpdateLineScenarioDto {
  @IsString() @IsOptional() @MaxLength(100)
  name?: string;

  @IsBoolean() @IsOptional()
  enabled?: boolean;

  @IsString() @IsOptional() @IsIn(['follow', 'keyword', 'postback'])
  triggerType?: string;

  @IsString() @IsOptional() @MaxLength(100)
  triggerValue?: string;

  @IsArray() @IsOptional()
  nodes?: ScenarioNode[];
}

// Tenant.customProfileQuestionsの型（tenant.service.tsと一致）
export interface CustomProfileQuestion {
  id: string;
  label: string;
  /** 'date': LINE datetimepicker で日付選択 */
  type: 'text' | 'radio' | 'checkbox' | 'select' | 'date';
  placeholder?: string;
  options?: string[];
  required: boolean;
  /** LINE上に表示する質問文。未設定時は label を使用 */
  lineLabel?: string;
}
