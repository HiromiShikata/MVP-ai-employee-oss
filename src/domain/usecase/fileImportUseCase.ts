import {
  type Actor,
  actorRequirePermission,
  type TenantActor,
} from "../entity/actor";
import { csvParse } from "../entity/csv";
import { DomainError, type ImportRowError } from "../entity/domainError";
import type { Organization } from "../entity/organization";
import { OWNER_ROLE_NAME } from "../entity/role";
import { sha256Hex } from "../entity/token";
import { userEmailIsValid, userEmailNormalize } from "../entity/user";
import type {
  FileImportKind,
  ImportedUser,
} from "./adapter-interface/repository/fileImportRepository";
import type { Dependencies } from "./dependencies";
import { userVisibility } from "./userUseCase";

export type FileImportResult = {
  status: "imported" | "already_imported";
  created: number;
  updated: number;
};

const HEADERS: Record<FileImportKind, string[]> = {
  organizations: ["code", "name", "parent_code"],
  users: ["email", "name", "organization_code", "role_name"],
};

function fileImportRows(
  kind: FileImportKind,
  text: string,
): { line: number; cells: string[] }[] {
  const [header, ...rows] = csvParse(text);
  const expected = HEADERS[kind];
  const records = rows
    .map((cells, index) => ({ line: index + 2, cells }))
    .filter((record) => record.cells.some((cell) => cell !== ""));
  if (header?.join(",") !== expected.join(",")) {
    throw new DomainError("invalid", "CSV の見出し行が違います", [
      { line: 1, message: `見出しは ${expected.join(",")} にしてください` },
      ...records.map((record) => ({
        line: record.line,
        message: "見出し行が違うため読み込めません",
      })),
    ]);
  }
  return records;
}

function fileImportReject(errors: ImportRowError[]): void {
  if (errors.length > 0) {
    throw new DomainError("invalid", "CSV の内容に誤りがあります", errors);
  }
}

async function fileImportOrganizations(
  dependencies: Dependencies,
  actor: TenantActor,
  records: { line: number; cells: string[] }[],
) {
  if (!actor.isOwner) {
    throw new DomainError(
      "forbidden",
      "部署の取り込みは Owner のみ実行できます",
    );
  }
  const existing = await dependencies.organizations.list(actor.tenantId);
  const errors: ImportRowError[] = [];
  const seen = new Set<string>();
  const organizations: Organization[] = records.map((record) => {
    const [code = "", name = "", parentCode = ""] = record.cells;
    if (!code || !name || record.cells.length !== 3) {
      errors.push({ line: record.line, message: "code と name が必要です" });
    } else if (seen.has(code)) {
      errors.push({ line: record.line, message: "code が重複しています" });
    }
    seen.add(code);
    const current = existing.find((item) => item.code === code);
    return {
      id: current?.id ?? crypto.randomUUID(),
      tenantId: actor.tenantId,
      code,
      name,
      parentOrganizationId: parentCode,
    };
  });
  fileImportReject(errors);
  const byCode = new Map(
    [...existing, ...organizations].map((item) => [item.code, item]),
  );
  for (const [index, item] of organizations.entries()) {
    const parentCode = item.parentOrganizationId;
    item.parentOrganizationId = parentCode
      ? (byCode.get(parentCode)?.id ?? null)
      : null;
    if (parentCode && !item.parentOrganizationId)
      errors.push({
        line: records[index]?.line ?? 0,
        message: "parent_code の部署がありません",
      });
  }
  fileImportReject(errors);
  const parentById = new Map(
    [...existing, ...organizations].map((item) => [
      item.id,
      item.parentOrganizationId,
    ]),
  );
  for (const organization of organizations) {
    const visited = new Set<string>();
    let currentId: string | null = organization.id;
    while (currentId !== null) {
      if (visited.has(currentId)) {
        throw new DomainError("invalid", "部署の親子関係が循環しています");
      }
      visited.add(currentId);
      currentId = parentById.get(currentId) ?? null;
    }
  }
  const updated = organizations.filter((item) =>
    existing.some((current) => current.id === item.id),
  ).length;
  return { organizations, updated, created: organizations.length - updated };
}

