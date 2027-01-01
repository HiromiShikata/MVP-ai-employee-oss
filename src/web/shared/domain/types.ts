import type {
  Task,
  TaskAssignment,
  TaskSchedule,
} from "../../../domain/entity/task";

export type { Actor } from "../../../domain/entity/actor";
export type { Organization } from "../../../domain/entity/organization";
export type {
  PermissionCode,
  PermissionScope,
} from "../../../domain/entity/permissionScope";
export type { Role } from "../../../domain/entity/role";
export type { TenantSummary } from "../../../domain/entity/tenant";
export type { UserStatus, UserSummary } from "../../../domain/entity/user";
export type { UserNotification } from "../../../domain/entity/userNotification";
export type { UserNotificationPreference } from "../../../domain/entity/userNotificationPreference";

export type RowError = { line: number; message: string };

export type FormFailure = { message: string; rows: RowError[] };
export type {
  CustomerConsultation,
  CustomerConsultationAnswer,
} from "../../../domain/entity/customerConsultation";
export type { CustomerConsultationOption } from "../../../domain/entity/customerConsultationOption";
export type {
  Task,
  TaskHeldReason,
  TaskStatus,
} from "../../../domain/entity/task";
export type TaskListItem = Task &
  TaskSchedule &
  TaskAssignment & {
    openCustomerConsultationId?: string | null;
    waitingOrder?: number;
  };
export type {
  TaskContext,
  TaskContextMessage,
  TaskNeighbor,
} from "../../../domain/usecase/adapter-interface/repository/taskContextRepository";
export type {
  TaskSearchHit,
  TaskSearchMatchedField,
} from "../../../domain/usecase/adapter-interface/repository/taskSearchRepository";
export type { CustomerConsultationInboxItem } from "../../../domain/usecase/customerConsultationInboxQueryUseCase";
export type {
  TaskProgress,
  TaskProgressResult,
  TaskProgressStep,
  TaskStepState,
} from "../../../domain/usecase/taskProgressQueryUseCase";
export type RevisionDraft = {
  startLine: number;
  endLine: number;
  body: string;
};
export { taskResultLines } from "../../../domain/entity/taskResult";
export { TASK_RESULT_REVISION_BODY_MAX_LENGTH } from "../../../domain/entity/taskResultRevisionRequest";
