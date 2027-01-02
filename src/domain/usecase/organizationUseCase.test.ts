import { describe, expect, it } from "vitest";

import type { Actor } from "@/domain/entity/actor";
import type { DomainErrorKind } from "@/domain/entity/domainError";
import type { Organization } from "@/domain/entity/organization";
import type { Dependencies } from "./dependencies";
import { fileImportCreate } from "./fileImportUseCase";
import {
  organizationCreate,
  organizationDelete,
  organizationList,
  organizationUpdate,
} from "./organizationUseCase";

const tenantId = "tenant-a";
const otherTenantId = "tenant-b";

const owner: Actor = {
  id: "owner",
  name: "Owner",
  email: "owner@example.test",
  tenantId,
  tenantName: "Tenant A",
  isSuperAdmin: false,
  isOwner: true,
  permissions: [],
};

const manager = (id = "manager"): Actor => ({
  id,
  name: "Manager",
  email: `${id}@example.test`,
  tenantId,
  tenantName: "Tenant A",
  isSuperAdmin: false,
  isOwner: false,
  permissions: ["organization_management"],
});

type World = {
  organizations: Organization[];
  savedImports: Organization[][];
  workingOrganizations: Record<string, string[]>;
  dependencies: Dependencies;
};

function world(initial: Organization[] = []): World {
  const state: World = {
    organizations: structuredClone(initial),
    savedImports: [],
    workingOrganizations: {},
    dependencies: undefined as unknown as Dependencies,
  };
  const organizationRepository = {
    list: async (requestedTenantId: string) =>
      state.organizations.filter((item) => item.tenantId === requestedTenantId),
    findById: async (requestedTenantId: string, id: string) =>
      state.organizations.find(
        (item) => item.tenantId === requestedTenantId && item.id === id,
      ) ?? null,
    findByCode: async (requestedTenantId: string, code: string) =>
      state.organizations.find(
        (item) => item.tenantId === requestedTenantId && item.code === code,
      ) ?? null,
    create: async (_requestedTenantId: string, organization: Organization) => {
      state.organizations.push(structuredClone(organization));
    },
    update: async (organization: Organization) => {
      const index = state.organizations.findIndex(
        (item) => item.id === organization.id,
      );
      if (index >= 0)
        state.organizations[index] = structuredClone(organization);
    },
    delete: async (id: string) => {
      state.organizations = state.organizations.filter(
        (item) => item.id !== id,
      );
    },
  };
  const userRepository = {
    viewableOrganizationIds: async (userId: string) => {
      const visible = new Set(state.workingOrganizations[userId] ?? []);
      let changed = true;
      while (changed) {
        changed = false;
        for (const organization of state.organizations) {
          if (
            organization.parentOrganizationId &&
            visible.has(organization.parentOrganizationId) &&
            !visible.has(organization.id)
          ) {
            visible.add(organization.id);
            changed = true;
          }
        }
      }
      return [...visible];
    },
  };
  state.dependencies = {
    organizations: organizationRepository,
    users: userRepository,
    fileImports: {
      exists: async () => false,
      saveOrganizations: async (_fileImport, organizations) => {
        state.savedImports.push(structuredClone(organizations));
        for (const organization of organizations) {
          const index = state.organizations.findIndex(
            (item) => item.id === organization.id,
          );
          if (index >= 0)
            state.organizations[index] = structuredClone(organization);
          else state.organizations.push(structuredClone(organization));
        }
      },
      saveUsers: async () => undefined,
    },
    now: () => new Date("2027-01-02T00:00:00.000Z"),
  } as unknown as Dependencies;
  return state;
}

function organization(
  id: string,
  code: string,
  parentOrganizationId: string | null = null,
  tenant = tenantId,
): Organization {
  return { id, tenantId: tenant, name: code, code, parentOrganizationId };
}

async function expectInvalid(action: () => Promise<unknown>): Promise<void> {
  await expect(action()).rejects.toMatchObject({
    kind: "invalid" satisfies DomainErrorKind,
  });
}

