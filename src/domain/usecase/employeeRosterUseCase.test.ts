import { describe, expect, it } from "vitest";
import type { Actor } from "@/domain/entity/actor";
import type { Employee } from "@/domain/entity/employee";
import type { EmployeeContract } from "@/domain/entity/employeeContract";
import type { EmployeeContractInvoice } from "@/domain/entity/employeeContractInvoice";
import type { EmployeeInstruction } from "@/domain/entity/employeeInstruction";
import type { Organization } from "@/domain/entity/organization";
import type { FileStorage } from "./adapter-interface/fileStorage";
import type {
  EmployeeHireRecord,
  EmployeeRosterEntry,
  EmployeeRosterRepository,
} from "./adapter-interface/repository/employeeRosterRepository";
import type { OrganizationRepository } from "./adapter-interface/repository/organizationRepository";
import type { TenantBenefitRepository } from "./adapter-interface/repository/tenantBenefitRepository";
import type { UserRepository } from "./adapter-interface/repository/userRepository";
import {
  employeeContractEnd,
  employeeContractList,
  employeeWorkExpiredDelete,
} from "./employeeContractUseCase";
import {
  employeeHire,
  freeEmployeeNameOf,
  occupationOfferList,
} from "./employeeHireUseCase";
import {
  employeeInstructionGet,
  employeeInstructionUpdate,
} from "./employeeInstructionUseCase";
import type { EmployeeRosterDependencies } from "./employeeRosterDependencies";
import { employeeCardList, employeeDetailGet } from "./employeeScreenUseCase";
import { employeeWorkExportGet } from "./employeeWorkExportUseCase";

const orgs: Organization[] = [
  {
    id: "own",
    tenantId: "tenant-a",
    name: "Own",
    code: "own",
    parentOrganizationId: null,
  },
  {
    id: "child",
    tenantId: "tenant-a",
    name: "Child",
    code: "child",
    parentOrganizationId: "own",
  },
  {
    id: "viewable",
    tenantId: "tenant-a",
    name: "Viewable",
    code: "viewable",
    parentOrganizationId: null,
  },
  {
    id: "unrelated",
    tenantId: "tenant-a",
    name: "Unrelated",
    code: "unrelated",
    parentOrganizationId: null,
  },
];
const actor = (
  permission: Actor["permissions"][number] | null,
  owner = false,
): Actor => ({
  id: owner ? "owner" : "user",
  name: "User",
  email: "user@example.test",
  tenantId: "tenant-a",
  tenantName: "Tenant A",
  isSuperAdmin: false,
  isOwner: owner,
  permissions: permission ? [permission] : [],
});
const superAdmin: Actor = {
  ...actor(null),
  id: "super",
  tenantId: null,
  tenantName: null,
  isSuperAdmin: true,
};
const employee = (id: string): Employee => ({
  id,
  tenantId: "tenant-a",
  name: `Employee ${id}`,
  occupationId: "occupation-a",
  photoKey: null,
  createdAt: "2026-12-01T00:00:00.000Z",
});
const contract = (
  id: string,
  employeeId: string,
  endedAt: string | null = null,
): EmployeeContract => ({
  id,
  tenantId: "tenant-a",
  employeeId,
  monthlySalaryYen: 140000,
  startedAt: "2026-12-01T00:00:00.000Z",
  endedAt,
});

