import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { getPlatformProxy } from "wrangler";

import { hashPassword } from "@/domain/password";
import { handleRequest } from "@/worker/index";
import { splitSqlStatements } from "./migrationStatements";

type Platform = Awaited<ReturnType<typeof getPlatformProxy>>;

export type TestEnvironment = Platform["env"] & {
  ASSETS: Fetcher;
  DB: D1Database;
  FILES: R2Bucket;
  ENVIRONMENT: "local";
};

export type TestHarness = {
  env: TestEnvironment;
  request: (path: string, init?: RequestInit) => Promise<Response>;
  json: (path: string, init?: RequestInit) => Promise<unknown>;
  reset: () => Promise<void>;
  close: () => Promise<void>;
};

async function readMigrationStatements(): Promise<string[]> {
  const migrationDirectory = new URL("../../migrations/", import.meta.url);
  let migrationNames: string[] = [];
  try {
    migrationNames = (await readdir(migrationDirectory.pathname))
      .filter((name) => name.endsWith(".sql"))
      .sort();
  } catch {
    return [];
  }
  const statements: string[] = [];
  for (const migrationName of migrationNames) {
    const source = await readFile(
      new URL(migrationName, migrationDirectory),
      "utf8",
    );
    statements.push(...splitSqlStatements(source));
  }
  return statements;
}

async function runAsBatch(
  database: D1Database,
  statements: string[],
): Promise<void> {
  if (statements.length > 0) {
    await database.batch(statements.map((sql) => database.prepare(sql)));
  }
}

export async function applySqlSource(
  database: D1Database,
  source: string,
): Promise<void> {
  await runAsBatch(database, splitSqlStatements(source));
}

async function applyMigrations(database: D1Database): Promise<void> {
  await runAsBatch(database, await readMigrationStatements());
}

async function findNonEmptyTableIndexes(
  database: D1Database,
  quotedNames: string[],
): Promise<Set<number>> {
  if (quotedNames.length === 0) return new Set();
  const columns = quotedNames.map(
    (quoted, index) => `EXISTS (SELECT 1 FROM ${quoted}) AS table_${index}`,
  );
  const row = await database
    .prepare(`SELECT ${columns.join(", ")}`)
    .first<Record<string, number>>();
  if (row === null) throw new Error("reset probe returned no row");
  const nonEmpty = new Set<number>();
  quotedNames.forEach((_, index) => {
    if (row[`table_${index}`] === 1) nonEmpty.add(index);
  });
  return nonEmpty;
}

async function resetDatabase(database: D1Database): Promise<void> {
  const tables = await database
    .prepare(
      "SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name != 'permission_scopes' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY rowid DESC",
    )
    .all<{ name: string; sql: string | null }>();
  const quotedNames = tables.results.map(
    (table) => `"${table.name.replaceAll('"', '""')}"`,
  );
  const nonEmptyTables = await findNonEmptyTableIndexes(database, quotedNames);
  const statements = tables.results.flatMap((table, index) => {
    const quoted = quotedNames[index];
    const isFullTextIndex = table.sql?.includes("USING fts5") ?? false;
    if (!isFullTextIndex) {
      return nonEmptyTables.has(index)
        ? [database.prepare(`DELETE FROM ${quoted}`)]
        : [];
    }
    return [
      database.prepare(`DELETE FROM ${quoted}`),
      database.prepare(`INSERT INTO ${quoted}(${quoted}) VALUES('optimize')`),
    ];
  });
  if (statements.length > 0) {
    await database.batch(statements);
  }
}

async function removeAllObjects(bucket: R2Bucket): Promise<void> {
  let cursor: string | undefined;
  do {
    const listed = await bucket.list({ cursor });
    const keys = listed.objects.map((object) => object.key);
    if (keys.length > 0) {
      await bucket.delete(keys);
    }
    cursor = listed.truncated ? listed.cursor : undefined;
  } while (cursor !== undefined);
}

async function startTestServer(): Promise<TestHarness> {
  const platform = await getPlatformProxy({
    persist: false,
    remoteBindings: false,
  });
  const environment = platform.env as TestEnvironment;
  const initialAssets = {
    fetch: async () => new Response("asset"),
  } as unknown as Fetcher;
  environment.ENVIRONMENT = "local";
  environment.ASSETS = initialAssets;
  await applyMigrations(environment.DB);
  const request = async (path: string, init: RequestInit = {}) =>
    handleRequest(new Request(`http://localhost${path}`, init), environment);
  const reset = async () => {
    await resetDatabase(environment.DB);
    await removeAllObjects(environment.FILES);
    environment.ENVIRONMENT = "local";
    environment.ASSETS = initialAssets;
  };
  return {
    env: environment,
    request,
    json: async (path, init) => {
      const response = await request(path, init);
      return response.json();
    },
    reset,
    close: reset,
  };
}