describe("organization parent contract", () => {
  const managerParentPreservationCases = [
    {
      name: "parentOrganizationId is omitted",
      update: { name: "Renamed child", code: "child" },
    },
    {
      name: "parentOrganizationId is null because the current parent is hidden",
      update: {
        name: "Renamed child",
        code: "child",
        parentOrganizationId: null,
      },
    },
  ] as const;

  it("creates and lists an organization with an existing parent", async () => {
    const state = world([organization("parent", "parent")]);

    const created = await organizationCreate(state.dependencies, owner, {
      name: "Child",
      code: "child",
      parentOrganizationId: "parent",
    });

    expect(created.parentOrganizationId).toBe("parent");
    expect(
      state.organizations.find((item) => item.id === created.id)
        ?.parentOrganizationId,
    ).toBe("parent");
    await expect(
      organizationList(state.dependencies, owner),
    ).resolves.toContainEqual(created);
  });

  it("updates a parent and clears it when null", async () => {
    const state = world([
      organization("parent", "parent"),
      organization("child", "child"),
    ]);

    await organizationUpdate(state.dependencies, owner, "child", {
      name: "Child",
      code: "child",
      parentOrganizationId: "parent",
    });
    expect(
      state.organizations.find((item) => item.id === "child")
        ?.parentOrganizationId,
    ).toBe("parent");

    await organizationUpdate(state.dependencies, owner, "child", {
      name: "Child",
      code: "child",
      parentOrganizationId: null,
    });
    expect(
      state.organizations.find((item) => item.id === "child")
        ?.parentOrganizationId,
    ).toBeNull();
  });

  it("rejects parent references outside the tenant or absent from it without writing", async () => {
    const cases = [
      {
        operation: "create",
        parent: "other-tenant",
        initial: [organization("other-tenant", "other", null, otherTenantId)],
      },
      { operation: "create", parent: "missing", initial: [] },
      {
        operation: "update",
        parent: "other-tenant",
        initial: [
          organization("child", "child"),
          organization("other-tenant", "other", null, otherTenantId),
        ],
      },
      {
        operation: "update",
        parent: "missing",
        initial: [organization("child", "child")],
      },
    ] as const;

    for (const testCase of cases) {
      const state = world(testCase.initial);
      const before = structuredClone(state.organizations);
      await expectInvalid(() =>
        testCase.operation === "create"
          ? organizationCreate(state.dependencies, owner, {
              name: "New",
              code: "new",
              parentOrganizationId: testCase.parent,
            })
          : organizationUpdate(state.dependencies, owner, "child", {
              name: "Child",
              code: "child",
              parentOrganizationId: testCase.parent,
            }),
      );
      expect(state.organizations).toEqual(before);
    }
  });

  it("rejects self, child, and grandchild parents without writing", async () => {
    const cases = [
      {
        parent: "child",
        initial: [
          organization("root", "root"),
          organization("child", "child", "root"),
        ],
      },
      {
        parent: "grandchild",
        initial: [
          organization("root", "root"),
          organization("child", "child", "root"),
          organization("grandchild", "grandchild", "child"),
        ],
      },
      {
        parent: "root",
        initial: [
          organization("root", "root"),
          organization("child", "child", "root"),
        ],
      },
    ];
    for (const testCase of cases) {
      const state = world(testCase.initial);
      const before = structuredClone(state.organizations);
      await expectInvalid(() =>
        organizationUpdate(state.dependencies, owner, "root", {
          name: "Root",
          code: "root",
          parentOrganizationId: testCase.parent,
        }),
      );
      expect(state.organizations).toEqual(before);
    }
  });

  it("allows a manager to choose a visible parent and rejects a hidden parent", async () => {
    const state = world([
      organization("parent", "parent"),
      organization("child", "child"),
      organization("hidden", "hidden"),
    ]);
    state.workingOrganizations.manager = ["child"];
    await expectInvalid(() =>
      organizationUpdate(state.dependencies, manager(), "child", {
        name: "Child",
        code: "child",
        parentOrganizationId: "parent",
      }),
    );
    expect(
      state.organizations.find((item) => item.id === "child")
        ?.parentOrganizationId,
    ).toBeNull();

    state.workingOrganizations.manager = ["parent", "child"];
    await expect(
      organizationUpdate(state.dependencies, manager(), "child", {
        name: "Child",
        code: "child",
        parentOrganizationId: "parent",
      }),
    ).resolves.toMatchObject({ parentOrganizationId: "parent" });
  });

  it.each(managerParentPreservationCases)(
    "keeps the current parent when $name",
    async ({ update }) => {
      const state = world([
        organization("parent", "parent"),
        organization("child", "child", "parent"),
      ]);
      state.workingOrganizations.manager = ["child"];

      await organizationUpdate(
        state.dependencies,
        manager(),
        "child",
        update,
      );

      expect(state.organizations.find((item) => item.id === "child"))
        .toMatchObject({
          name: "Renamed child",
          parentOrganizationId: "parent",
        });
    },
  );

  it("makes a child visible to a manager working in its parent", async () => {
    const state = world([
      organization("parent", "parent"),
      organization("child", "child"),
    ]);
    await organizationUpdate(state.dependencies, owner, "child", {
      name: "Child",
      code: "child",
      parentOrganizationId: "parent",
    });
    state.workingOrganizations.manager = ["parent"];
    await expect(
      organizationList(state.dependencies, manager()),
    ).resolves.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "parent" }),
        expect.objectContaining({
          id: "child",
          parentOrganizationId: "parent",
        }),
      ]),
    );
  });

  it("pins owner-only creation, duplicate and blank validation, and deletion", async () => {
    const cases = [
      {
        name: "non-owner create",
        action: (state: World) =>
          organizationCreate(state.dependencies, manager(), {
            name: "New",
            code: "new",
            parentOrganizationId: null,
          }),
        kind: "forbidden",
      },
      {
        name: "duplicate code",
        action: (state: World) =>
          organizationCreate(state.dependencies, owner, {
            name: "Other",
            code: "existing",
            parentOrganizationId: null,
          }),
        kind: "conflict",
      },
      {
        name: "blank name",
        action: (state: World) =>
          organizationCreate(state.dependencies, owner, {
            name: " ",
            code: "new",
            parentOrganizationId: null,
          }),
        kind: "invalid",
      },
      {
        name: "blank code",
        action: (state: World) =>
          organizationCreate(state.dependencies, owner, {
            name: "New",
            code: " ",
            parentOrganizationId: null,
          }),
        kind: "invalid",
      },
    ] as const;
    for (const testCase of cases) {
      const state = world([organization("existing", "existing")]);
      await expect(testCase.action(state)).rejects.toMatchObject({
        kind: testCase.kind,
      });
    }
    const state = world([organization("existing", "existing")]);
    await organizationDelete(state.dependencies, owner, "existing");
    expect(state.organizations).toEqual([]);
  });
});

