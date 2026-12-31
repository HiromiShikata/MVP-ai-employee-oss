import type {
  Actor,
  Organization,
  PermissionScope,
  Role,
  TaskListItem,
  UserNotification,
  UserSummary,
} from "../../domain/types";

export const storyPermissionScopes: PermissionScope[] = [
  { code: "task_view", name: "仕事の閲覧" },
  { code: "task_request", name: "仕事の依頼" },
  { code: "employee_management", name: "AI社員の管理" },
  { code: "employment_contract_management", name: "採用と契約" },
  { code: "organization_management", name: "部署の管理" },
  { code: "user_role_management", name: "ユーザーとロールの管理" },
  { code: "tenant_settings", name: "テナント設定の管理" },
];

export const storyRoles: Role[] = [
  {
    id: "owner",
    name: "Owner",
    fixed: 1,
    permissionCodes: [],
  },
];

export const storyOrganization: Organization = {
  id: "dev",
  tenantId: "tenant",
  parentOrganizationId: null,
  name: "開発事業部",
  code: "DEV",
};

export const storyOrganizations: Organization[] = [storyOrganization];

export const storyMember: UserSummary = {
  id: "sato",
  name: "伊藤彩",
  email: "aya.ito@example.test",
  status: "active",
  roles: [],
  organizations: [{ id: "dev", name: "開発事業部", isPrimary: true }],
  viewableOrganizations: [],
};

export const storyUsers: UserSummary[] = [
  {
    id: "yamada",
    name: "高橋健一",
    email: "kenichi.takahashi@example.test",
    status: "active",
    roles: [{ id: "owner", name: "Owner" }],
    organizations: [],
    viewableOrganizations: [],
  },
  storyMember,
];

export const storyOwner: Actor = {
  id: "yamada",
  name: "高橋健一",
  email: "kenichi.takahashi@example.test",
  tenantId: "demo-tenant",
  tenantName: "星川工房株式会社",
  isSuperAdmin: false,
  isOwner: true,
  permissions: [],
};

export const storyNotifications: UserNotification[] = [
  {
    id: "accepted",
    message: "伊藤彩 さんが招待を受け付けました",
    readAt: null,
    createdAt: "2026-12-26T01:00:00.000Z",
  },
];

export const storyTasks: TaskListItem[] = [
  {
    id: "task-1",
    tenantId: "demo-tenant",
    employeeId: "employee-1",
    organizationId: "dev",
    taskTypeId: null,
    title: "一覧の並び順が逆になる不具合を直す",
    body: "新しい順の一覧が古い順で表示されます。原因を直してください。",
    status: "working",
    heldReason: null,
    operatorGuided: false,
    position: 1,
    sourceEmployeeChatMessageId: null,
    createdAt: "2026-12-30T01:00:00.000Z",
    employeeName: "AI社員 1",
    occupationName: "オープン系エンジニア",
    employeePhotoKey: null,
    organizationName: "開発事業部",
    estimatedMinutes: 185,
    estimatedFinishAt: "2026-12-30T06:05:00.000Z",
    startedAt: "2026-12-30T03:00:00.000Z",
    openCustomerConsultationId: null,
  },
  {
    id: "task-2",
    tenantId: "demo-tenant",
    employeeId: "employee-1",
    organizationId: "dev",
    taskTypeId: null,
    title: "取り込んだ CSV の件数を画面に表示する",
    body: "取り込みの完了時に件数を表示してください。",
    status: "waiting",
    heldReason: null,
    operatorGuided: false,
    position: 2,
    sourceEmployeeChatMessageId: null,
    createdAt: "2026-12-30T01:00:00.000Z",
    employeeName: "AI社員 1",
    occupationName: "オープン系エンジニア",
    employeePhotoKey: null,
    organizationName: "開発事業部",
    estimatedMinutes: 115,
    estimatedFinishAt: "2026-12-30T08:00:00.000Z",
    startedAt: null,
    openCustomerConsultationId: null,
  },
  {
    id: "task-3",
    tenantId: "demo-tenant",
    employeeId: "employee-1",
    organizationId: "dev",
    taskTypeId: null,
    title: "部署の一覧の検査を足す",
    body: "部署の一覧の表示を検査してください。",
    status: "held",
    heldReason: "customer_consultation",
    operatorGuided: false,
    position: 3,
    sourceEmployeeChatMessageId: null,
    createdAt: "2026-12-30T01:00:00.000Z",
    employeeName: "AI社員 1",
    occupationName: "オープン系エンジニア",
    employeePhotoKey: null,
    organizationName: "開発事業部",
    estimatedMinutes: null,
    estimatedFinishAt: null,
    startedAt: null,
    openCustomerConsultationId: "consult-1",
  },
  {
    id: "task-4",
    tenantId: "demo-tenant",
    employeeId: "employee-2",
    organizationId: "dev",
    taskTypeId: null,
    title: "問い合わせの返信の文面を整える",
    body: "返信の文面を整えてください。",
    status: "delivered",
    heldReason: null,
    operatorGuided: false,
    position: 1,
    sourceEmployeeChatMessageId: null,
    createdAt: "2026-12-30T01:00:00.000Z",
    employeeName: "AI社員 2",
    occupationName: "カスタマーサポート",
    employeePhotoKey: null,
    organizationName: "サポート部",
    estimatedMinutes: null,
    estimatedFinishAt: null,
    startedAt: null,
    openCustomerConsultationId: null,
  },
];
