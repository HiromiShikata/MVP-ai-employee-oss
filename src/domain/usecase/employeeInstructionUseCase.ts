import { type Actor, actorRequirePermission } from "../entity/actor";
import { DomainError } from "../entity/domainError";
import {
  EMPLOYEE_NAME_MAX_LENGTH,
  EMPLOYEE_PHOTO_CONTENT_TYPES,
  EMPLOYEE_PHOTO_MAX_BYTES,
  type Employee,
} from "../entity/employee";
import { employeeContractAcceptsWork } from "../entity/employeeContract";
import {
  EMPLOYEE_INSTRUCTION_MAX_LENGTH,
  type EmployeeInstruction,
} from "../entity/employeeInstruction";
import type { EmployeeRosterDependencies } from "./employeeRosterDependencies";
import { employeeVisibleEntryGet } from "./employeeVisibility";

export type EmployeeInstructionView = {
  employee: Employee;
  versions: EmployeeInstruction[];
};

async function versionsNewestFirst(
  dependencies: EmployeeRosterDependencies,
  tenantId: string,
  employeeId: string,
): Promise<EmployeeInstruction[]> {
  return [
    ...(await dependencies.employeeRoster.listInstructions(
      tenantId,
      employeeId,
    )),
  ].sort((left, right) => right.version - left.version);
}

async function employeeManagedGet(
  dependencies: EmployeeRosterDependencies,
  actor: Actor,
  employeeId: string,
) {
  const tenantActor = actorRequirePermission(actor, "employee_management");
  const { entry } = await employeeVisibleEntryGet(
    dependencies,
    tenantActor,
    employeeId,
  );
  return entry;
}

function employeeRequireAcceptsWork(accepts: boolean): asserts accepts is true {
  if (!accepts) {
    throw new DomainError("invalid", "契約が終わった社員は変更できません");
  }
}

export async function employeeInstructionGet(
  dependencies: EmployeeRosterDependencies,
  actor: Actor,
  employeeId: string,
): Promise<EmployeeInstructionView> {
  const { employee } = await employeeManagedGet(
    dependencies,
    actor,
    employeeId,
  );
  return {
    employee,
    versions: await versionsNewestFirst(
      dependencies,
      employee.tenantId,
      employee.id,
    ),
  };
}

export async function employeeInstructionUpdate(
  dependencies: EmployeeRosterDependencies,
  actor: Actor,
  employeeId: string,
  input: { name: string; body: string },
): Promise<EmployeeInstructionView> {
  const entry = await employeeManagedGet(dependencies, actor, employeeId);
  const now = dependencies.now();
  employeeRequireAcceptsWork(employeeContractAcceptsWork(entry.contract, now));
  const name = input.name.trim();
  if (name.length === 0 || name.length > EMPLOYEE_NAME_MAX_LENGTH) {
    throw new DomainError(
      "invalid",
      `名前は 1〜${EMPLOYEE_NAME_MAX_LENGTH} 文字で入力してください`,
    );
  }
  if (input.body.length > EMPLOYEE_INSTRUCTION_MAX_LENGTH) {
    throw new DomainError(
      "invalid",
      `担当する仕事は ${EMPLOYEE_INSTRUCTION_MAX_LENGTH} 文字までです`,
    );
  }
  const employee = { ...entry.employee, name };
  if (name !== entry.employee.name) {
    await dependencies.employeeRoster.updateEmployee(employee);
  }
  const [latest] = await versionsNewestFirst(
    dependencies,
    employee.tenantId,
    employee.id,
  );
  if (latest ? latest.body !== input.body : input.body !== "") {
    await dependencies.employeeRoster.addInstruction({
      id: crypto.randomUUID(),
      tenantId: employee.tenantId,
      employeeId: employee.id,
      version: (latest?.version ?? 0) + 1,
      body: input.body,
      createdAt: now.toISOString(),
    });
  }
  return {
    employee,
    versions: await versionsNewestFirst(
      dependencies,
      employee.tenantId,
      employee.id,
    ),
  };
}

export async function employeePhotoUpdate(
  dependencies: EmployeeRosterDependencies,
  actor: Actor,
  employeeId: string,
  bytes: Uint8Array,
  contentType: string,
): Promise<void> {
  const entry = await employeeManagedGet(dependencies, actor, employeeId);
  employeeRequireAcceptsWork(
    employeeContractAcceptsWork(entry.contract, dependencies.now()),
  );
  if (
    !(EMPLOYEE_PHOTO_CONTENT_TYPES as readonly string[]).includes(
      contentType,
    ) ||
    bytes.byteLength > EMPLOYEE_PHOTO_MAX_BYTES
  ) {
    throw new DomainError(
      "invalid",
      "写真は 2MB 以下の PNG、JPEG、WebP で指定してください",
    );
  }
  const { employee } = entry;
  const photoKey = `tenants/${employee.tenantId}/employees/${employee.id}/photo`;
  await dependencies.files.put(photoKey, bytes);
  await dependencies.employeeRoster.updateEmployee({ ...employee, photoKey });
}

export async function employeePhotoGet(
  dependencies: EmployeeRosterDependencies,
  actor: Actor,
  employeeId: string,
): Promise<Uint8Array> {
  const tenantActor = actorRequirePermission(actor, "task_view");
  const { entry } = await employeeVisibleEntryGet(
    dependencies,
    tenantActor,
    employeeId,
  );
  const file = entry.employee.photoKey
    ? await dependencies.files.get(entry.employee.photoKey)
    : null;
  if (!file) {
    throw new DomainError("not_found", "写真がありません");
  }
  return new Uint8Array(await file.arrayBuffer());
}
