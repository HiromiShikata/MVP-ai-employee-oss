import type {
  EmployeeCard,
  EmployeeDetail,
  EmployeeHireOffers,
  EmployeeInstructionView,
  EmployeeOverview,
  TimelineSegment,
} from "../../domain/types";

const segment = (
  startedAt: string,
  endedAt: string,
  kind: TimelineSegment["kind"],
  taskId: string | null,
): TimelineSegment => ({
  taskId,
  kind,
  startedAt,
  endedAt,
  minutes: (Date.parse(endedAt) - Date.parse(startedAt)) / 60000,
});

const storyTimeline = [
  segment(
    "2026-12-29T01:36:00.000Z",
    "2026-12-29T09:00:00.000Z",
    "done",
    "task-1",
  ),
  segment("2026-12-29T09:00:00.000Z", "2026-12-29T13:00:00.000Z", "idle", null),
  segment(
    "2026-12-29T13:00:00.000Z",
    "2026-12-29T23:00:00.000Z",
    "consulting",
    "task-2",
  ),
  segment(
    "2026-12-29T23:00:00.000Z",
    "2026-12-30T01:36:00.000Z",
    "working",
    "task-3",
  ),
];

export const storyEngineer: EmployeeCard = {
  id: "employee-1",
  name: "オープン系エンジニア 1",
  departments: [{ id: "organization-1", name: "製造" }],
  occupationName: "オープン系エンジニア",
  photoKey: null,
  state: "working",
  currentTask: {
    id: "task-3",
    title: "仕事の一覧に部署と終わる見込みを表示する",
    estimatedFinishAt: "2026-12-30T03:00:00.000Z",
    startedAt: "2026-12-29T23:00:00.000Z",
  },
  waitingCount: 3,
  consultingCount: 1,
  idleSince: null,
};

const storySupport: EmployeeCard = {
  id: "employee-2",
  name: "カスタマーサポート 1",
  departments: [{ id: "organization-1", name: "製造" }],
  occupationName: "カスタマーサポート",
  photoKey: null,
  state: "idle",
  currentTask: null,
  waitingCount: 0,
  consultingCount: 0,
  idleSince: "2026-12-30T01:05:00.000Z",
};

export const storyOverview: EmployeeOverview = {
  items: [storyEngineer, storySupport],
  timeline: [storyEngineer, storySupport].map((employee) => ({
    employeeId: employee.id,
    name: employee.name,
    segments: storyTimeline,
  })),
};

export const storyDetail: EmployeeDetail = {
  employee: storyEngineer,
  currentSteps: [
    { position: 1, status: "done", instruction: "画面の案と今の画面を比べる" },
    { position: 2, status: "waiting", instruction: "部署の列を足して検査する" },
  ],
  timeline: storyTimeline,
  waiting: [
    { id: "task-4", title: "招待のメールの件名を直す", position: 1 },
    { id: "task-5", title: "ロールの画面の余白をそろえる", position: 2 },
  ],
  consulting: [
    {
      id: "task-6",
      title: "操作の記録を残す期間を決める",
      heldReason: "customer_consultation",
    },
  ],
  finished: [
    {
      id: "task-1",
      title: "ログインの画面の表示崩れを直す",
      finishedAt: "2026-12-29T09:00:00.000Z",
    },
  ],
};

export const storyOffers: EmployeeHireOffers = {
  occupations: [
    {
      id: "engineer",
      name: "オープン系エンジニア",
      monthlySalaryYen: 120000,
      employeeCost: {
        monthlyPayYen: 322800,
        bonusYen: 78517,
        socialInsuranceYen: 63162,
        welfareYen: 24750,
        seatAndToolsYen: 99949,
        recruitingYen: 46820,
        monthlyWorkHours: 171,
      },
      taskTypes: [
        {
          id: "engineer-task-type-1",
          name: "製品を開発する",
          checks: ["検査を先に足す", "検査を通す"],
        },
      ],
    },
    {
      id: "support",
      name: "カスタマーサポート",
      monthlySalaryYen: 80000,
      employeeCost: {
        monthlyPayYen: 329200,
        bonusYen: 61475,
        socialInsuranceYen: 60519,
        welfareYen: 24750,
        seatAndToolsYen: 98505,
        recruitingYen: 45579,
        monthlyWorkHours: 164,
      },
      taskTypes: [
        {
          id: "support-task-type-1",
          name: "問い合わせに答える",
          checks: ["回答内容を確認する"],
        },
      ],
    },
  ],
  organizations: [{ id: "development", name: "開発部" }],
};

export const storyInstruction: EmployeeInstructionView = {
  employee: {
    id: "employee-1",
    name: "オープン系エンジニア 1",
    photoKey: null,
  },
  versions: [
    {
      id: "instruction-2",
      version: 2,
      body: "当社の製品の不具合を直す。\n直す前に落ちる検査を先に足す。",
      createdAt: "2026-12-30T00:00:00.000Z",
    },
    {
      id: "instruction-1",
      version: 1,
      body: "当社の製品の不具合を直す。",
      createdAt: "2026-12-29T00:00:00.000Z",
    },
  ],
};
