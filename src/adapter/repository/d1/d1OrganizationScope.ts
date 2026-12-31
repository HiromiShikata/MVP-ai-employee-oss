export function d1OrganizationScope(
  column: string,
  organizationIds: string[] | null,
): { sql: string; binds: string[] } {
  return organizationIds === null
    ? { sql: "", binds: [] }
    : {
        sql: ` AND ${column} IN (SELECT value FROM json_each(?))`,
        binds: [JSON.stringify(organizationIds)],
      };
}
