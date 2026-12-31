import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { OWNER_ROLE_NAME } from "../src/domain/entity/role.ts";
import { hashPassword } from "../src/domain/password.ts";

const password = process.env.SEED_PASSWORD ?? "";
const ownerEmail = (process.env.SEED_OWNER_EMAIL ?? "").trim().toLowerCase();
const superAdminEmail = (process.env.SEED_SUPER_ADMIN_EMAIL ?? "")
  .trim()
  .toLowerCase();
if (
  password.length < 8 ||
  !ownerEmail.includes("@") ||
  !superAdminEmail.includes("@")
) {
  console.error(
    "SEED_PASSWORD, SEED_OWNER_EMAIL and SEED_SUPER_ADMIN_EMAIL are required",
  );
  process.exit(1);
}

const TENANT_ID = "seed-tenant-demo-tenant";
const OWNER_ROLE_ID = "seed-role-owner";
const quote = (value: string | null): string =>
  value === null ? "NULL" : `'${value.replaceAll("'", "''")}'`;
const now = new Date().toISOString();
const minutesFromNow = (minutes: number): string =>
  new Date(Date.now() + minutes * 60_000).toISOString();

const users = [
  {
    id: "seed-user-superadmin",
    tenantId: null,
    email: superAdminEmail,
    name: "高橋健一",
    superAdmin: 1,
  },
  {
    id: "seed-user-yamada",
    tenantId: TENANT_ID,
    email: ownerEmail,
    name: "高橋健一",
    superAdmin: 0,
  },
];

