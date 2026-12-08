# サークルブック・LARABO自動化システム Mac移行調査報告

調査日: 2026-12-08  
更新日: 2026-12-08（タスク③ bash変換・パス修正 完了）  
調査対象: `C:\newprogram` (自動化ワークスペース)  
調査者: Claude Sonnet 4.6

---

## 【作業済み】Macへの移行に必要な変更（完了分）

以下は本セッション（2026-12-08）で実施済み。全ファイルは `C:\newprogram\` に配置済み。

| ファイル | 状態 | 内容 |
|---------|------|------|
| `community_media_rotation_run.sh` | ✅ 作成済み | `community_media_rotation_run.ps1` のbash完全移植 |
| `circlebook_scheduled_run.sh` | ✅ 作成済み | `circlebook_scheduled_run.ps1` のbash完全移植 |
| `labola_login_account.sh` | ✅ 作成済み | `labola_login_account.ps1` のbash移植（macOS Keychain使用） |
| `credentials_setup_mac.sh` | ✅ 作成済み | 初回Keychain設定（パスワードを対話入力してKeychain登録） |
| `install_cron_mac.sh` | ✅ 作成済み | crontabインストーラ（15分間隔、quietHours対応） |
| `verify_mac_migration.sh` | ✅ 作成済み | 移行後の動作確認チェックリスト |
| `.circlebook_login_probe.cjs` | ✅ 修正済み | Chromeバイナリ・プロファイルパスをOS判定で分岐 |
| `.labola_login.cjs` | ✅ 修正済み | Chromeバイナリパスをprocess.platform判定で分岐 |
| `.netmenber_login_probe.cjs` | ✅ 修正済み | 同上 |
| `.jimoty_login_probe.cjs` | ✅ 修正済み | 同上 |
| `.x_login_probe.cjs` | ✅ 修正済み | 同上 |
| `meetup_register.cjs` | ✅ 修正済み | 同上 |
| `pf489_autobook.cjs` | ✅ 修正済み | 同上 |

## 【Mac側で実施が必要な手順】

Macへのファイル転送後、以下の順番で実施する：

```bash
# 1. 必要なツールをインストール
brew install node
npm install -g @anthropic-ai/claude-code
# Google Chrome for Macを https://www.google.com/chrome/ からインストール

# 2. 作業ディレクトリを準備（Windowsの C:\newprogram\ に相当）
mkdir -p ~/newprogram
cd ~/newprogram

# 3. ファイルをWindowsからコピー（必須ファイル一覧は セクション11 を参照）
# rsync, SCP, USBドライブ, AirDrop 等で転送

# 4. パッケージをインストール
npm install   # ws パッケージ

# 5. スクリプトを実行可能にする
chmod +x community_media_rotation_run.sh circlebook_scheduled_run.sh
chmod +x labola_login_account.sh credentials_setup_mac.sh install_cron_mac.sh
chmod +x verify_mac_migration.sh

# 6. パスワードをKeychainに登録（DPAPIファイルは使えないため再入力が必要）
bash credentials_setup_mac.sh

# 7. 動作確認
bash verify_mac_migration.sh

