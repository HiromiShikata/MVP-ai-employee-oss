import { JSDOM } from "jsdom";
import { afterEach, describe, expect, it, vi } from "vitest";

const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  url: "http://localhost/",
});
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
  Event: dom.window.Event,
  File: dom.window.File,
  FormData: dom.window.FormData,
  getComputedStyle: dom.window.getComputedStyle,
});
Object.defineProperty(globalThis, "navigator", {
  configurable: true,
  value: dom.window.navigator,
});
const { cleanup, fireEvent, render, screen, within } = await import(
  "@testing-library/react"
);

import { EmployeeContractList } from "./contract/adapter/presentation/EmployeeContractList";
import type { EmployeeContractView } from "./contract/domain/types";
import { EmployeeHireView } from "./employee/adapter/presentation/EmployeeHireView";
import { EmployeeInstructionForm } from "./employee/adapter/presentation/EmployeeInstructionForm";

const employeeCost = {
  monthlyPayYen: 322800,
  bonusYen: 78517,
  socialInsuranceYen: 63162,
  welfareYen: 24750,
  seatAndToolsYen: 99949,
  recruitingYen: 46820,
  monthlyWorkHours: 160,
};

const hireOffers = {
  occupations: [
    {
      id: "designer",
      name: "デザイナー",
      monthlySalaryYen: 120000,
      employeeCost,
      taskTypes: [],
    },
    {
      id: "writer",
      name: "ライター",
      monthlySalaryYen: 80000,
      employeeCost,
      taskTypes: [],
    },
  ],
  organizations: [
    { id: "design", name: "デザイン部" },
    { id: "sales", name: "営業部" },
  ],
};

afterEach(() => cleanup());

