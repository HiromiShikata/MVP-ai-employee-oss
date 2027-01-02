### ユーザーストーリー

| 番号 | 使う人 | したいこと |
| --- | --- | --- |
| S1 | お客様の Owner | 人を雇う費用と時間をかけず、足りない役割の AI社員を今日から働かせる |
| S2 | お客様の Owner | AI社員を自社の一員として扱えるよう、名前と写真と担当する仕事を自社で決める |
| S3 | お客様の Owner | どの部署の誰に何を許すかを、自社の組織に合わせて決める |
| S4 | 仕事を頼む人 | いつものチャットで話しかけるだけで仕事を頼み、終わったら同じ所で知らせを受ける |
| S5 | 仕事を頼む人 | 急ぎの仕事を先に回し、いつ終わるかを知る |
| S6 | 仕事を頼む人 | 成果が正しいかを、根拠と検査の結果で確かめてから使う |
| S7 | 仕事を頼む人 | 自分が決めるべきことだけを聞かれ、選ぶだけで仕事を続けさせる |
| S8 | 運営 | 難しい仕事の進め方を AI社員と決め、止まる時間を短くする |
| S9 | 運営 | お客様ごとの費用と月給の差を見て、赤字になる前に手を打つ |

### ユースケース

AI社員が自分で行うことも、1 件ずつ分けました。

#### お客様の Owner

| 番号 | ユースケース | 終わった状態 |
| --- | --- | --- |
| U1 | AI社員を採用する | 役割と人数を選ぶと、その日から仕事を受けられる |
| U2 | 名前、写真、担当する仕事を決める | チャットと画面に、決めた名前と写真で出る |
| U3 | AI社員のアカウントを登録する | お客様のチャットや GitHub に、本人として入っている |
| U4 | アカウントで使ってよい範囲を決める | 選んだチャンネルとリポジトリの外は、見ることも変えることもできない |
| U5 | 社員を招待する、名簿のファイルで取り込む | 部署と役割が付いた状態でログインできる |
| U6 | 部署を登録する、ファイルで取り込む | 上の部署から下の部署の仕事が見える |
| U7 | ロールを作り、できることを割り当てる | 割り当てた範囲の画面と操作だけが出る |
| U8 | ほかの部署を見られる人を決める | 所属を変えずに、見られる部署が増える |
| U9 | 契約と請求を確かめる、AI社員をやめる | 月末で契約が終わる。仕事と成果は 30 日間取り出せ、その後に消える |
| U10 | 誰が何をしたかを調べる | 期間、人、操作で絞った記録が出る |

#### 仕事を頼む人

| 番号 | ユースケース | 終わった状態 |
| --- | --- | --- |
| U11 | 画面から仕事を頼む | 順番と終わる見込みの時刻が出る |
| U12 | チャットで話しかけて仕事を頼む | AI社員が仕事として受け、順番と見込みを同じ会話で返す |
| U13 | 順番を入れ替える | 今の仕事の次に、選んだ仕事が始まる |
| U14 | 仕事の途中を見る | 済んだ工程、今の工程、残りの時間が分かる |
| U15 | 相談に答える | 今の仕事の次に、選んだ答えで再開する |
| U16 | 成果を確かめて受け取る | 根拠と検査の結果を見て、完了になる |
| U17 | 成果の行を選んで直しを頼む | 指した所ごとに、直した内容が付いた新しい版が届く |
| U18 | 仕事を取り消す | 途中の成果を残して止まり、次の仕事が始まる |
| U19 | 過去の仕事と会話を探す | 前後の流れごと読める |

#### AI社員

| 番号 | ユースケース | 終わった状態 |
| --- | --- | --- |
| U20 | 次の仕事を 1 つ取る | 仕事中の仕事は常に 1 つだけ |
| U21 | 頼まれた内容を工程に分け、見込みを出す | 工程と終わる見込みの時刻が記録される |
| U22 | 工程を行い、記録を残す | 途中で止まっても、済んだ工程の次から続く |
| U23 | 成果を複数の観点で検査し、落ちたら直す | 検査に通った成果だけが届く |
| U24 | 決められないことを運営に相談する | 答えを待つ間は、次の仕事をする |
| U25 | 会話に返事をする | 画面と外のチャットの両方に、同じ返事が出る |

#### 運営

| 番号 | ユースケース | 終わった状態 |
| --- | --- | --- |
| U26 | 相談に答え、進め方を決める | AI社員がその進め方で続ける |
| U27 | お客様に尋ねることに変える | お客様に質問と選択肢が届く |
| U28 | お客様の会社を登録する、止める | その会社の Owner に招待が届く |
| U29 | 役割、月給、仕事の種類、検査を決める | 採用の画面に出る |
| U30 | 費用が月給に近づいた AI社員を見つける | 原因の仕事が分かり、使う AI か月給を直せる |

