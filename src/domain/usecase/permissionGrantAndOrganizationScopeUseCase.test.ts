import { describe, expect, it } from "vitest";

import { DomainError } from "@/domain/entity/domainError";
import { organizationDelete, organizationUpdate } from "./organizationUseCase";
import { roleCreate, roleUpdate } from "./roleUseCase";
import { userImport, userInvite, userUpdate } from "./userUseCase";

const dependencies = {} as never;
const actor = {
  id: "manager",
  name: "Manager",
  email: "manager@example.test",
  tenantId: "tenant-a",
  tenantName: "Tenant A",
  isSuperAdmin: false,
  isOwner: false,
  permissions: ["user_role_management", "organization_management"],
} as never;

const forbidden = async (operation: Promise<unknown>) => {
  await expect(operation).rejects.toBeInstanceOf(DomainError);
  await expect(operation).rejects.toMatchObject({ kind: "forbidden" });
};

describe("permission grants", () => {
  it("rejects a role containing a permission the actor does not hold", async () => {
    await forbidden(
      roleCreate(dependencies, actor, {
        name: "Unheld scope",
        permissionCodes: ["task_request"],
        customerIds: [],
      }),
    );
    await forbidden(
      roleUpdate(dependencies, actor, "role-id", {
        name: "Unheld scope",
        permissionCodes: ["task_request"],
        customerIds: [],
      }),
    );
  });

  it.each(["invite", "update", "import"])(
    "rejects assigning a role with an unheld permission during user %s",
    async (operation) => {
      const input = {
        email: "person@example.test",
        name: "Person",
        roleIds: ["role-with-task-request"],
        organizationIds: ["own"],
      };
      if (operation === "invite")
        await forbidden(userInvite(dependencies, actor, input));
      if (operation === "update")
        await forbidden(userUpdate(dependencies, actor, "user-id", input));
      if (operation === "import")
        await forbidden(
          userImport(
            dependencies,
            actor,
            "email,name,organization_code,role_name\nperson@example.test,Person,own,Unheld",
          ),
        );
    },
  );
});

describe("visible department change scope", () => {
  it.each([
    [
      "update",
      () =>
        organizationUpdate(dependencies, actor, "unrelated", {
          name: "Unrelated",
          code: "unrelated",
        }),
    ],
    ["delete", () => organizationDelete(dependencies, actor, "unrelated")],
  ])(
    "rejects organization %s outside visible departments",
    async (_operation, call) => {
      await forbidden(call());
    },
  );

  it("allows role changes only when the target organization is visible", async () => {
    await forbidden(
      roleUpdate(dependencies, actor, "role-in-unrelated-department", {
        name: "Updated",
        permissionCodes: ["user_role_management"],
        customerIds: [],
      }),
    );
  });

  it("allows user changes only when the target user and organizations are visible", async () => {
    await forbidden(
      userUpdate(dependencies, actor, "user-in-unrelated-department", {
        email: "person@example.test",
        name: "Person",
        roleIds: [],
        organizationIds: ["unrelated"],
      }),
    );
  });
});