async function fileImportUsers(
  dependencies: Dependencies,
  actor: TenantActor,
  records: { line: number; cells: string[] }[],
): Promise<ImportedUser[]> {
  const visibility = await userVisibility(dependencies, actor);
  const organizations = (
    await dependencies.organizations.list(actor.tenantId)
  ).filter(
    (item) => !visibility || visibility.organizationIds.includes(item.id),
  );
  const errors: ImportRowError[] = [];
  const seen = new Set<string>();
  const users: ImportedUser[] = [];
  for (const record of records) {
    const [rawEmail = "", name = "", code = "", roleName = ""] = record.cells;
    const email = userEmailNormalize(rawEmail);
    const fail = (message: string) =>
      errors.push({ line: record.line, message });
    if (!userEmailIsValid(email) || !name || record.cells.length !== 4) {
      fail("email と name が必要です");
      continue;
    }
    if (seen.has(email)) {
      fail("email が重複しています");
      continue;
    }
    seen.add(email);
    const organization = organizations.find((item) => item.code === code);
    if (code && !organization) {
      fail("organization_code の部署がありません");
      continue;
    }
    const existing = await dependencies.users.findByEmail(email);
    let roleId: string | null = null;
    if (roleName) {
      const roles = await dependencies.roles.list(actor.tenantId);
      const role = roles.find((item) => item.name === roleName);
      if (!role) {
        fail("role_name のロールがありません");
        continue;
      }
      roleId = role.id;
      if (
        !actor.isOwner &&
        (role.name === OWNER_ROLE_NAME ||
          role.permissionCodes.some(
            (item) => !actor.permissions.includes(item),
          ))
      ) {
        fail("自分が持たない権限のロールは割り当てできません");
        continue;
      }
    }
    if (existing && existing.tenantId !== actor.tenantId) {
      fail("この email は利用できません");
      continue;
    }
    if (existing && !actor.isOwner) {
      fail("登録済みユーザーの更新は Owner のみ実行できます");
      continue;
    }
    users.push({
      id: existing?.id ?? crypto.randomUUID(),
      email,
      name,
      organizationId: organization?.id ?? null,
      roleId,
      isNew: !existing,
    });
  }
  fileImportReject(errors);
  return users;
}

export async function fileImportCreate(
  dependencies: Dependencies,
  actor: Actor,
  kind: FileImportKind,
  file: { name: string; bytes: ArrayBuffer },
): Promise<FileImportResult> {
  const manager = actorRequirePermission(actor, "user_role_management");
  const sha256 = await sha256Hex(file.bytes);
  if (await dependencies.fileImports.exists(manager.tenantId, kind, sha256)) {
    return { status: "already_imported", created: 0, updated: 0 };
  }
  let text: string;
  try {
    text = new TextDecoder("utf-8", {
      fatal: true,
      ignoreBOM: true,
    }).decode(file.bytes);
  } catch {
    throw new DomainError("invalid", "CSV は UTF-8 で保存してください", []);
  }
  const records = fileImportRows(kind, text);
  const fileImport = {
    id: crypto.randomUUID(),
    tenantId: manager.tenantId,
    kind,
    fileName: file.name,
    sha256,
    importedAt: dependencies.now().toISOString(),
  };
  if (kind === "organizations") {
    const result = await fileImportOrganizations(
      dependencies,
      manager,
      records,
    );
    await dependencies.fileImports.saveOrganizations(
      fileImport,
      result.organizations,
    );
    return {
      status: "imported",
      created: result.created,
      updated: result.updated,
    };
  }
  const users = await fileImportUsers(dependencies, manager, records);
  await dependencies.fileImports.saveUsers(fileImport, users);
  const created = users.filter((user) => user.isNew).length;
  return { status: "imported", created, updated: users.length - created };
}