#### ログインする全員

| 番号 | ユースケース | 終わった状態 |
| --- | --- | --- |
| U31 | 招待を受けて使い始める | 自分で決めたパスワードでログインしている |
| U32 | パスワードを忘れたので決め直す | 届いたリンクから決め直し、ログインしている |
| U33 | 自分の名前、写真、知らせの受け方を変える | 選んだ方法だけで知らせが届く |
| U34 | 知らせから仕事か相談を開く | その 1 件の画面が開き、読んだ印が付く |

### ドメインモデル

会社と人（Tenant から UserInvitation まで）は、当社の改修依頼管理の MVP で動いている定義をそのまま使います。

```mermaid
erDiagram
    Tenant |o--o{ User : has
    Tenant ||--o{ Role : defines
    Tenant ||--o{ Organization : has
    Tenant ||--o{ UserInvitation : issues
    Organization |o--o{ Organization : contains
    User ||--o{ UserRole : has
    Role ||--o{ UserRole : given
    Role ||--o{ RolePermissionScope : has
    PermissionScope ||--o{ RolePermissionScope : granted
    User ||--o{ UserOrganization : works
    Organization ||--o{ UserOrganization : includes
    User ||--o{ UserViewableOrganization : views
    Organization ||--o{ UserViewableOrganization : viewed
    Occupation ||--o{ TaskType : offers
    Occupation ||--o{ Employee : defines
    Tenant ||--o{ Employee : hires
    Employee ||--|{ EmployeeContract : bound
    EmployeeContract ||--o{ EmployeeContractInvoice : bills
    Employee ||--o{ EmployeeInstruction : follows
    Employee ||--|{ EmployeeOrganization : serves
    User ||--o{ UserNotification : receives
    Organization ||--o{ EmployeeOrganization : served
```

```mermaid
erDiagram
    Employee ||--o{ Task : performs
    TaskType ||--o{ Task : classifies
    Organization ||--o{ Task : owns
    User |o--o{ Task : requests
    Task ||--o{ TaskFile : has
    Task ||--o{ TaskStep : advances
    TaskStep ||--o{ TaskStepRun : retries
    TaskStepRun ||--o{ TaskStepRunAiUsage : consumes
    Task ||--o{ TaskResult : delivers
    TaskResult ||--o{ TaskResultSource : cites
    TaskResult ||--o{ TaskResultReview : checked
    TaskResultReview ||--o{ TaskResultReviewFinding : points
    TaskResult ||--o{ TaskResultRevisionRequest : receives
    TaskResult |o--o{ TaskResult : replaces
    Task ||--o{ OperatorConsultation : raises
    OperatorConsultation ||--o{ OperatorConsultationMessage : contains
    Task ||--o{ CustomerConsultation : asks
    OperatorConsultation |o--o| CustomerConsultation : becomes
    CustomerConsultation ||--o{ CustomerConsultationOption : offers
```

```mermaid
erDiagram
    ExternalService ||--o{ EmployeeExternalServiceAccount : hosts
    Employee ||--o{ EmployeeExternalServiceAccount : owns
    EmployeeExternalServiceAccount ||--o{ EmployeeExternalServiceAccountTarget : allows
    Employee ||--o{ EmployeeChat : joins
    Organization ||--o{ EmployeeChat : owns
    EmployeeChat ||--o{ EmployeeChatUser : includes
    User ||--o{ EmployeeChatUser : joins
    ExternalService ||--o{ UserExternalServiceAccount : hosts
    User ||--o{ UserExternalServiceAccount : owns
    EmployeeExternalServiceAccountTarget |o--o| EmployeeChat : mirrors
    EmployeeChat ||--o{ EmployeeChatMessage : contains
    EmployeeChatMessage |o--o| Task : starts
    CustomerConsultation |o--o{ EmployeeChatMessage : appears
    EmployeeChatMessage ||--o{ EmployeeChatMessageFile : has
```

#### 会社と人

- Tenant: 契約したお客様の会社。ほかの会社のデータは、どの画面からも見えない
- User: ログインする人。運営の SuperAdmin だけは会社に属さない
- Role: できることの束。Owner だけが初めからあり、ほかはお客様が作る
- PermissionScope: 「仕事の依頼」のような、まとまった 1 つの範囲
- RolePermissionScope: ロールへの範囲の割り当て 1 件
- UserRole: 人へのロールの割り当て 1 件。1 人が複数を持てる
- Organization: 部署やグループ会社。上下のつながりを持ち、種類は決めない
- UserOrganization: 人が働く部署と、そこでの役職。複数を持てる
- UserViewableOrganization: 働く部署とは別に、仕事を見られる部署
- UserInvitation: ログインする人への招待 1 件
- UserNotification: 人への知らせ 1 件。開くと読んだ印が付く。届ける先は User の知らせの受け方（画面の知らせとメール。初めは画面の知らせだけで、メールは本人が選んだときだけ届く。両方を外すことはできない）だけに従う