class FakeRoster implements EmployeeRosterRepository {
  entries: EmployeeRosterEntry[] = [
    {
      employee: employee("e-own"),
      contract: contract("c-own", "e-own"),
      organizationIds: ["own"],
    },
    {
      employee: employee("e-child"),
      contract: contract("c-child", "e-child"),
      organizationIds: ["child"],
    },
    {
      employee: employee("e-viewable"),
      contract: contract("c-viewable", "e-viewable"),
      organizationIds: ["viewable"],
    },
    {
      employee: employee("e-unrelated"),
      contract: contract("c-unrelated", "e-unrelated"),
      organizationIds: ["unrelated"],
    },
  ];
  instructions: EmployeeInstruction[] = [];
  invoices: EmployeeContractInvoice[] = [];
  deleted: string[] = [];
  ended: Array<{ tenantId: string; contractId: string; endedAt: string }> = [];
  hired: EmployeeHireRecord[] = [];
  tasks: Array<{
    id: string;
    employeeId: string;
    organizationId: string;
    title: string;
    status:
      | "waiting"
      | "working"
      | "held"
      | "delivered"
      | "completed"
      | "canceled";
    heldReason: string | null;
    position: number;
    estimatedFinishAt: string | null;
  }> = [];
  results: Array<{
    taskId: string;
    version: number;
    body: string;
    status: string;
  }> = [];
  async listEntries(tenantId: string) {
    return this.entries.filter((e) => e.employee.tenantId === tenantId);
  }
  async findEntry(tenantId: string, employeeId: string) {
    return (
      (await this.listEntries(tenantId)).find(
        (e) => e.employee.id === employeeId,
      ) ?? null
    );
  }
  async findEntryByContractId(tenantId: string, contractId: string) {
    return (
      (await this.listEntries(tenantId)).find(
        (e) => e.contract.id === contractId,
      ) ?? null
    );
  }
  async listOccupations() {
    return [
      {
        id: "occupation-a",
        name: "Analyst",
        monthlySalaryYen: 140000,
        employeeCost: null,
      },
      {
        id: "accounting",
        name: "経理",
        monthlySalaryYen: 150000,
        employeeCost: null,
      },
      {
        id: "seed-engineer",
        name: "Engineer",
        monthlySalaryYen: 160000,
        employeeCost: null,
      },
    ];
  }
  async listTasks(_tenantId: string, employeeIds: string[]) {
    return this.tasks.filter((task) => employeeIds.includes(task.employeeId));
  }
  async listResults(_tenantId: string, taskIds: string[]) {
    return this.results.filter((result) => taskIds.includes(result.taskId));
  }
  async listSteps() {
    return [];
  }
  async listRuns() {
    return [];
  }
  async hire(records: EmployeeHireRecord[]) {
    this.hired.push(...records);
  }
  async updateEmployee() {}
  async listInstructions(_tenantId: string, employeeId: string) {
    return this.instructions.filter((i) => i.employeeId === employeeId);
  }
  async addInstruction(instruction: EmployeeInstruction) {
    this.instructions.push(instruction);
  }
  async listInvoices(tenantId: string) {
    return this.invoices.filter((i) => i.tenantId === tenantId);
  }
  async endContract(tenantId: string, contractId: string, endedAt: string) {
    this.ended.push({ tenantId, contractId, endedAt });
  }
  async listContractsEndedBefore() {
    return this.entries
      .filter((e) => e.contract.endedAt)
      .map((e) => e.contract);
  }
  async deleteEmployeeWork(_tenantId: string, employeeId: string) {
    this.deleted.push(employeeId);
  }
}
class FakeOrganizations implements OrganizationRepository {
  async list(tenantId: string) {
    return orgs.filter((o) => o.tenantId === tenantId);
  }
  async findById(tenantId: string, id: string) {
    return (await this.list(tenantId)).find((o) => o.id === id) ?? null;
  }
  async findByCode(tenantId: string, code: string) {
    return (await this.list(tenantId)).find((o) => o.code === code) ?? null;
  }
  async create() {}
  async update() {}
  async delete() {}
}
const deps = (
  roster: FakeRoster,
  now = new Date("2026-12-30T00:00:00.000Z"),
): EmployeeRosterDependencies & {
  tenantBenefits: Pick<TenantBenefitRepository, "findTenantBudget">;
} => ({
  employeeRoster: roster,
  tenantBenefits: { findTenantBudget: async () => null },
  organizations: new FakeOrganizations(),
  users: {
    organizationIds: async () => ["own"],
    viewableOrganizationIds: async () => ["viewable"],
  } as Pick<UserRepository, "organizationIds" | "viewableOrganizationIds">,
  files: { put: async () => undefined, get: async () => null } as FileStorage,
  now: () => now,
});

for (const [label, permission] of [
  ["view", "task_view"],
  ["hire", "employment_contract_management"],
  ["contracts", "employment_contract_management"],
  ["instructions", "employee_management"],
] as const) {
  const invoke = (subject: Actor) =>
    label === "view"
      ? employeeCardList(deps(new FakeRoster()), subject)
      : label === "hire"
        ? occupationOfferList(deps(new FakeRoster()), subject)
        : label === "contracts"
          ? employeeContractList(deps(new FakeRoster()), subject)
          : employeeInstructionGet(deps(new FakeRoster()), subject, "e-own");
  it(`${label} allows Owner and the role permission, but denies the role without it`, async () => {
    await expect(invoke(actor(null, true))).resolves.toBeDefined();
    await expect(invoke(actor(permission))).resolves.toBeDefined();
    await expect(
      invoke(
        actor(permission === "task_view" ? "employee_management" : "task_view"),
      ),
    ).rejects.toMatchObject({ kind: "forbidden" });
  });
}