const statements = [
  `INSERT OR IGNORE INTO occupations (id,name,monthly_salary_yen,created_at) VALUES ('seed-engineer','オープン系エンジニア',140000,'${now}')`,
  `INSERT OR IGNORE INTO occupations (id,name,monthly_salary_yen,created_at) VALUES ('seed-support','カスタマーサポート',90000,'${now}')`,
  `INSERT INTO tenants (id, name, status, created_at) VALUES (${quote(TENANT_ID)}, '星川工房株式会社', 'active', ${quote(now)}) ON CONFLICT DO NOTHING`,
  `INSERT INTO roles (id, tenant_id, name, fixed, created_at) VALUES (${quote(OWNER_ROLE_ID)}, ${quote(TENANT_ID)}, ${quote(OWNER_ROLE_NAME)}, 1, ${quote(now)}) ON CONFLICT DO NOTHING`,
  `INSERT OR IGNORE INTO organizations (id, tenant_id, name, code, parent_organization_id, created_at) VALUES ('seed-development', ${quote(TENANT_ID)}, '開発部', 'development', NULL, ${quote(now)}), ('seed-support-department', ${quote(TENANT_ID)}, 'サポート部', 'support', NULL, ${quote(now)})`,
  `INSERT OR IGNORE INTO role_permission_scopes (id, tenant_id, role_id, permission_code) SELECT 'seed-owner-scope-' || code, ${quote(TENANT_ID)}, ${quote(OWNER_ROLE_ID)}, code FROM permission_scopes`,
  `INSERT OR IGNORE INTO occupation_employee_costs (occupation_id,monthly_pay_yen,bonus_yen,social_insurance_yen,welfare_yen,seat_and_tools_yen,recruiting_yen,monthly_work_hours) VALUES ('seed-engineer',210000,45000,42000,18000,36000,27000,171), ('seed-support',329200,61475,60519,18000,98505,45579,164)`,
  `INSERT OR IGNORE INTO task_types (id, occupation_id, name, created_at) VALUES ('seed-task-fix', 'seed-engineer', '不具合を直す', ${quote(now)}), ('seed-task-test', 'seed-engineer', '検査を足す', ${quote(now)}), ('seed-task-upgrade', 'seed-engineer', '部品の版を上げる', ${quote(now)}), ('seed-task-feature', 'seed-engineer', '小さい機能を足す', ${quote(now)}), ('seed-task-support', 'seed-support', '使い方の問い合わせに答える', ${quote(now)})`,
];
for (const user of users) {
  const hash = await hashPassword(password);
  statements.push(
    `INSERT INTO users (id, tenant_id, email, name, password_hash, status, is_super_admin, created_at) VALUES (${quote(user.id)}, ${quote(user.tenantId)}, ${quote(user.email)}, ${quote(user.name)}, ${quote(hash)}, 'active', ${user.superAdmin}, ${quote(now)}) ON CONFLICT DO NOTHING`,
  );
}
statements.push(
  `INSERT INTO user_roles (id, tenant_id, user_id, role_id, assigned_at) VALUES ('seed-user-role-owner', ${quote(TENANT_ID)}, 'seed-user-yamada', ${quote(OWNER_ROLE_ID)}, ${quote(now)}) ON CONFLICT DO NOTHING`,
);
for (const employee of [
  ["seed-employee-1", "seed-engineer", "AI社員 1", "seed-development"],
  ["seed-employee-2", "seed-support", "AI社員 2", "seed-support-department"],
] as const) {
  statements.push(
    `INSERT OR IGNORE INTO employees (id, tenant_id, occupation_id, name, created_at) VALUES ('${employee[0]}', ${quote(TENANT_ID)}, '${employee[1]}', '${employee[2]}', ${quote(now)})`,
    `INSERT OR IGNORE INTO employee_contracts (id, tenant_id, employee_id, monthly_salary_yen, started_at) VALUES ('${employee[0]}-contract', ${quote(TENANT_ID)}, '${employee[0]}', CASE WHEN '${employee[1]}' = 'seed-engineer' THEN 140000 ELSE 90000 END, ${quote(now)})`,
    `INSERT OR IGNORE INTO employee_organizations (id, tenant_id, employee_id, organization_id) VALUES ('${employee[0]}-organization', ${quote(TENANT_ID)}, '${employee[0]}', '${employee[3]}')`,
  );
}
statements.push(
  `INSERT OR IGNORE INTO employee_external_service_accounts (id, tenant_id, employee_id, external_service_id, status, external_user_id, display_name, connected_at, created_at) VALUES ('seed-slack-account', ${quote(TENANT_ID)}, 'seed-employee-1', 'slack', 'connected', 'UAI-seed', 'AI社員 1', ${quote(now)}, ${quote(now)})`,
  `INSERT OR IGNORE INTO user_external_service_accounts (id, tenant_id, user_id, external_service_id, status, external_user_id, linked_at) VALUES ('seed-user-slack', ${quote(TENANT_ID)}, 'seed-user-owner', 'slack', 'connected', 'U1-seed', ${quote(now)})`,
  `INSERT OR IGNORE INTO employee_external_service_account_targets (id, tenant_id, account_id, target, external_channel_name, organization_id, created_at) VALUES ('seed-slack-target', ${quote(TENANT_ID)}, 'seed-slack-account', 'C-seed-general', 'general', 'seed-development', ${quote(now)})`,
  `INSERT OR IGNORE INTO employee_chats (id, tenant_id, employee_id, organization_id, title, external_channel_id, direct_user_id, created_at) VALUES ('seed-channel-chat', ${quote(TENANT_ID)}, 'seed-employee-1', 'seed-development', 'general', 'C-seed-general', NULL, ${quote(now)}), ('seed-direct-chat', ${quote(TENANT_ID)}, 'seed-employee-1', 'seed-development', '1 対 1', NULL, 'seed-user-owner', ${quote(now)})`,
  `INSERT OR IGNORE INTO employee_chat_messages (id, tenant_id, employee_chat_id, sender_kind, sender_user_id, body, created_at) VALUES ('seed-channel-message-1', ${quote(TENANT_ID)}, 'seed-channel-chat', 'employee', NULL, '星川工房株式会社の仕事を確認しました', ${quote(now)}), ('seed-direct-message-1', ${quote(TENANT_ID)}, 'seed-direct-chat', 'user', 'seed-user-owner', '星川工房株式会社の仕事を相談します', ${quote(now)}), ('seed-direct-message-2', ${quote(TENANT_ID)}, 'seed-direct-chat', 'employee', NULL, '星川工房株式会社の進め方を確認しました', ${quote(now)})`,
);