#### AI社員

- Occupation: 役割。月給と、できる仕事の種類を持つ。データ入力、翻訳、総務、営業事務、ECサイト運営、経理、給与計算、カスタマーサポート、ITサポート、情シスの 10 役割。オープン系エンジニアは採用の画面に出ない
- TaskType: 仕事の種類。使う道具と、合格とする検査を持つ。「不具合を直す」など
- Employee: AI社員 1 人。役割は 1 つ、仕事中の仕事も 1 つだけ。採用時の名前は役割の名前で、同じ会社でその名前が使われていれば空いている番号を 2 から付ける。写真はお客様が決める
- EmployeeContract: AI社員 1 人の月額の契約。始めた日、月給、終わる日
- EmployeeContractInvoice: 1 か月分の請求 1 件と、支払いの状態
- EmployeeInstruction: 担当する仕事と守ることの文。直すたびに版が増え、過去の時点の版も読める
- EmployeeOrganization: AI社員が仕事を受ける部署。その部署を見られる人にだけ、仕事と、チャンネルの会話が見える

#### 仕事

- Task: 頼まれた仕事 1 件。順番、状態、終わる見込みの時刻、どの部署の仕事かを持つ。成果、お客様への相談、資料は、この部署を見られる人にだけ見える
- TaskFile: 頼むときに付けた資料 1 つ
- TaskStep: 工程 1 つ。済んだか、行ったこと、終わる見込み
- TaskStepRun: 工程を行った 1 回。始まりと終わりの時刻、結果、失敗したときの記録。途中で止まった工程は、初めから行い直す
- TaskStepRunAiUsage: その 1 回で使った AI の名前、量、費用。運営だけが見る
- TaskResult: 届けた成果の 1 つの版。プルリクエスト、返信の文、資料のどれか。直すと新しい版になり、前の版も残る
- TaskResultSource: 成果のどの部分が、どの資料かコードを根拠にしたか
- TaskResultReview: 1 つの観点による検査 1 回。検査した AI かプログラムの名前と、合格か不合格
- TaskResultReviewFinding: 検査が見つけた問題 1 つと、その行
- TaskResultRevisionRequest: お客様が 1 つの行の範囲を選んで頼んだ直し 1 件。1 つの行に何件でも付けられ、直した版と結び付く
- OperatorConsultation: AI社員から運営への相談 1 件。お客様には見えない
- OperatorConsultationMessage: 運営への相談の中の発言 1 つ
- CustomerConsultation: お客様に決めていただく質問 1 件と、その答え。選択肢から選ぶか、文か声で答える
- CustomerConsultationOption: 質問の選択肢 1 つと、選ぶと起きること

#### チャットと外のサービス

- ExternalService: つなげる外のサービス。Slack、Google Chat、Microsoft Teams、GitHub など
- EmployeeExternalServiceAccount: お客様が AI社員のために作ったアカウント 1 つと、つながりの状態
- EmployeeExternalServiceAccountTarget: そのアカウントで使ってよいチャンネルかリポジトリ 1 つと、それを使う部署
- UserExternalServiceAccount: 仕事を頼む人が外のサービスで使うアカウント。本人が、当社の画面にログインした状態で 1 回つなぐ。メールアドレスが同じだけでは結び付けない
- EmployeeChat: AI社員との会話 1 本。どの部署の会話かを持つ。外のチャンネルか 1 対 1 の会話につながるものと、まだつないでいない画面だけのものがある。1 対 1 の会話は、読める人をそのユーザー 1 人に保つ
- EmployeeChatUser: 会話に入っている人
- EmployeeChatMessage: 発言 1 つ。画面で書いたか、どの外のサービスで書いたかを持つ
- EmployeeChatMessageFile: 発言に付いたファイル 1 つ

#### 土台の記録のモデル