# 8. crontabをインストール（全チェックPASS後）
bash install_cron_mac.sh
```

---

---

## 1. 関連するプロジェクト・ディレクトリの絶対パス

| パス | 内容 |
|---|---|
| `C:\newprogram` | 自動化ワークスペース本体（Gitリポジトリではない） |
| `C:\newprogram\comiu` | COMIU Gitリポジトリ（`github.com/tokyo-ag/saas` と同一remote） |
| `C:\Users\ktgwg\AppData\Local\CirclebookAutomation\` | Chromeプロファイル格納先（全媒体共通） |
| `C:\Users\ktgwg\AppData\Local\CirclebookAutomation\bell\` | BELL用Chromeプロファイル（port 19279） |
| `C:\Users\ktgwg\AppData\Local\CirclebookAutomation\gakuori\` | 放課後ばすけ用Chromeプロファイル（port 19281） |
| `C:\Users\ktgwg\AppData\Local\CirclebookAutomation\yurubado\` | ゆるばど用Chromeプロファイル（port 19280） |
| `C:\Users\ktgwg\AppData\Local\CirclebookAutomation\comiu\` | COMIU用Chromeプロファイル |
| `C:\Users\ktgwg\AppData\Local\CirclebookAutomation\meetup-bell\` ほか | meetup・jimoty用プロファイル |

## 2. ファイル構成と各ファイルの役割

### 設定・アカウント情報
| ファイル | 役割 |
|---|---|
| `CLAUDE.md` | Claude Codeへの作業指示（`CODEX_HANDOFF.md`を先読みするよう指示） |
| `CODEX_HANDOFF.md` | 自動化全体の設計・制約・既知問題の共有メモ（主要ドキュメント） |
| `circlebook_accounts.json` | サークルブック3団体（BELL/ゆるばど/放課後ばすけ）のアカウント設定 |
| `labola_accounts.json` | LaBOLA3団体のアカウント設定（port番号含む） |
| `netmenber_accounts.json` | net-menber3団体のアカウント設定 |
| `meetup_accounts.json` | Meetup.comアカウント設定 |
| `jimoty_accounts.json` | Jimoty（じもティー）アカウント設定 |
| `x_accounts.json` | X（Twitter）アカウント設定 |
| `pf489_accounts.json` | PF489ジム予約アカウント設定 |
| `tunagate_accounts.json` | Tunagateアカウント設定 |
| `community_media_accounts.json` | Community Media Rotation用アカウント設定 |
| `community_media_rotation.json` | ローテーション設定（15分間隔、81エントリー、9ユニーク組み合わせ） |
| `circlebook_content_index.json` | 投稿済みコンテンツのdedup用索引（2026-12-01更新、BELL 363件・ゆるばど 333件） |
| `circlebook_scheduled_prompt.txt` | Circlebookスケジューラへのプロンプトテンプレート（レガシー用途） |
| `PF489_BOOKING_INVARIANT.md` | PF489予約の不変条件（18:30-21:30の3スロットのみ） |

### 本体スクリプト（dotfile形式、hidden）
| ファイル群 | 役割 |
|---|---|
| `.circlebook_login_probe.cjs` | サークルブックにChromeをCDPで起動・ログイン |
| `.circlebook_post.cjs` | サークルブックへブログ投稿 |
| `.circlebook_schedule_post.cjs` | サークルブックへスケジュール（開催予定）投稿 |
| `.circlebook_schedule_update.cjs` | サークルブックのスケジュール更新 |
| `.circlebook_answer_qa.cjs` | サークルブックのQ&A回答 |
| `.circlebook_qa_post.cjs` | サークルブックへQ&A自己投稿 |
| `.labola_login.cjs` | LaBOLAにChromeをCDPで起動・ログイン |
| `.labola_blog_post_bell.cjs` / `_gakuori.cjs` / `_yurubado3.cjs` | LaBOLAへブログ投稿（団体別） |
| `.labola_yb_recruit_renew.cjs` | LaBOLAの募集更新 |
| `.netmenber_login_probe.cjs` | net-menberにChromeをCDPで起動・ログイン |
| `.netmenber_check_inbox.cjs` | net-menberのメッセージ確認 |
| `pf489_autobook.cjs` | PF489ジムのオンライン予約 |

### ランナー・スケジューラ（PowerShell）
| ファイル | 役割 |
|---|---|
| `circlebook_scheduled_run.ps1` | Circlebookスケジューラ本体（Claude/Codex呼び出し、15分間隔） |
| `community_media_rotation_run.ps1` | Community Media Rotationランナー |
| `labola_scheduled_run.ps1` | LaBOLAスケジューラ |
| `circlebook_login_account.ps1` | Circlebookログイン（手動用） |
| `labola_login_account.ps1` | LaBOLAログイン（手動用） |
| `community_media_watchdog.ps1` | 自動化全体のヘルスチェック |
| `install_reliable_task_settings.ps1` | タスクスケジューラ設定インストーラ（要管理者権限） |

### テンポラリ・実験スクリプト（`_` または `_tmp` 付き）
300件超のアンダースコア付き `.cjs`・`.json` ファイルは過去のデバッグ・一時スクリプト。移行不要。

## 3. 使用言語・ライブラリ・依存関係・バージョン

| 項目 | 内容 |
|---|---|
| Node.js | v24.15.0（現在のWindows環境） |
| パッケージ | `ws@^8.22.0`（WebSocket）のみ（`C:\newprogram\package.json`） |
| PowerShell | Windows PowerShell 5.1（タスクスケジューラ・DPAPI利用） |
| ブラウザ | Google Chrome v158.0.8127.108 |
| Claude Code CLI | `~/.vscode/extensions/anthropic.claude-code-*` から動的に発見 |
| Python | **なし**（`circlebook_login.py`が存在するがMicrosoft Store Launcher状態で実行不可） |

## 4. ブラウザの操作方式

**Chrome DevTools Protocol (CDP) を直接利用（Playwrightなし）**

- Node.jsからChromeを `--remote-debugging-port=NNNNN` で起動
- WebSocket経由でCDPコマンドを送信（`ws`パッケージ使用）
- `Page.navigate`・`Runtime.evaluate`・`Target.closeTarget` などを直接発行
- Chromeプロセスは常駐（プロファイル永続セッション）

## 5. ヘッドレスモードへの対応可否

**現状：非ヘッドレス（`--start-minimized` のみ）**

- `.circlebook_login_probe.cjs`・`.labola_login.cjs` は `--start-minimized` を使用（最小化表示）
- `--headless` フラグは指定されていない
- Mac移行時はヘッドレスモードへの変更が推奨されるが、CDPセッション管理の互換性確認が必要
- `--headless=new`（Chrome 112+）はCDPとの互換性あり

## 6. ログイン・Cookie・セッションの管理方式

| 項目 | 方式 |
|---|---|
| パスワード保存 | Windows DPAPI（`ConvertTo-SecureString` / `ConvertFrom-SecureString`）で暗号化した `.dpapi` ファイル |
| セッション維持 | Chrome永続プロファイル（`--user-data-dir`）でCookieを保持 |
| ログイン実行 | PowerShellがDPAPIで複合→Node.jsスクリプトのstdinにパスワードをパイプ |
| DPAPIファイル一覧 | `.circlebook_password.dpapi`・`.circlebook_yurubado_password.dpapi`・`.circlebook_gakuori_password.dpapi`・`.labola_*`・`.netmenber_*`・`.meetup_*`・`.pf489_password.dpapi`・`.x_password.dpapi`・`.jimoty_password.dpapi` ほか（全16ファイル） |

## 7. 自動化されている業務と処理フロー

| 媒体 | 自動化内容 |
|---|---|
| **サークルブック** | ブログ投稿（BELL/ゆるばど/放課後ばすけ）・Q&A自己投稿と回答・開催スケジュール投稿・更新 |
| **LaBOLA** | ブログ投稿（BELL/ゆるばど/放課後ばすけ）・団体紹介文更新・募集更新・更新 |
| **net-menber** | メッセージ受信確認・団体情報更新 |
| **Meetup.com** | プロフィール更新・RSVP（参加申請）・イベント検索 |
| **じもティー (Jimoty)** | 投稿（全団体）|
| **PF489ジム** | 施設予約（18:30-21:30の3スロット固定） |
| **Tunagate** | COMIU同期（現在ブロック中） |

**Community Media Rotation フロー：**
1. `community_media_rotation_run.ps1` が15分ごとに起動（Windowsタスクスケジューラ）
2. `community_media_rotation.json` から次の対象（account + medium）を選択
3. Claude Code CLI（`-p --dangerously-skip-permissions`）に作業プロンプトをstdinで渡す
4. 失敗時はCodexにフォールバック
5. 結果をログに記録、ヘルスチェッカーが監視

## 8. 定期実行の設定・実行頻度

現在のWindows Task Scheduler登録（全タスク無効化中）：

| タスク名 | 設定頻度 | 現在状態 |
|---|---|---|
| Circlebook Every 30 Min | 30分 | Disabled |
| Community Media Rotation | 15分 | Disabled |
| Community Media Watchdog | （定期監視）| Disabled |
| Community Media Chrome Keepalive | （Chrome維持）| Disabled |
| LaBOLA COMIU Sync | 定期 | Disabled |
| PF489 Gym Check | 定期 | Disabled |
| Tunagate COMIU Sync | 定期 | Disabled |

**備考：** 全タスクが現在Disabled。Community Media RotationはClaude Weeklyリミット超過などで過去に失敗していた。

## 9. Windows固有の処理や依存関係

| 依存内容 | 該当箇所 | Mac移行コスト |
|---|---|---|
| **Windows DPAPI**（`ConvertTo/From-SecureString`） | 全ログインスクリプト（PS1） | 高：Keychain/plaintext等へ再設計必要 |
| **Windows Task Scheduler** | 全定期実行 | 高：cron/launchd置換が必要 |
| **PowerShell 5.1固有構文** | 全`.ps1`スクリプト（21ファイル） | 高：zsh/bash/Python等へ書き直し |
| **`process.env.LOCALAPPDATA`** | `.circlebook_login_probe.cjs`・`.labola_login.cjs` | 中：`process.env.HOME`等に変更 |
| **Chromeバイナリパス** `chrome.exe` | 7ファイル（login_probe系）| 低：Mac Chromeパスに変更 |
| **`\r\n` 改行** | 一部スクリプト（BOMあり） | 低：`iconv`等で変換 |

## 10. COMIU本体との依存関係

| 依存内容 | 詳細 |
|---|---|
| `C:\newprogram\comiu` ≒ `C:\saas` | 同一GitHubリモート（`tokyo-ag/saas`）の別ローカルクローン |
| Circlebookスケジューラがコンテンツ確認 | `circlebook_check_comiu.cjs` でCOMIU公開APIを参照 |
| 投稿コンテンツにCOMIUイベント情報を使用 | イベント日時・参加者数をブログ記事に使用 |
| **本番DB・本番デプロイへの直接依存なし** | 自動化はCOMIU公開APIのread-onlyアクセスのみ |

## 11. Macへの移行に必要なファイル

### 必須（移行するもの）
```
C:\newprogram\
├── CLAUDE.md
├── CODEX_HANDOFF.md
├── PF489_BOOKING_INVARIANT.md
├── package.json               # ws依存のみ
├── circlebook_accounts.json
├── labola_accounts.json
├── netmenber_accounts.json
├── meetup_accounts.json
├── jimoty_accounts.json
├── x_accounts.json
├── pf489_accounts.json
├── tunagate_accounts.json
├── community_media_accounts.json
├── community_media_rotation.json
├── circlebook_content_index.json
├── circlebook_scheduled_prompt.txt
├── .circlebook_login_probe.cjs
├── .circlebook_post.cjs
├── .circlebook_schedule_post.cjs
├── .circlebook_schedule_update.cjs
├── .circlebook_answer_qa.cjs
├── .circlebook_qa_post.cjs
├── .labola_login.cjs
├── .labola_blog_post_bell.cjs
├── .labola_blog_post_gakuori.cjs
├── .labola_yb_blog_post.cjs
├── .labola_yb_recruit_renew.cjs
├── .netmenber_login_probe.cjs
├── .netmenber_check_inbox.cjs
├── pf489_autobook.cjs
├── community_media_rotation_run.ps1  # → bashへ書き直し
├── circlebook_scheduled_run.ps1      # → bashへ書き直し
├── .claude/settings.local.json
└── [パスワード再保存が必要、DPAPIファイルは移行不可]
```

### 不要（移行しないもの）
- `_*.cjs`・`_*.json`（全デバッグ用テンポラリ）
- `.*.dpapi`（DPAPI暗号化ファイル、Mac非対応）
- `install_reliable_task_settings.ps1`（タスクスケジューラ固有）
- `C:\Users\ktgwg\AppData\Local\CirclebookAutomation\` 内のChromeプロファイル（セッションのみで可、ログイン再実行で再生成）

## 12. Macへの移行時に必要な修正

### 優先度：高（動かすために必須）

**① パスワード管理の再設計（全ログインスクリプト）**
- Windows DPAPI → macOS Keychain（`security` コマンド）または環境変数ファイル（`.env`）へ
- 影響ファイル：全 `.ps1` ランナー + Node.jsログインスクリプト（stdinへパイプする部分）

**② ランナースクリプトのbash書き直し**
- `circlebook_scheduled_run.ps1` → `circlebook_scheduled_run.sh`
- `community_media_rotation_run.ps1` → `community_media_rotation_run.sh`
- PowerShell固有の`$ErrorActionPreference`・`[Diagnostics.Process]`等 → bash等価コードへ

**③ Windowsタスクスケジューラ → `cron` / `launchd`**
- 各タスクの crontab または launchd plist を新規作成
- 電源依存・ログアウト後実行を考慮（`launchd` 推奨）

### 優先度：中（動作への影響あり）

**④ Chromeバイナリパスの変更（7ファイル）**
```js
// Before (Windows)
const chrome = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
// After (Mac)
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
```

**⑤ ChromeProfileパスの変更（3ファイル）**
```js
// Before
process.env.LOCALAPPDATA, 'CirclebookAutomation', 'ChromeProfile'
// After
process.env.HOME, 'Library', 'Application Support', 'CirclebookAutomation', 'ChromeProfile'
```
（または `CIRCLEBOOK_PROFILE` 環境変数で上書き指定）

### 優先度：低（確認・検証）

**⑥ ヘッドレスモード化（任意）**
- `--start-minimized` → `--headless=new` に変更（CPU削減）
- CDPセッション動作の再確認が必要

**⑦ BOM・文字コード**
- 一部ファイルはBOM付きUTF-8。macOSでの`iconv`変換またはNode.jsの`stripBOM`処理を確認

## 13. Claude Codeを起動せずに単独実行できるか

**可能だが制限あり：**

- Node.jsスクリプト（`.cjs`）は `node` コマンドで直接実行できる
- `pf489_autobook.cjs`・`circlebook_post.cjs` 等はClaude Code不要で動作する
- **ただし Community Media Rotation は Claude Code CLI を直接呼び出す**（`claude -p --dangerously-skip-permissions` を `child_process.spawn`で実行）
- 各スクリプトへのパスワードはランナー（PS1）がDPAPIで複合してstdinに渡す設計のため、ランナーなし単独実行はログイン部分で詰まる

## 14. 現在発生している問題・未解決事項

CODEX_HANDOFF.md（2026-10-11調査）より：

| 問題 | 状態 |
|---|---|
| Windowsタスクスケジューラ全タスクが現在Disabled | 未解決（意図的停止か障害かは不明） |
| `circlebook_scheduled_run.ps1` 過去にparse errorが発生（修正済みと記録） | 動作確認が必要 |
| `PF489 Gym Check` Chrome起動エラー（`chrome-error://chromewebdata/`） | 未解決 |
| `.pf489_password.txt`（plaintext）が残存 | 要削除（DPAPI版に移行済みだが旧ファイルあり） |
| Tunagate連携ブロック（500 JPY最低額の制約） | 未解決 |
| `circlebook_content_index.json` dedup用索引の陳腐化 | 定期再生成が必要 |
| backend 15件の脆弱性（2 critical/7 high）| 未対処 |
| Community Media Rotation のターゲット重複（81エントリー中9ユニーク×10重複）| 意図的かどうか未確認 |

