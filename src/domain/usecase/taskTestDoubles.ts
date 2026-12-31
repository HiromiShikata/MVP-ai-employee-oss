import type {
  CustomerConsultation,
  CustomerConsultationAnswer,
} from "../entity/customerConsultation";
import type { CustomerConsultationOption } from "../entity/customerConsultationOption";
import type { Employee } from "../entity/employee";
import type { EmployeeContract } from "../entity/employeeContract";
import type { Organization } from "../entity/organization";
import type { Task, TaskSchedule, TaskStatus } from "../entity/task";
import type { CustomerConsultationRepository } from "./adapter-interface/repository/customerConsultationRepository";
import type { EmployeeRepository } from "./adapter-interface/repository/employeeRepository";
import type { EmployeeRosterRepository } from "./adapter-interface/repository/employeeRosterRepository";
import type { TaskRepository } from "./adapter-interface/repository/taskRepository";
import type { TaskDependencies } from "./taskDependencies";

export type TaskTestState = {
  tasks: Task[];
  consultations: CustomerConsultation[];
  options: CustomerConsultationOption[];
  employees: Employee[];
  employeeContracts: Record<string, EmployeeContract>;
  /** employeeId → organization ids where the employee takes work */
  servedOrganizations: Record<string, string[]>;
  /** occupationId → task type ids */
  occupationTaskTypes: Record<string, string[]>;
  organizations: Organization[];
  /** userId → organization ids */
  workingOrganizations: Record<string, string[]>;
  viewableOrganizations: Record<string, string[]>;
  taskTypeStandardMinutes: Record<string, number | null>;
  scheduleSaves: Array<
    Array<{
      taskId: string;
      estimatedMinutes: number | null;
      estimatedFinishAt: string | null;
    }>
  >;
};

export function taskTestStateCreate(): TaskTestState {
  return {
    tasks: [],
    consultations: [],
    options: [],
    employees: [],
    employeeContracts: {},
    servedOrganizations: {},
    occupationTaskTypes: {},
    organizations: [],
    workingOrganizations: {},
    viewableOrganizations: {},
    taskTypeStandardMinutes: {},
    scheduleSaves: [],
  };
}

type TaskTestOptions = {
  beforeTaskUpdate?: (task: Task, expectedStatus: TaskStatus) => void;
};

function taskRepositoryOf(
  state: TaskTestState,
  options: TaskTestOptions,
): TaskRepository {
  const repository: TaskRepository = {
    async findById(tenantId, id) {
      return (
        state.tasks.find((t) => t.tenantId === tenantId && t.id === id) ?? null
      );
    },
    async findBySourceChatMessageId(tenantId, sourceId) {
      return (
        state.tasks.find(
          (t) =>
            t.tenantId === tenantId &&
            t.sourceEmployeeChatMessageId === sourceId,
        ) ?? null
      );
    },
    async list(query) {
      const matched = state.tasks.filter(
        (t) =>
          t.tenantId === query.tenantId &&
          (query.organizationIds === null ||
            query.organizationIds.includes(t.organizationId)),
      );
      return {
        items: matched.slice(query.offset, query.offset + query.limit),
        total: matched.length,
      };
    },
    async maximumOpenPosition(tenantId, employeeId) {
      const open = state.tasks.filter(
        (t) =>
          t.tenantId === tenantId &&
          t.employeeId === employeeId &&
          ["waiting", "working", "held"].includes(t.status),
      );
      return open.length === 0
        ? null
        : Math.max(...open.map((t) => t.position));
    },
    async minimumWaitingPosition(tenantId, employeeId) {
      const waiting = state.tasks.filter(
        (t) =>
          t.tenantId === tenantId &&
          t.employeeId === employeeId &&
          t.status === "waiting",
      );
      return waiting.length === 0
        ? null
        : Math.min(...waiting.map((t) => t.position));
    },
    async openQueue(tenantId, employeeId) {
      return state.tasks
        .filter(
          (task) =>
            task.tenantId === tenantId &&
            task.employeeId === employeeId &&
            ["waiting", "working", "held"].includes(task.status),
        )
        .sort((left, right) => left.position - right.position) as (Task &
        TaskSchedule)[];
    },
    async saveSchedules(tenantId, schedules) {
      state.scheduleSaves.push(schedules);
      for (const schedule of schedules) {
        const task = state.tasks.find(
          (candidate) =>
            candidate.tenantId === tenantId && candidate.id === schedule.taskId,
        );
        if (task) Object.assign(task, schedule);
      }
    },
    async taskTypeStandardMinutes(taskTypeId) {
      return state.taskTypeStandardMinutes[taskTypeId] ?? null;
    },
    async create(task) {
      const existing = task.sourceEmployeeChatMessageId
        ? state.tasks.find(
            (t) =>
              t.tenantId === task.tenantId &&
              t.sourceEmployeeChatMessageId ===
                task.sourceEmployeeChatMessageId,
          )
        : undefined;
      if (existing) return existing;
      state.tasks.push(task);
      return task;
    },
    async update(task, expectedStatus?: TaskStatus) {
      const index = state.tasks.findIndex(
        (t) => t.tenantId === task.tenantId && t.id === task.id,
      );
      if (index < 0) throw new Error("task not found");
      if (expectedStatus !== undefined) {
        options.beforeTaskUpdate?.(task, expectedStatus);
        if (state.tasks[index]?.status !== expectedStatus) return false;
      }
      state.tasks[index] = task;
      return true;
    },
  };
  return repository as TaskRepository;
}