describe("organization file import parent contract", () => {
  const importOrganizations = (state: World, csv: string) =>
    fileImportCreate(state.dependencies, owner, "organizations", {
      name: "organizations.csv",
      bytes: new TextEncoder().encode(csv).buffer,
    });

  it("resolves parent_code to an organization already registered in the tenant", async () => {
    const state = world([organization("parent", "parent")]);
    await importOrganizations(
      state,
      "code,name,parent_code\nchild,Child,parent\n",
    );
    expect(state.savedImports[0]).toEqual([
      expect.objectContaining({
        code: "child",
        parentOrganizationId: "parent",
      }),
    ]);
  });

  it("resolves parent_code to another row in the same file", async () => {
    const state = world();
    await importOrganizations(
      state,
      "code,name,parent_code\nparent,Parent,\nchild,Child,parent\n",
    );
    const imported = state.savedImports[0];
    const parent = imported.find((item) => item.code === "parent");
    expect(
      imported.find((item) => item.code === "child")?.parentOrganizationId,
    ).toBe(parent?.id);
  });

  it("rejects an unknown import parent without writing", async () => {
    const state = world();
    await expectInvalid(() =>
      importOrganizations(
        state,
        "code,name,parent_code\nchild,Child,missing\n",
      ),
    );
    expect(state.savedImports).toEqual([]);
    expect(state.organizations).toEqual([]);
  });

  it("rejects self-parent and two-row parent cycles without writing", async () => {
    const cases = [
      "code,name,parent_code\na,A,b\nb,B,a\n",
      "code,name,parent_code\na,A,a\n",
    ];
    for (const csv of cases) {
      const state = world();
      await expectInvalid(() => importOrganizations(state, csv));
      expect(state.savedImports).toEqual([]);
      expect(state.organizations).toEqual([]);
    }
  });
});