## 15. 関連するCLAUDE.md・開発記録・運用マニュアル

| ファイル | 場所 | 内容 |
|---|---|---|
| `CLAUDE.md` | `C:\newprogram\CLAUDE.md` | ワークスペース全体の指示（CODEX_HANDOFF.md先読み指示） |
| `CODEX_HANDOFF.md` | `C:\newprogram\CODEX_HANDOFF.md` | 設計・制約・既知問題・修正履歴の主要ドキュメント |
| `PF489_BOOKING_INVARIANT.md` | `C:\newprogram\PF489_BOOKING_INVARIANT.md` | PF489予約の不変条件 |
| `TODO_blocked_items.md` | `C:\newprogram\TODO_blocked_items.md` | ブロック中タスク一覧 |
| `CLAUDE.comiu.local.md` | `C:\newprogram\CLAUDE.comiu.local.md` | COMIU向けローカル補足指示 |
| `.claude/settings.local.json` | `C:\newprogram\.claude\settings.local.json` | bypassPermissions・disableAllHooks設定 |
| `C:\saas\CLAUDE.md` / `AGENTS.md` | COMIUリポジトリ | COMIUコード開発指示（自動化とは別スコープ） |

---

## 移行に必要なファイル一覧（絶対パス）

### Windowsからコピーするもの
```
C:\newprogram\CLAUDE.md
C:\newprogram\CODEX_HANDOFF.md
C:\newprogram\PF489_BOOKING_INVARIANT.md
C:\newprogram\TODO_blocked_items.md
C:\newprogram\CLAUDE.comiu.local.md
C:\newprogram\package.json
C:\newprogram\circlebook_accounts.json
C:\newprogram\labola_accounts.json
C:\newprogram\netmenber_accounts.json
C:\newprogram\meetup_accounts.json
C:\newprogram\jimoty_accounts.json
C:\newprogram\x_accounts.json
C:\newprogram\pf489_accounts.json
C:\newprogram\tunagate_accounts.json
C:\newprogram\community_media_accounts.json
C:\newprogram\community_media_rotation.json
C:\newprogram\circlebook_content_index.json
C:\newprogram\circlebook_scheduled_prompt.txt
C:\newprogram\.circlebook_login_probe.cjs
C:\newprogram\.circlebook_post.cjs
C:\newprogram\.circlebook_schedule_post.cjs
C:\newprogram\.circlebook_schedule_update.cjs
C:\newprogram\.circlebook_answer_qa.cjs
C:\newprogram\.circlebook_qa_post.cjs
C:\newprogram\.labola_login.cjs
C:\newprogram\.labola_blog_post_bell.cjs
C:\newprogram\.labola_blog_post_gakuori.cjs
C:\newprogram\.labola_yb_blog_post.cjs
C:\newprogram\.labola_yb_recruit_renew.cjs
C:\newprogram\.netmenber_login_probe.cjs
C:\newprogram\.netmenber_check_inbox.cjs
C:\newprogram\pf489_autobook.cjs
C:\newprogram\.claude\settings.local.json
```