function customerConsultationRepositoryOf(
  state: TaskTestState,
): CustomerConsultationRepository {
  return {
    async findById(tenantId, id) {
      const consultation = state.consultations.find(
        (c) => c.tenantId === tenantId && c.id === id,
      );
      if (!consultation) return null;
      return {
        consultation,
        options: state.options.filter((o) => o.customerConsultationId === id),
      };
    },
    async recordAnswerIfUnanswered(
      tenantId,
      id,
      answer: CustomerConsultationAnswer,
    ) {
      const consultation = state.consultations.find(
        (c) => c.tenantId === tenantId && c.id === id,
      );
      if (!consultation || consultation.answer !== null) return false;
      consultation.answer = answer;
      return true;
    },
    async countOpen({ tenantId, organizationIds }) {
      const visibleTaskIds = new Set(
        state.tasks
          .filter(
            (task) =>
              task.tenantId === tenantId &&
              (organizationIds === null ||
                organizationIds.includes(task.organizationId)) &&
              task.status !== "canceled",
          )
          .map((task) => task.id),
      );
      return state.consultations.filter(
        (consultation) =>
          consultation.tenantId === tenantId &&
          consultation.answer === null &&
          visibleTaskIds.has(consultation.taskId),
      ).length;
    },
  };
}

function employeeRepositoryOf(state: TaskTestState): EmployeeRepository {
  return {
    async occupationTaskTypeIds(occupationId) {
      return state.occupationTaskTypes[occupationId] ?? [];
    },
  };
}

function employeeRosterRepositoryOf(
  state: TaskTestState,
): Pick<EmployeeRosterRepository, "findEntry"> {
  return {
    async findEntry(tenantId, employeeId) {
      const employee = state.employees.find(
        (candidate) =>
          candidate.tenantId === tenantId && candidate.id === employeeId,
      );
      if (!employee) return null;
      return {
        employee,
        contract:
          state.employeeContracts[employee.id] ??
          ({
            id: `contract-${employee.id}`,
            tenantId: employee.tenantId,
            employeeId: employee.id,
            monthlySalaryYen: 0,
            startedAt: employee.createdAt,
            endedAt: null,
          } satisfies EmployeeContract),
        organizationIds: state.servedOrganizations[employee.id] ?? [],
      };
    },
  };
}

export function taskTestDependenciesCreate(
  state: TaskTestState,
  options: { now: Date; ids?: string[] } & TaskTestOptions,
): TaskDependencies {
  const ids = [...(options.ids ?? [])];
  let counter = 0;
  const dependencies = {
    tasks: taskRepositoryOf(state, options),
    customerConsultations: customerConsultationRepositoryOf(state),
    employees: employeeRepositoryOf(state),
    employeeRoster: employeeRosterRepositoryOf(state),
    users: {
      async organizationIds(userId: string) {
        return state.workingOrganizations[userId] ?? [];
      },
      async viewableOrganizationIds(userId: string) {
        return state.viewableOrganizations[userId] ?? [];
      },
    },
    organizations: {
      async list(tenantId: string) {
        return state.organizations.filter((o) => o.tenantId === tenantId);
      },
    },
    now: () => options.now,
    newId: () => ids.shift() ?? `generated-${++counter}`,
  };
  return dependencies as TaskDependencies;
}