for (const task of [
  {
    id: "seed-task-1",
    employee: "seed-employee-1",
    organization: "seed-development",
    title: "一覧の並び順が逆になる不具合を直す",
    body: "仕事の一覧が古い順に表示されます。新しい順になるように原因を直してください。",
    status: "working",
    heldReason: null,
    position: 1,
    estimatedMinutes: 180,
    estimatedFinishAt: minutesFromNow(120),
    startedAt: minutesFromNow(-60),
  },
  {
    id: "seed-task-2",
    employee: "seed-employee-1",
    organization: "seed-development",
    title: "CSV の取り込みに件数を表示する",
    body: "取り込みの完了時に、取り込んだ件数を表示してください。",
    status: "waiting",
    heldReason: null,
    position: 2,
    estimatedMinutes: 90,
    estimatedFinishAt: minutesFromNow(210),
    startedAt: null,
  },
  {
    id: "seed-task-3",
    employee: "seed-employee-1",
    organization: "seed-development",
    title: "通知の未読の数を画面の上に表示する",
    body: "未読の通知の数をベルの印に表示してください。",
    status: "waiting",
    heldReason: null,
    position: 3,
    estimatedMinutes: 60,
    estimatedFinishAt: minutesFromNow(270),
    startedAt: null,
  },
  {
    id: "seed-task-4",
    employee: "seed-employee-1",
    organization: "seed-development",
    title: "部署の一覧の検査を足す",
    body: "部署の一覧の表示と並び順を確かめる検査を足してください。",
    status: "held",
    heldReason: "customer_consultation",
    position: 4,
    estimatedMinutes: 360,
    estimatedFinishAt: null,
    startedAt: minutesFromNow(-240),
  },
  {
    id: "seed-task-5",
    employee: "seed-employee-2",
    organization: "seed-support-department",
    title: "パスワードの再設定の問い合わせに返信する",
    body: "再設定の手順を案内する返信の文面を作ってください。",
    status: "delivered",
    heldReason: null,
    position: 1,
    estimatedMinutes: 30,
    estimatedFinishAt: null,
    startedAt: minutesFromNow(-120),
  },
]) {
  statements.push(
    `INSERT OR IGNORE INTO tasks (id, tenant_id, employee_id, organization_id, title, body, status, held_reason, position, created_at, estimated_minutes, estimated_finish_at, started_at) VALUES (${quote(task.id)}, ${quote(TENANT_ID)}, ${quote(task.employee)}, ${quote(task.organization)}, ${quote(task.title)}, ${quote(task.body)}, ${quote(task.status)}, ${quote(task.heldReason)}, ${task.position}, ${quote(minutesFromNow(-300))}, ${task.estimatedMinutes}, ${quote(task.estimatedFinishAt)}, ${quote(task.startedAt)})`,
  );
}
statements.push(
  `INSERT OR IGNORE INTO customer_consultations (id, tenant_id, task_id, question, created_at) VALUES ('seed-consult-1', ${quote(TENANT_ID)}, 'seed-task-4', '部署の一覧の検査は、どこまで確かめますか。下の階層の並び順まで確かめると、終わるのが1日延びます。', ${quote(minutesFromNow(-60))})`,
  `INSERT OR IGNORE INTO customer_consultation_options (id, tenant_id, customer_consultation_id, label, effect) VALUES ('seed-option-1', ${quote(TENANT_ID)}, 'seed-consult-1', '表示の確認だけにする', '今日中に終わります'), ('seed-option-2', ${quote(TENANT_ID)}, 'seed-consult-1', '下の階層の並び順まで確かめる', '明日の午前に終わります')`,
);

statements.push(
  `INSERT OR IGNORE INTO customer_consultations (id, tenant_id, task_id, question, created_at, answer_kind, answer_text, answered_at) VALUES ('seed-consult-2', ${quote(TENANT_ID)}, 'seed-task-1', '一覧の並び順は、頼んだ日時の新しい順にそろえてよいですか。', ${quote(minutesFromNow(-50))}, 'text', '新しい順にそろえてください', ${quote(minutesFromNow(-35))})`,
);