### 移行不可（再作成が必要）
```
C:\newprogram\.circlebook_password.dpapi          → Mac Keychainに再保存
C:\newprogram\.circlebook_yurubado_password.dpapi  → 同上
C:\newprogram\.circlebook_gakuori_password.dpapi   → 同上
C:\newprogram\.labola_*_password.dpapi             → 同上
C:\newprogram\.netmenber_*_password.dpapi          → 同上
C:\newprogram\.meetup_*_password.dpapi             → 同上
C:\newprogram\.pf489_password.dpapi                → 同上
（以下全dpAPIファイル）
```

---

## 最小構成案（Mac側で必要なもの）

### インストール
```bash
# Node.js（v20 LTS以上推奨）
brew install node

# Google Chrome
brew install --cask google-chrome

# Claude Code CLI
npm install -g @anthropic-ai/claude-code

# Node依存（wsのみ）
cd ~/automation && npm install
```

### ディレクトリ構成
```
~/automation/            ← C:\newprogramの代替
├── CLAUDE.md
├── CODEX_HANDOFF.md（Mac向けに更新）
├── package.json
├── [account JSON群]
├── [dotfile .cjs スクリプト群]
├── circlebook_scheduled_run.sh   ← PS1から書き直し
├── community_media_rotation_run.sh ← PS1から書き直し
└── .credentials/                 ← パスワード管理（Keychainまたは.env）
```