describe("employee hiring, instruction, and contract interactions", () => {
  it("shows occupation salaries and employee cost, then submits hiring choices", () => {
    const onHire = vi.fn();
    render(
      <EmployeeHireView offers={hireOffers} pending={false} onHire={onHire} />,
    );

    expect(screen.getByText("12万円")).toBeTruthy();
    expect(screen.getByText("8万円")).toBeTruthy();
    expect(screen.getAllByText("社員 月63.6万円")).toHaveLength(2);

    fireEvent.click(screen.getAllByRole("button", { name: "採用する" })[0]);
    fireEvent.change(screen.getByLabelText("人数"), {
      target: { value: "2" },
    });
    fireEvent.change(screen.getByLabelText("受ける部署"), {
      target: { value: "sales" },
    });
    fireEvent.click(screen.getByRole("button", { name: "月24万円で決定" }));

    expect(onHire).toHaveBeenCalledWith({
      occupationId: "designer",
      count: 2,
      organizationId: "sales",
    });
  });

  it("shows task types and their checks only for occupations that have task types", () => {
    render(
      <EmployeeHireView
        offers={{
          ...hireOffers,
          occupations: [
            {
              ...hireOffers.occupations[0],
              taskTypes: [
                {
                  id: "task-type-design",
                  name: "画面を作る",
                  checks: ["画面を確認する", "動作を確認する"],
                },
              ],
            },
            hireOffers.occupations[1],
          ],
        }}
        pending={false}
        onHire={() => undefined}
      />,
    );

    expect(screen.getAllByRole("heading", { name: "仕事の種類" })).toHaveLength(
      1,
    );
    expect(screen.getByText("画面を作る")).toBeTruthy();
    expect(screen.getByText("画面を確認する")).toBeTruthy();
    expect(screen.getByText("動作を確認する")).toBeTruthy();
  });

  it("shows a past instruction version and saves the latest instruction", () => {
    const onSave = vi.fn();
    render(
      <EmployeeInstructionForm
        view={{
          employee: { id: "employee-1", name: "花子", photoKey: null },
          versions: [
            {
              id: "version-2",
              version: 2,
              body: "最新の担当内容",
              createdAt: "2026-01-02T00:00:00Z",
            },
            {
              id: "version-1",
              version: 1,
              body: "過去の担当内容",
              createdAt: "2026-01-01T00:00:00Z",
            },
          ],
        }}
        figure="default"
        pending={false}
        onSave={onSave}
        onPhotoSelect={() => undefined}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /^版 1/ }));
    expect(screen.getByText("過去の担当内容")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /^版 2/ }));
    fireEvent.click(screen.getByRole("button", { name: "保存" }));
    expect(onSave).toHaveBeenCalledWith({
      name: "花子",
      body: "最新の担当内容",
    });
  });

  it("confirms ending an active contract and hides ending actions while showing retrieval deadline", () => {
    const onEnd = vi.fn();
    const contracts: EmployeeContractView[] = [
      {
        contractId: "contract-active",
        employeeId: "employee-active",
        employeeName: "現役社員",
        occupationName: "デザイナー",
        monthlySalaryYen: 120000,
        startedAt: "2026-01-01T00:00:00Z",
        endedAt: null,
        state: "active",
        retrievableUntil: null,
        invoices: [],
      },
      {
        contractId: "contract-ending",
        employeeId: "employee-ending",
        employeeName: "終了予定社員",
        occupationName: "ライター",
        monthlySalaryYen: 80000,
        startedAt: "2026-01-01T00:00:00Z",
        endedAt: "2026-02-01T00:00:00Z",
        state: "ending",
        retrievableUntil: "2026-02-10T00:00:00Z",
        invoices: [],
      },
      {
        contractId: "contract-retrievable",
        employeeId: "employee-retrievable",
        employeeName: "取り出し可能社員",
        occupationName: "デザイナー",
        monthlySalaryYen: 120000,
        startedAt: "2026-01-01T00:00:00Z",
        endedAt: "2026-01-20T00:00:00Z",
        state: "retrievable",
        retrievableUntil: "2026-02-19T00:00:00Z",
        invoices: [],
      },
      {
        contractId: "contract-expired",
        employeeId: "employee-expired",
        employeeName: "期限切れ社員",
        occupationName: "ライター",
        monthlySalaryYen: 80000,
        startedAt: "2026-01-01T00:00:00Z",
        endedAt: "2025-12-01T00:00:00Z",
        state: "expired",
        retrievableUntil: "2025-12-31T00:00:00Z",
        invoices: [],
      },
    ];
    const { rerender } = render(
      <EmployeeContractList
        contracts={contracts}
        monthEnd="2026-02-01T00:00:00Z"
        pending={false}
        onEnd={onEnd}
        canRetrieve={true}
      />,
    );

    const activeItem = screen
      .getByRole("link", { name: "現役社員" })
      .closest("li");
    if (!activeItem) throw new Error("Expected active contract item");
    fireEvent.click(within(activeItem).getByRole("button", { name: "やめる" }));
    expect(onEnd).not.toHaveBeenCalled();
    fireEvent.click(within(activeItem).getByRole("button", { name: "やめる" }));
    expect(onEnd).toHaveBeenCalledWith("contract-active");

    const endingItem = screen
      .getByRole("link", { name: "終了予定社員" })
      .closest("li");
    if (!endingItem) throw new Error("Expected ending contract item");
    expect(
      within(endingItem).queryByRole("button", { name: "やめる" }),
    ).toBeNull();
    expect(within(endingItem).getByText("2026/2/9")).toBeTruthy();
    expect(
      within(endingItem)
        .getByRole("link", { name: "仕事と成果を取り出す" })
        .getAttribute("href"),
    ).toBe("/api/employees/employee-ending/work");

    const retrievableItem = screen
      .getByRole("link", { name: "取り出し可能社員" })
      .closest("li");
    if (!retrievableItem) throw new Error("Expected retrievable contract item");
    expect(
      within(retrievableItem)
        .getByRole("link", { name: "仕事と成果を取り出す" })
        .getAttribute("href"),
    ).toBe("/api/employees/employee-retrievable/work");

    const expiredItem = screen.getByText("期限切れ社員").closest("li");
    if (!expiredItem) throw new Error("Expected expired contract item");
    expect(
      within(expiredItem).queryByRole("link", { name: "仕事と成果を取り出す" }),
    ).toBeNull();

    rerender(
      <EmployeeContractList
        contracts={contracts}
        monthEnd="2026-02-01T00:00:00Z"
        pending={false}
        onEnd={onEnd}
        canRetrieve={false}
      />,
    );
    expect(
      screen.queryAllByRole("link", { name: "仕事と成果を取り出す" }),
    ).toHaveLength(0);
  });
});