let sharedHarness: Promise<TestHarness> | undefined;

export function sharedTestHarness(): Promise<TestHarness> {
  sharedHarness ??= startTestServer();
  return sharedHarness;
}

export async function createTestHarness(): Promise<TestHarness> {
  const shared = await sharedTestHarness();
  await shared.reset();
  return { ...shared };
}

const passwordHashes = new Map<string, Promise<string>>();

function hashOnce(password: string): Promise<string> {
  let passwordHash = passwordHashes.get(password);
  if (passwordHash === undefined) {
    passwordHash = hashPassword(password);
    passwordHashes.set(password, passwordHash);
  }
  return passwordHash;
}

export async function warmPasswordHash(password: string): Promise<void> {
  await hashOnce(password);
}

export type UserInsertValues = {
  id: string;
  tenantId: string | null;
  email: string;
  name: string;
  password?: string;
  passwordHash?: string;
  status?: string;
  isSuperAdmin?: number;
};

export async function userInsertStatement(
  database: D1Database,
  values: UserInsertValues,
): Promise<D1PreparedStatement> {
  const passwordHash =
    values.passwordHash ??
    (values.password ? await hashOnce(values.password) : null);
  return database
    .prepare(
      "INSERT INTO users (id, tenant_id, email, name, password_hash, status, is_super_admin, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
    )
    .bind(
      values.id,
      values.tenantId,
      values.email.toLowerCase(),
      values.name,
      passwordHash,
      values.status ?? "active",
      values.isSuperAdmin ?? 0,
      new Date().toISOString(),
    );
}

export async function insertUser(
  database: D1Database,
  values: UserInsertValues,
): Promise<void> {
  await (await userInsertStatement(database, values)).run();
}

export function tenantInsertStatement(
  database: D1Database,
  id: string,
  name = "Test tenant",
): D1PreparedStatement {
  return database
    .prepare(
      "INSERT INTO tenants (id, name, status, created_at) VALUES (?, ?, 'active', ?)",
    )
    .bind(id, name, new Date().toISOString());
}

export async function insertTenant(
  database: D1Database,
  id: string,
  name = "Test tenant",
): Promise<void> {
  await tenantInsertStatement(database, id, name).run();
}

export function roleInsertStatement(
  database: D1Database,
  values: { id: string; tenantId: string; name: string; fixed?: number },
): D1PreparedStatement {
  return database
    .prepare(
      "INSERT INTO roles (id, tenant_id, name, fixed, created_at) VALUES (?, ?, ?, ?, ?)",
    )
    .bind(
      values.id,
      values.tenantId,
      values.name,
      values.fixed ?? 0,
      new Date().toISOString(),
    );
}

export async function insertRole(
  database: D1Database,
  values: { id: string; tenantId: string; name: string; fixed?: number },
): Promise<void> {
  await roleInsertStatement(database, values).run();
}

export function userRoleInsertStatement(
  database: D1Database,
  values: { userId: string; tenantId: string; roleId: string },
): D1PreparedStatement {
  return database
    .prepare(
      "INSERT INTO user_roles (id, tenant_id, user_id, role_id, assigned_at) VALUES (?, ?, ?, ?, ?)",
    )
    .bind(
      crypto.randomUUID(),
      values.tenantId,
      values.userId,
      values.roleId,
      new Date().toISOString(),
    );
}

export async function assignRole(
  database: D1Database,
  userId: string,
  roleId: string,
): Promise<void> {
  const role = await database
    .prepare("SELECT tenant_id FROM roles WHERE id = ?")
    .bind(roleId)
    .first<{ tenant_id: string }>();
  if (!role) throw new Error(`Unknown role: ${roleId}`);
  await userRoleInsertStatement(database, {
    userId,
    tenantId: role.tenant_id,
    roleId,
  }).run();
}

export function roleScopeInsertStatement(
  database: D1Database,
  values: { roleId: string; tenantId: string; permissionCode: string },
): D1PreparedStatement {
  return database
    .prepare(
      "INSERT INTO role_permission_scopes (id, tenant_id, role_id, permission_code) VALUES (?, ?, ?, ?)",
    )
    .bind(
      crypto.randomUUID(),
      values.tenantId,
      values.roleId,
      values.permissionCode,
    );
}

export async function grantScope(
  database: D1Database,
  roleId: string,
  permissionCode: string,
): Promise<void> {
  const role = await database
    .prepare("SELECT tenant_id FROM roles WHERE id = ?")
    .bind(roleId)
    .first<{ tenant_id: string }>();
  if (!role) throw new Error(`Unknown role: ${roleId}`);
  await roleScopeInsertStatement(database, {
    roleId,
    tenantId: role.tenant_id,
    permissionCode,
  }).run();
}

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}
