import { type Actor, actorRequireSuperAdmin } from "../entity/actor";
import { DomainError } from "../entity/domainError";
import type { OperatorOccupation } from "./adapter-interface/repository/operatorOccupationRepository";
import type { Dependencies } from "./dependencies";

type OccupationInput = { name: string; monthlySalaryYen: number };
type TaskTypeInput = { name: string; checks: string[] };

function invalid(): never {
  throw new DomainError("invalid", "入力内容を確認してください");
}

function occupationInputValidate(input: OccupationInput): OccupationInput {
  const name = input.name.trim();
  if (
    !name ||
    !Number.isInteger(input.monthlySalaryYen) ||
    input.monthlySalaryYen <= 0
  ) {
    invalid();
  }
  return { name, monthlySalaryYen: input.monthlySalaryYen };
}

function taskTypeInputValidate(input: TaskTypeInput): TaskTypeInput {
  const name = input.name.trim();
  const checks = input.checks.map((check) => check.trim());
  if (!name || checks.some((check) => !check)) invalid();
  return { name, checks };
}

export async function operatorOccupationList(
  dependencies: Dependencies,
  actor: Actor,
): Promise<OperatorOccupation[]> {
  actorRequireSuperAdmin(actor);
  return dependencies.operatorOccupations.list();
}

export async function operatorOccupationCreate(
  dependencies: Dependencies,
  actor: Actor,
  input: OccupationInput,
): Promise<{ id: string }> {
  actorRequireSuperAdmin(actor);
  const occupation = occupationInputValidate(input);
  const id = crypto.randomUUID();
  await dependencies.operatorOccupations.create({
    id,
    ...occupation,
    createdAt: new Date().toISOString(),
  });
  return { id };
}

export async function operatorOccupationUpdate(
  dependencies: Dependencies,
  actor: Actor,
  id: string,
  input: OccupationInput,
): Promise<void> {
  actorRequireSuperAdmin(actor);
  const occupation = occupationInputValidate(input);
  if (!(await dependencies.operatorOccupations.update(id, occupation))) {
    throw new DomainError("not_found", "役割が見つかりません");
  }
}

export async function operatorTaskTypeCreate(
  dependencies: Dependencies,
  actor: Actor,
  occupationId: string,
  input: TaskTypeInput,
): Promise<{ id: string }> {
  actorRequireSuperAdmin(actor);
  const taskType = taskTypeInputValidate(input);
  const id = crypto.randomUUID();
  const created = await dependencies.operatorOccupations.createTaskType({
    id,
    occupationId,
    ...taskType,
    createdAt: new Date().toISOString(),
  });
  if (!created) {
    throw new DomainError("not_found", "役割が見つかりません");
  }
  return { id };
}

export async function operatorTaskTypeUpdate(
  dependencies: Dependencies,
  actor: Actor,
  taskTypeId: string,
  input: TaskTypeInput,
): Promise<void> {
  actorRequireSuperAdmin(actor);
  const taskType = taskTypeInputValidate(input);
  if (
    !(await dependencies.operatorOccupations.updateTaskType(
      taskTypeId,
      taskType,
    ))
  ) {
    throw new DomainError("not_found", "仕事の種類が見つかりません");
  }
}