describe("employee roster use cases", () => {
  it("offers catalog occupations only", async () => {
    const result = await occupationOfferList(
      deps(new FakeRoster()),
      actor("employment_contract_management"),
    );

    expect(result.occupations.map((occupation) => occupation.id)).toEqual([
      "accounting",
    ]);
  });

  it("exports visible passed and delivered work while active, ending, or retrievable", async () => {
    const roster = new FakeRoster();
    roster.entries[1].contract.endedAt = "2026-12-31T15:00:00.000Z";
    roster.entries[2].contract.endedAt = "2026-11-30T15:00:00.000Z";
    roster.tasks = [
      {
        id: "task-own",
        employeeId: "e-own",
        organizationId: "own",
        title: "Own task",
        status: "completed",
        heldReason: null,
        position: 1,
        estimatedFinishAt: null,
      },
      {
        id: "task-child",
        employeeId: "e-child",
        organizationId: "child",
        title: "Child task",
        status: "delivered",
        heldReason: null,
        position: 1,
        estimatedFinishAt: null,
      },
      {
        id: "task-viewable",
        employeeId: "e-viewable",
        organizationId: "viewable",
        title: "Viewable task",
        status: "working",
        heldReason: null,
        position: 1,
        estimatedFinishAt: null,
      },
      {
        id: "task-hidden",
        employeeId: "e-unrelated",
        organizationId: "unrelated",
        title: "Hidden task",
        status: "completed",
        heldReason: null,
        position: 1,
        estimatedFinishAt: null,
      },
    ];
    roster.results = [
      { taskId: "task-own", version: 1, body: "passed own", status: "passed" },
      { taskId: "task-own", version: 2, body: "draft own", status: "draft" },
      {
        taskId: "task-child",
        version: 1,
        body: "delivered child",
        status: "delivered",
      },
      {
        taskId: "task-viewable",
        version: 1,
        body: "failed viewable",
        status: "failed",
      },
      {
        taskId: "task-hidden",
        version: 1,
        body: "hidden passed",
        status: "passed",
      },
    ];

    await expect(
      employeeWorkExportGet(deps(roster), actor("task_view"), "e-own"),
    ).resolves.toEqual({
      employee: { id: "e-own", name: "Employee e-own" },
      tasks: [
        {
          id: "task-own",
          title: "Own task",
          status: "completed",
          results: [{ version: 1, body: "passed own" }],
        },
      ],
    });
    await expect(
      employeeWorkExportGet(deps(roster), actor("task_view"), "e-child"),
    ).resolves.toMatchObject({
      tasks: [{ id: "task-child", results: [{ body: "delivered child" }] }],
    });
    await expect(
      employeeWorkExportGet(deps(roster), actor("task_view"), "e-viewable"),
    ).resolves.toMatchObject({ tasks: [{ id: "task-viewable", results: [] }] });
    await expect(
      employeeWorkExportGet(
        deps(roster),
        actor("employee_management"),
        "e-own",
      ),
    ).rejects.toMatchObject({ kind: "forbidden" });

    roster.entries[0].contract.endedAt = "2026-11-29T15:00:00.000Z";
    await expect(
      employeeWorkExportGet(deps(roster), actor("task_view"), "e-own"),
    ).rejects.toMatchObject({ kind: "not_found" });
  });

  it("filters own, child and viewable departments, omits unrelated, and never leaks another tenant", async () => {
    const roster = new FakeRoster();
    roster.entries.push({
      employee: { ...employee("e-other"), tenantId: "tenant-b" },
      contract: { ...contract("c-other", "e-other"), tenantId: "tenant-b" },
      organizationIds: ["other-company"],
    });
    const result = await employeeCardList(deps(roster), actor("task_view"));
    expect(result.items.map((item) => item.id)).toEqual([
      "e-own",
      "e-child",
      "e-viewable",
    ]);
    expect(result.items).toMatchObject([
      { id: "e-own", departments: [{ id: "own", name: "Own" }] },
      { id: "e-child", departments: [{ id: "child", name: "Child" }] },
      {
        id: "e-viewable",
        departments: [{ id: "viewable", name: "Viewable" }],
      },
    ]);
    await expect(
      employeeDetailGet(deps(roster), actor("task_view"), "e-unrelated"),
    ).rejects.toMatchObject({ kind: "not_found" });
    await expect(
      employeeDetailGet(deps(roster), actor("task_view"), "e-other"),
    ).rejects.toMatchObject({ kind: "not_found" });
    await expect(
      employeeInstructionGet(
        deps(roster),
        actor("employee_management"),
        "e-unrelated",
      ),
    ).rejects.toMatchObject({ kind: "not_found" });
    await expect(
      employeeInstructionUpdate(
        deps(roster),
        actor("employee_management"),
        "e-unrelated",
        { name: "Hidden", body: "x" },
      ),
    ).rejects.toMatchObject({ kind: "not_found" });
  });

  it("hires the requested count with sequential occupation names and an immediately active contract/invoice", async () => {
    const roster = new FakeRoster();
    const result = await employeeHire(
      deps(roster),
      actor("employment_contract_management"),
      { occupationId: "occupation-a", count: 2, organizationId: "own" },
    );
    expect(result).toHaveLength(2);
    expect(result.map((e) => e.name)).toEqual(["Analyst", "Analyst 2"]);
    expect(roster.hired).toHaveLength(2);
    expect(
      roster.hired.every(
        (r) =>
          r.contract.endedAt === null &&
          r.invoice.status === "unpaid" &&
          r.organizationId === "own",
      ),
    ).toBe(true);
    await expect(
      employeeHire(deps(roster), actor("employment_contract_management"), {
        occupationId: "unknown",
        count: 1,
        organizationId: "own",
      }),
    ).rejects.toMatchObject({ kind: "not_found" });
    await expect(
      employeeHire(deps(roster), actor("employment_contract_management"), {
        occupationId: "occupation-a",
        count: 21,
        organizationId: "own",
      }),
    ).rejects.toMatchObject({ kind: "invalid" });
  });

  it("versions changed instruction text, trims names, preserves old versions, and rejects retired employees", async () => {
    const roster = new FakeRoster();
    const first = await employeeInstructionUpdate(
      deps(roster),
      actor("employee_management"),
      "e-own",
      { name: "  New Name ", body: "v1" },
    );
    const same = await employeeInstructionUpdate(
      deps(roster),
      actor("employee_management"),
      "e-own",
      { name: "New Name", body: "v1" },
    );
    const second = await employeeInstructionUpdate(
      deps(roster),
      actor("employee_management"),
      "e-own",
      { name: "New Name", body: "v2" },
    );
    expect(first.versions.map((v) => v.version)).toEqual([1]);
    expect(same.versions.map((v) => v.version)).toEqual([1]);
    expect(second.versions.map((v) => v.version)).toEqual([2, 1]);
    await expect(
      employeeInstructionUpdate(
        deps(roster),
        actor("employee_management"),
        "e-own",
        { name: "", body: "x" },
      ),
    ).rejects.toMatchObject({ kind: "invalid" });
    roster.entries[0].contract.endedAt = "2026-12-01T00:00:00.000Z";
    await expect(
      employeeInstructionUpdate(
        deps(roster),
        actor("employee_management"),
        "e-own",
        { name: "Retired", body: "x" },
      ),
    ).rejects.toMatchObject({ kind: "invalid" });
  });

  it("ends a contract at month end idempotently and purges expired work independently", async () => {
    const roster = new FakeRoster();
    await employeeContractEnd(
      deps(roster),
      actor("employment_contract_management"),
      "c-own",
    );
    await employeeContractEnd(
      deps(roster),
      actor("employment_contract_management"),
      "c-own",
    );
    expect(roster.ended).toHaveLength(2);
    expect(roster.ended[0].endedAt).toBe("2026-12-31T15:00:00.000Z");
    for (const entry of roster.entries)
      entry.contract.endedAt = "2026-11-30T15:00:00.000Z";
    await employeeWorkExpiredDelete(deps(roster));
    expect(roster.deleted).toEqual(
      expect.arrayContaining(["e-own", "e-child", "e-viewable", "e-unrelated"]),
    );
  });

  it("keeps stored invoice amounts outside the benefit months and halves the target inside them", async () => {
    const roster = new FakeRoster();
    const target = roster.entries[0];
    target.contract = contract("c-target", target.employee.id, null);
    target.contract.startedAt = "2026-11-01T00:00:00.000Z";
    roster.invoices.push(
      {
        id: "i-dec",
        tenantId: "tenant-a",
        employeeId: target.employee.id,
        month: "2026-12",
        amountYen: 120000,
        status: "unpaid",
        issuedAt: "2026-12-01T00:00:00.000Z",
      },
      {
        id: "i-jan",
        tenantId: "tenant-a",
        employeeId: target.employee.id,
        month: "2027-01",
        amountYen: 110000,
        status: "unpaid",
        issuedAt: "2027-01-01T00:00:00.000Z",
      },
    );
    const result = await employeeContractList(
      {
        ...deps(roster, new Date("2027-01-15T00:00:00.000Z")),
        tenantBenefits: {
          findTenantBudget: async () => ({
            tenantId: "tenant-a",
            monthlyCapYen: 72000,
            benefitProgram: "venueHalfMonthly" as const,
            startMonth: "2026-12",
            endMonth: "2026-12",
            benefitEmployeeId: target.employee.id,
          }),
        },
      },
      actor("employment_contract_management"),
    );
    expect(result.items[0].invoices).toEqual([
      { month: "2027-01", amountYen: 110000, status: "unpaid" },
      { month: "2026-12", amountYen: 70000, status: "unpaid" },
      { month: "2026-11", amountYen: 140000, status: "unpaid" },
    ]);
  });

  it("bills the benefit target at half on the contract screen only inside the benefit months", async () => {
    const roster = new FakeRoster();
    const target = roster.entries[0];
    target.contract = contract("c-target", target.employee.id, null);
    target.contract.monthlySalaryYen = 120000;
    target.contract.startedAt = "2026-12-01T00:00:00.000Z";
    const benefitDeps = {
      ...deps(roster, new Date("2027-01-15T00:00:00.000Z")),
      tenantBenefits: {
        findTenantBudget: async () => ({
          tenantId: "tenant-a",
          monthlyCapYen: 72000,
          benefitProgram: "venueHalfMonthly" as const,
          startMonth: "2026-12",
          endMonth: "2027-02",
          benefitEmployeeId: target.employee.id,
        }),
      },
    };
    const result = await employeeContractList(
      benefitDeps,
      actor("employment_contract_management"),
    );
    expect(result.items[0].invoices).toEqual([
      { month: "2027-01", amountYen: 60000, status: "unpaid" },
      { month: "2026-12", amountYen: 60000, status: "unpaid" },
    ]);
  });

  it("keeps contract billing visible, including expired contracts and retrieval period", async () => {
    const roster = new FakeRoster();
    roster.entries[0].contract = contract(
      "c-own",
      "e-own",
      "2026-11-30T15:00:00.000Z",
    );
    roster.entries[0].contract.startedAt = "2026-11-01T00:00:00.000Z";
    roster.invoices.push({
      id: "i",
      tenantId: "tenant-a",
      employeeId: "e-own",
      month: "2026-11",
      amountYen: 140000,
      status: "paid",
      issuedAt: "2026-11-01T00:00:00.000Z",
    });
    const result = await employeeContractList(
      deps(roster),
      actor("employment_contract_management"),
    );
    expect(result.items[0].state).toBe("retrievable");
    expect(result.items[0].invoices[0]).toMatchObject({
      month: "2026-11",
      status: "paid",
    });
    const expired = await employeeContractList(
      deps(roster, new Date("2027-01-15T00:00:00.000Z")),
      actor("employment_contract_management"),
    );
    expect(expired.items[0].state).toBe("expired");
    await expect(
      employeeCardList(
        deps(roster, new Date("2027-01-15T00:00:00.000Z")),
        actor("task_view"),
      ),
    ).resolves.toMatchObject({
      items: [{ id: "e-child" }, { id: "e-viewable" }],
    });
  });

  it("does not grant SuperAdmin cross-tenant employee access", async () => {
    await expect(
      employeeCardList(deps(new FakeRoster()), superAdmin),
    ).rejects.toMatchObject({ kind: "forbidden" });
  });
});

describe("freeEmployeeNameOf", () => {
  it.each([
    { taken: [], expected: "Analyst" },
    { taken: ["Analyst", "Employee e-own"], expected: "Analyst 2" },
    { taken: ["Analyst", "Analyst 2"], expected: "Analyst 3" },
    { taken: ["Analyst 3"], expected: "Analyst" },
  ])("names a hire given taken names $taken", ({ taken, expected }) => {
    expect(freeEmployeeNameOf("Analyst", new Set(taken))).toBe(expected);
  });
});