```mermaid
erDiagram
    Tenant ||--o{ AuditLog : "記録する"
    Tenant ||--o{ FileImport : "取り込む"
    Tenant ||--o| Subscription : "契約する"
    SubscriptionPlan ||--o{ Subscription : "適用する"
    AuditLog }o--o| User : "操作した人"
    PasswordResetToken }o--|| User : "使う人"
    Session }o--|| User : "ログインする人"

    AuditLog {
        TEXT id
        TEXT tenant_id
        TEXT user_id
        TEXT action
        TEXT entity_type
        TEXT entity_id
        TEXT created_at
    }
    FileImport {
        TEXT id
        TEXT tenant_id
        TEXT kind
        TEXT file_name
        TEXT sha256
        TEXT status
        TEXT imported_at
    }
    Session {
        TEXT token_hash
        TEXT user_id
        TEXT expires_at
        TEXT created_at
    }
    PasswordResetToken {
        TEXT id
        TEXT user_id
        TEXT token_hash
        TEXT expires_at
        TEXT used_at
        TEXT created_at
    }
    TwoFactorCredential {
        TEXT user_id
        TEXT tenant_id
        TEXT sealed_secret
        TEXT enabled_at
        INTEGER last_used_time_step
        INTEGER failed_attempt_count
        TEXT locked_until
        TEXT created_at
    }
    TwoFactorRecoveryCode {
        TEXT user_id
        TEXT tenant_id
        TEXT code_hash
        TEXT used_at
    }
    TwoFactorLoginChallenge {
        TEXT token_hash
        TEXT user_id
        TEXT tenant_id
        TEXT expires_at
        TEXT consumed_at
        TEXT created_at
    }
    OperatorErrorNotification {
        TEXT fingerprint
        TEXT place
        TEXT error_name
        TEXT window_started_at
        INTEGER occurrences
        INTEGER previous_window_occurrences
        INTEGER unreported_occurrences
        TEXT unreported_first_at
        TEXT unreported_last_at
    }
    Subscription {
        TEXT tenant_id
        TEXT plan_code
        TEXT status
        TEXT current_period_start_at
        TEXT current_period_end_at
        TEXT contract_ended_at
        TEXT data_deleted_at
        INTEGER version
    }
    SubscriptionPlan {
        TEXT code
        INTEGER tax_included_price_jpy
        INTEGER user_limit
        INTEGER monthly_ai_draft_limit
    }
```

- AuditLog: 誰がどの対象に何をしたかを残す操作の記録
- FileImport: 会社が名簿や部署などのファイルを取り込んだ記録
- Session: ログイン状態を保つためのハッシュ化したセッション
- PasswordResetToken: パスワードを決め直すリンクの一時トークン
- TwoFactorCredential: 認証アプリの秘密を暗号化して保存する二要素認証の設定
- TwoFactorRecoveryCode: 二要素認証を完了するための一度だけ使えるハッシュ化済みコード
- TwoFactorLoginChallenge: パスワード確認後、二要素認証を完了するまでの短時間のログイン待ち
- OperatorErrorNotification: 同じ運営エラーをまとめて知らせるための集計
- Subscription: 会社の契約期間、状態、利用量の基準となる契約
- SubscriptionPlan: 契約の料金、人数上限、AI下書き上限のプラン

#### 仕事の状態

```mermaid
stateDiagram-v2
    [*] --> waiting: 頼む
    waiting --> working: AI社員が取る
    working --> waiting: 機械が止まった（列の先頭）
    working --> held: 続けられない理由がある
    held --> waiting: 理由がなくなる（列の先頭）
    working --> delivered: 検査に合格
    delivered --> waiting: 直しを頼む
    delivered --> completed: 受け取る
    waiting --> canceled: 取り消す
    working --> canceled: 取り消す
    held --> canceled: 取り消す
```

held の理由は 4 つで、画面にはその言葉で出します。

| 理由 | 続く条件 |
| --- | --- |
| 運営に相談中 | 進め方が決まる |
| お客様に相談中 | 選択肢が選ばれる |
| アカウントが切れた | つなぎ直す |
| 契約が止まった | 支払いか契約が戻る |

- 守ること 1: working の Task は、Employee 1 人につき 1 件まで。データベースの一意の制約で守る
- 守ること 2: 検査に合格していない TaskResult は、お客様の画面にもチャットにも出さない
- 守ること 3: SuperAdmin の User と、運営が全社に共通で決めるもの（Occupation、TaskType、PermissionScope、ExternalService）のほかは、すべての行が Tenant を持ち、ほかの会社の番号を指定しても「ない」と返す
- 守ること 4: 外のサービスの同じ発言は、2 回届いても EmployeeChatMessage は 1 つ、そこから始まる Task も 1 つ。AI社員自身の発言は、届いても何も始めない
- 守ること 5: 同じ相談に画面とチャットの両方で答えたら、先に届いた 1 つだけを採る
- 守ること 6: 同じ工程が 3 回失敗したら、続けずに運営に相談する
- 守ること 7: お客様のシステムを変えるのは、検査に合格した後の「届ける」工程だけ。同じ届け物を 2 回作らない番号を付ける
- 守ること 8: AI社員が外のサービスを使う道は 1 本だけで、そこで「使ってよい範囲」を毎回確かめる。AI には鍵を渡さない