### cron設定例
```cron
# Community Media Rotation（15分ごと）
*/15 * * * * /Users/username/automation/community_media_rotation_run.sh >> /tmp/cm_rotation.log 2>&1

# PF489ジム予約チェック（毎時）
0 * * * * /usr/local/bin/node /Users/username/automation/pf489_autobook.cjs >> /tmp/pf489.log 2>&1
```

### パスワード管理（DPAPI代替）
Mac Keychainを推奨:
```bash
# 保存
security add-generic-password -a "circlebook_bell" -s "automation" -w "PASSWORD"
# 取得
security find-generic-password -a "circlebook_bell" -s "automation" -w
```

---

## 移行手順の概要

1. **ファイルコピー**：上記「移行に必要なファイル一覧」をMacへコピー
2. **Node.js・Chrome・Claude Code CLI インストール**
3. **パスワード再保存**：各媒体のパスワードをMac Keychainに `security add-generic-password` で登録
4. **スクリプト修正**：
   - Chromeバイナリパス（7ファイル）
   - `LOCALAPPDATA` → `HOME` / `Library/Application Support`（3ファイル）
5. **ランナースクリプト書き直し**：`circlebook_scheduled_run.ps1`・`community_media_rotation_run.ps1` → `.sh` 化
6. **ログイン確認**：各媒体でChromeを起動しログイン・セッション確認
7. **cron登録**：`crontab -e` で定期実行を設定
8. **動作確認**：各スクリプトを手動実行してCDP接続・投稿動作を確認
9. **Windows側停止**：移行完了後にWindowsのタスクを無効化（現在すでに全Disabled）
