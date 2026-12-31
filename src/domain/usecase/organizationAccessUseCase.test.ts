import { describe, expect, it } from "vitest";

import type { Actor } from "@/domain/entity/actor";
import type { PermissionCode } from "@/domain/entity/permissionScope";
import {
  type OrganizationMembership,
  organizationAccessChange,
  organizationAccessList,
  organizationAccessRead,
} from "./organizationAccessUseCase";

const codes: PermissionCode[] = [
  "task_view",
  "task_request",
  "employee_management",
  "employment_contract_management",
  "user_role_management",
  "organization_management",
  "tenant_settings",
  "audit_log_view",
];

const resources = [
  { id: "own", tenantId: "tenant-a", organizationId: "own" },
  { id: "child", tenantId: "tenant-a", organizationId: "child" },
  { id: "viewable", tenantId: "tenant-a", organizationId: "viewable" },
  { id: "unrelated", tenantId: "tenant-a", organizationId: "unrelated" },
  { id: "other-company", tenantId: "tenant-b", organizationId: "other" },
];

const membership: OrganizationMembership = {
  organizations: [
    { id: "own", tenantId: "tenant-a", parentOrganizationId: null },
    { id: "child", tenantId: "tenant-a", parentOrganizationId: "own" },
    { id: "viewable", tenantId: "tenant-a", parentOrganizationId: null },
    { id: "unrelated", tenantId: "tenant-a", parentOrganizationId: null },
    { id: "other", tenantId: "tenant-b", parentOrganizationId: null },
  ],
  workingOrganizationIds: ["own"],
  viewableOrganizationIds: ["viewable"],
};

const tenantActor = (subject: "Owner" | PermissionCode): Actor => ({
  id: subject,
  name: subject,
  email: `${subject}@example.test`,
  tenantId: "tenant-a",
  tenantName: "Tenant A",
  isSuperAdmin: false,
  isOwner: subject === "Owner",
  permissions: subject === "Owner" ? [...codes] : [subject],
});

const superAdmin: Actor = {
  id: "super-admin",
  name: "SuperAdmin",
  email: "super-admin@example.test",
  tenantId: null,
  tenantName: null,
  isSuperAdmin: true,
  isOwner: false,
  permissions: [],
};

type Subject = "SuperAdmin" | "Owner" | PermissionCode;
type Place = "own" | "child" | "viewable" | "unrelated" | "other-company";
type Operation = "list" | "read" | "change";

const subjects: Subject[] = ["SuperAdmin", "Owner", ...codes];
const places: Place[] = [
  "own",
  "child",
  "viewable",
  "unrelated",
  "other-company",
];
const operations: Operation[] = ["list", "read", "change"];

function expected(
  subject: Subject,
  place: Place,
  operation: Operation,
): boolean {
  if (subject === "SuperAdmin") {
    return true;
  }
  if (place === "other-company") return false;
  if (subject === "Owner") return true;
  if (subject === "task_view" && operation === "change") return false;
  if (
    subject === "employment_contract_management" ||
    subject === "tenant_settings"
  )
    return true;
  return place === "own" || place === "child" || place === "viewable";
}

describe("organization access contract matrix", () => {
  for (const subject of subjects) {
    for (const place of places) {
      for (const operation of operations) {
        it(`${subject} ${place} ${operation}`, async () => {
          const code =
            subject === "SuperAdmin" || subject === "Owner"
              ? subject === "SuperAdmin"
                ? "tenant_settings"
                : "task_view"
              : subject;
          const actor =
            subject === "SuperAdmin" ? superAdmin : tenantActor(subject);
          const resource = resources.find((item) => item.id === place);
          if (!resource) throw new Error(`Unknown place: ${place}`);
          const allowed = expected(subject, place, operation);

          if (operation === "list") {
            const result = await organizationAccessList(
              actor,
              code,
              membership,
              resources,
            );
            const expectedList =
              subject === "SuperAdmin" ||
              subject === "Owner" ||
              subject === "employment_contract_management" ||
              subject === "tenant_settings"
                ? resources
                    .filter(
                      (item) =>
                        subject === "SuperAdmin" ||
                        item.tenantId === "tenant-a",
                    )
                    .map((item) => item.id)
                : resources
                    .filter((item) =>
                      ["own", "child", "viewable"].includes(item.id),
                    )
                    .map((item) => item.id);
            expect(result.map((item) => item.id)).toEqual(expectedList);
            return;
          }

          const access =
            operation === "read"
              ? organizationAccessRead
              : organizationAccessChange;
          if (allowed) {
            await expect(
              access(actor, code, membership, resource),
            ).resolves.toEqual(resource);
          } else {
            await expect(
              access(actor, code, membership, resource),
            ).rejects.toMatchObject({
              kind:
                subject === "task_view" &&
                operation === "change" &&
                place !== "other-company"
                  ? "forbidden"
                  : "not_found",
            });
          }
        });
      }
    }
  }
});

it("does not expose non-company-wide resources to SuperAdmin", async () => {
  for (const code of codes.filter(
    (value) =>
      value !== "tenant_settings" && value !== "employment_contract_management",
  )) {
    await expect(
      organizationAccessList(superAdmin, code, membership, resources),
    ).resolves.toEqual([]);
    await expect(
      organizationAccessRead(superAdmin, code, membership, resources[0]),
    ).rejects.toMatchObject({ kind: "not_found" });
    await expect(
      organizationAccessChange(superAdmin, code, membership, resources[0]),
    ).rejects.toMatchObject({ kind: "not_found" });
  }
});
