export type EmployeeState =
  "working" | "consulting" | "held" | "idle" | "retired";

export type TimelineSegment = {
  taskId: string | null;
  kind: "done" | "working" | "consulting" | "idle";
  startedAt: string;
  endedAt: string;
  minutes: number;
};

export type EmployeeCard = {
  id: string;
  name: string;
  occupationName: string;
  photoKey: string | null;
  departments: { id: string; name: string }[];
  state: EmployeeState;
  currentTask: {
    id: string;
    title: string;
    estimatedFinishAt: string | null;
    startedAt: string | null;
  } | null;
  waitingCount: number;
  consultingCount: number;
  idleSince: string | null;
};

export type EmployeeOverview = {
  items: EmployeeCard[];
  timeline: {
    employeeId: string;
    name: string;
    segments: TimelineSegment[];
  }[];
};

export type EmployeeDetail = {
  employee: EmployeeCard;
  currentSteps: { position: number; status: string; instruction: string }[];
  timeline: TimelineSegment[];
  waiting: { id: string; title: string; position: number }[];
  consulting: { id: string; title: string; heldReason: string | null }[];
  finished: { id: string; title: string; finishedAt: string | null }[];
};

export type OccupationOffer = {
  id: string;
  name: string;
  monthlySalaryYen: number;
  employeeCost: {
    monthlyPayYen: number;
    bonusYen: number;
    socialInsuranceYen: number;
    welfareYen: number;
    seatAndToolsYen: number;
    recruitingYen: number;
    monthlyWorkHours: number;
  } | null;
  taskTypes: { id: string; name: string; checks: string[] }[];
};

export type EmployeeHireOffers = {
  occupations: OccupationOffer[];
  organizations: { id: string; name: string }[];
};

export type EmployeeHireInput = {
  occupationId: string;
  count: number;
  organizationId: string;
};

export type EmployeeInstructionView = {
  employee: { id: string; name: string; photoKey: string | null };
  versions: { id: string; version: number; body: string; createdAt: string }[];
};
