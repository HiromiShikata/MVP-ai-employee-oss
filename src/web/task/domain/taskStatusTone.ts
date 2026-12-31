import type { TaskHeldReason, TaskStatus } from "../../shared/domain/types";

export function taskStatusTone(
  status: TaskStatus,
  heldReason: TaskHeldReason | null,
): "working" | "consulting" | "stopped" | "delivered" | "neutral" {
  switch (status) {
    case "working":
      return "working";
    case "delivered":
      return "delivered";
    case "held":
      return heldReason === "account_expired" ||
        heldReason === "contract_stopped"
        ? "stopped"
        : "consulting";
    case "waiting":
    case "completed":
    case "canceled":
      return "neutral";
  }
}
