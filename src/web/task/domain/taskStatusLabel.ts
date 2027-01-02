import type {
  Task,
  TaskHeldReason,
  TaskStatus,
} from "../../shared/domain/types";

const HELD_REASON_LABELS: Record<TaskHeldReason, string> = {
  operator_consultation: "運営に相談中",
  customer_consultation: "お客様に相談中",
  account_expired: "アカウントが切れた",
  contract_stopped: "契約が止まった",
};

const STATUS_LABELS: Record<Exclude<TaskStatus, "held">, string> = {
  waiting: "待ち",
  working: "仕事中",
  delivered: "届いた",
  completed: "完了",
  canceled: "取り消し",
};

export function taskStatusLabelOf(
  task: Pick<Task, "status" | "heldReason" | "costLimitHeld">,
): string {
  if (task.status === "held") {
    if (task.costLimitHeld === true) {
      return "作業が一時的に待っています";
    }
    return task.heldReason
      ? HELD_REASON_LABELS[task.heldReason]
      : "止まっている";
  }
  return STATUS_LABELS[task.status];
}