for (const [id, task, position, instruction] of [
  ["seed-step-1", "seed-task-1", 1, "不具合を再現して原因を調べる"],
  ["seed-step-2", "seed-task-1", 2, "並び順を直して検査を足す"],
  ["seed-step-3", "seed-task-1", 3, "画面で確かめて成果を届ける"],
  ["seed-step-4", "seed-task-5", 1, "再設定の画面の手順を確かめる"],
  ["seed-step-5", "seed-task-5", 2, "返信の文面を書いて検査する"],
] as const) {
  statements.push(
    `INSERT OR IGNORE INTO task_steps (id, tenant_id, task_id, position, status, instruction) VALUES ('${id}', ${quote(TENANT_ID)}, '${task}', ${position}, 'waiting', ${quote(instruction)})`,
  );
}
for (const [id, step, startedAt, endedAt, result] of [
  ["seed-run-1", "seed-step-1", -60, -30, "passed"],
  ["seed-run-2", "seed-step-2", -30, null, null],
  ["seed-run-4", "seed-step-4", -120, -100, "passed"],
  ["seed-run-5", "seed-step-5", -100, -40, "passed"],
] as const) {
  statements.push(
    `INSERT OR IGNORE INTO task_step_runs (id, tenant_id, task_step_id, started_at, ended_at, result) VALUES ('${id}', ${quote(TENANT_ID)}, '${step}', ${quote(minutesFromNow(startedAt))}, ${quote(endedAt === null ? null : minutesFromNow(endedAt))}, ${quote(result)})`,
  );
}

const resultBody = [
  "お問い合わせありがとうございます。",
  "パスワードの再設定は、ログイン画面の「パスワードの再設定」から行えます。",
  "登録したメールアドレスを入力すると、再設定の案内が届きます。",
  "案内の URL を開き、8 文字以上の新しいパスワードを設定してください。",
  "案内の URL の期限は 1 時間です。",
].join("\n");
statements.push(
  `INSERT OR IGNORE INTO task_results (id, tenant_id, task_id, version, body, status, created_at) VALUES ('seed-result-1', ${quote(TENANT_ID)}, 'seed-task-5', 1, ${quote(resultBody)}, 'delivered', ${quote(minutesFromNow(-40))})`,
  `INSERT OR IGNORE INTO task_result_sources (id, tenant_id, task_result_id, source) VALUES ('seed-source-1', ${quote(TENANT_ID)}, 'seed-result-1', 'ログイン画面の「パスワードの再設定」'), ('seed-source-2', ${quote(TENANT_ID)}, 'seed-result-1', '再設定の案内の URL の期限は 1 時間（パスワードの再設定の処理）')`,
  `INSERT OR IGNORE INTO task_result_reviews (id, tenant_id, task_result_id, reviewer, status) VALUES ('seed-review-1', ${quote(TENANT_ID)}, 'seed-result-1', '手順の確認', 'passed'), ('seed-review-2', ${quote(TENANT_ID)}, 'seed-result-1', '文面の確認', 'passed')`,
);

statements.push(
  `INSERT OR IGNORE INTO employee_chats (id, tenant_id, employee_id, organization_id, title, created_at) VALUES ('seed-chat-1', ${quote(TENANT_ID)}, 'seed-employee-2', 'seed-support-department', 'パスワードの問い合わせ', ${quote(minutesFromNow(-310))})`,
  `INSERT OR IGNORE INTO employee_chat_messages (id, tenant_id, employee_chat_id, sender_user_id, body, created_at) VALUES ('seed-message-1', ${quote(TENANT_ID)}, 'seed-chat-1', 'seed-user-yamada', 'パスワードを忘れた場合の問い合わせへの返信を作ってください。', ${quote(minutesFromNow(-305))})`,
  `INSERT OR IGNORE INTO employee_chat_messages (id, tenant_id, employee_chat_id, sender_user_id, body, created_at) VALUES ('seed-message-2', ${quote(TENANT_ID)}, 'seed-chat-1', NULL, '承知しました。再設定の画面の手順を確かめて、返信の文面を作ります。', ${quote(minutesFromNow(-304))})`,
  `UPDATE tasks SET source_chat_message_id = 'seed-message-1' WHERE id = 'seed-task-5' AND tenant_id = ${quote(TENANT_ID)}`,
);

const directory = mkdtempSync(join(tmpdir(), "mvp-ai-employee-seed-"));
const file = join(directory, "seed.sql");
try {
  writeFileSync(file, `${statements.join(";\n")};\n`, { mode: 0o600 });
  execFileSync(
    "npx",
    ["wrangler", "d1", "execute", "DB", "--local", "--file", file],
    { stdio: "inherit" },
  );
} finally {
  rmSync(directory, { recursive: true, force: true });
}
