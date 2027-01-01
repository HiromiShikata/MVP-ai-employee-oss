import { JSDOM } from "jsdom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const resources = vi.hoisted(() => new Map<string, unknown>());
const apiRequest = vi.hoisted(() => vi.fn());
const reload = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("./shared/adapter/repository/useResource", () => ({
  useResource: (path: string | null) => ({
    data: path ? (resources.get(path) ?? null) : null,
    error: null,
    reload,
  }),
}));
vi.mock("./shared/adapter/repository/apiClient", async (importOriginal) => ({
  ...(await importOriginal()),
  apiRequest,
}));

const dom = new JSDOM("<!doctype html><html><body></body></html>", {
  url: "http://localhost/",
});
Object.assign(globalThis, {
  window: dom.window,
  document: dom.window.document,
  HTMLElement: dom.window.HTMLElement,
  Node: dom.window.Node,
  Event: dom.window.Event,
  FormData: dom.window.FormData,
  getComputedStyle: dom.window.getComputedStyle,
});
Object.defineProperty(globalThis, "navigator", {
  configurable: true,
  value: dom.window.navigator,
});
const { cleanup, fireEvent, render, screen } = await import(
  "@testing-library/react"
);

import { App } from "./App";
import { OperatorConsultationPage } from "./operatorConsultation";
import { OperatorCostPage } from "./operatorCost";
import { OperatorOccupationPage } from "./operatorOccupation";
import { ApiError } from "./shared/adapter/repository/apiClient";
import type { Actor } from "./shared/domain/types";
import { TenantListPage } from "./tenant";

const admin = {
  id: "operator",
  name: "高橋健一",
  email: "operator@example.test",
  tenantId: null,
  tenantName: null,
  isSuperAdmin: true,
  isOwner: false,
  permissions: [],
} as unknown as Actor;
const tenantUser = {
  ...admin,
  tenantId: "tenant",
  tenantName: "星川工房株式会社",
  isSuperAdmin: false,
  isOwner: true,
} as unknown as Actor;

beforeEach(() => {
  resources.clear();
  apiRequest.mockReset();
  reload.mockClear();
  window.history.replaceState(null, "", "/");
});
afterEach(() => cleanup());

describe("operator screens", () => {
  it("shows consultation waiting items, selected detail, reason, and answer controls", () => {
    resources.set("/api/operator/consultations", {
      items: [
        {
          id: "consultation-1",
          tenantName: "星川工房株式会社",
          occupationName: "経理",
          taskTitle: "請求書を確認",
          reason: "decisionNeeded",
          createdAt: new Date().toISOString(),
        },
      ],
    });
    resources.set("/api/operator/consultations/consultation-1", {
      id: "consultation-1",
      tenantName: "星川工房株式会社",
      occupationName: "経理",
      taskTitle: "請求書を確認",
      reason: "decisionNeeded",
      createdAt: new Date().toISOString(),
      status: "open",
      answerAvailable: true,
      messages: [
        {
          id: "message-1",
          author: "employee",
          body: "判断が必要です",
          createdAt: new Date().toISOString(),
        },
      ],
    });
    render(<OperatorConsultationPage consultationId="consultation-1" />);
    expect(
      screen.getByRole("heading", { name: "社員からの相談" }),
    ).toBeTruthy();
    expect(screen.getByText("1件")).toBeTruthy();
    expect(screen.getByText("理由：判断が必要")).toBeTruthy();
    expect(screen.getByLabelText("メッセージ")).toBeTruthy();
    expect(screen.getByRole("button", { name: "送信" })).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "この方針で進める" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "お客様に相談する" }),
    ).toBeTruthy();
  });

  it("keeps both progress decisions enabled and never shows a disconnected message", () => {
    resources.set("/api/operator/consultations", { items: [] });
    resources.set("/api/operator/consultations/consultation-1", {
      id: "consultation-1",
      tenantName: "星川工房株式会社",
      occupationName: "経理",
      taskTitle: "請求書を確認",
      reason: null,
      createdAt: new Date().toISOString(),
      status: "open",
      answerAvailable: false,
      messages: [],
    });
    render(<OperatorConsultationPage consultationId="consultation-1" />);
    expect(screen.queryByText("進め方の決定は未接続")).toBeNull();
    expect(
      (
        screen.getByRole("button", {
          name: "この方針で進める",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false);
    expect(
      (
        screen.getByRole("button", {
          name: "お客様に相談する",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false);
  });

  it("shows tenant caps read-only and keeps operator answers enabled", () => {
    resources.set("/api/operator/consultations", { items: [] });
    resources.set("/api/operator/consultations/consultation-1", {
      id: "consultation-1",
      tenantName: "星川工房株式会社",
      occupationName: "経理",
      taskTitle: "請求書を確認",
      reason: null,
      createdAt: new Date().toISOString(),
      status: "open",
      answerAvailable: false,
      messages: [],
    });
    render(<OperatorConsultationPage consultationId="consultation-1" />);
    expect(
      (screen.getByRole("button", { name: "送信" }) as HTMLButtonElement)
        .disabled,
    ).toBe(false);
    expect(
      (
        screen.getByRole("button", {
          name: "この方針で進める",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false);
    expect(
      (
        screen.getByRole("button", {
          name: "お客様に相談する",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false);
    cleanup();

    resources.set("/api/operator/costs", {
      month: "2026-12",
      employees: [],
      tenants: [
        {
          tenantId: "tenant",
          tenantName: "星川工房株式会社",
          costYen: 0,
          monthlyCapYen: 72000,
        },
      ],
      benefitDeficitTotalYen: 1800000,
      notices: [
        {
          kind: "benefitDeficitReached",
          body: "特典の赤字の合計が基準に達しました",
        },
      ],
    });
    render(<OperatorCostPage />);
    expect(
      (
        screen.getByLabelText(
          "星川工房株式会社の上限（円）",
        ) as HTMLInputElement
      ).disabled,
    ).toBe(true);
    expect(screen.queryByRole("button", { name: "保存" })).toBeNull();
  });

  it("sends an operator message and creates a two-option customer question", () => {
    resources.set("/api/operator/consultations", { items: [] });
    resources.set("/api/operator/consultations/consultation-1", {
      id: "consultation-1",
      tenantName: "星川工房株式会社",
      occupationName: "経理",
      taskTitle: "請求書を確認",
      reason: null,
      createdAt: new Date().toISOString(),
      status: "open",
      answerAvailable: true,
      messages: [],
    });
    render(<OperatorConsultationPage consultationId="consultation-1" />);
    fireEvent.change(screen.getByLabelText("メッセージ"), {
      target: { value: "返事" },
    });
    fireEvent.click(screen.getByRole("button", { name: "送信" }));
    expect(apiRequest).toHaveBeenCalledWith(
      "POST",
      "/api/operator/consultations/consultation-1/messages",
      { body: "返事" },
    );
    fireEvent.click(screen.getByRole("button", { name: "お客様に相談する" }));
    expect(screen.getByLabelText("質問")).toBeTruthy();
    expect(screen.getByLabelText("選択肢1")).toBeTruthy();
    expect(screen.getByLabelText("起きること1")).toBeTruthy();
    expect(screen.getByLabelText("選択肢2")).toBeTruthy();
    expect(screen.getByLabelText("起きること2")).toBeTruthy();
    expect(screen.getByRole("button", { name: "送る" })).toBeTruthy();
  });

  it("renders occupations and costs with the contract labels and privacy rule", async () => {
    resources.set("/api/operator/occupations", {
      items: [
        {
          id: "occupation",
          name: "経理",
          monthlySalaryYen: 280000,
          taskTypes: [
            { id: "task-type", name: "請求書確認", checks: ["金額"] },
          ],
        },
      ],
    });
    render(<OperatorOccupationPage />);
    expect(screen.getByRole("heading", { name: "役割と月給" })).toBeTruthy();
    expect(screen.getByLabelText("役割")).toBeTruthy();
    expect(screen.getByLabelText("月給（円）")).toBeTruthy();
    expect(screen.getByLabelText("仕事の種類")).toBeTruthy();
    expect(screen.getByLabelText("検査")).toBeTruthy();
    cleanup();
    resources.set("/api/operator/costs", {
      month: "2026-12",
      employees: [
        {
          employeeId: "employee",
          employeeName: "高橋健一",
          tenantId: "tenant",
          tenantName: "星川工房株式会社",
          occupationName: "経理",
          costYen: 82000,
          monthlySalaryYen: 110000,
          ratio: 0.82,
          overThreshold: true,
          causeTasks: [
            {
              taskId: "task",
              taskTypeName: "請求書確認",
              title: null,
              createdAt: "2027-01-02T09:30:00.000Z",
              costYen: 82000,
            },
          ],
        },
      ],
      tenants: [
        {
          tenantId: "tenant",
          tenantName: "星川工房株式会社",
          costYen: 82000,
          monthlyCapYen: 72000,
        },
      ],
      benefitDeficitTotalYen: 1800000,
      notices: [
        {
          kind: "benefitDeficitReached",
          body: "特典の赤字の合計が基準に達しました",
        },
      ],
    });
    render(<OperatorCostPage />);
    expect(screen.getByRole("heading", { name: "費用" })).toBeTruthy();
    expect(screen.getByText("82%")).toBeTruthy();
    expect(screen.getByText("7割超")).toBeTruthy();
    expect(screen.getByText("請求書確認")).toBeTruthy();
    expect(screen.getByText("知らせ")).toBeTruthy();
    expect(screen.getByText("特典の赤字の合計が基準に達しました")).toBeTruthy();
    expect(screen.getByText("1,800,000円")).toBeTruthy();
    const salary = screen.getByLabelText(
      "高橋健一の月給（円）",
    ) as HTMLInputElement;
    expect(salary.value).toBe("110000");
    fireEvent.change(salary, { target: { value: "200000" } });
    fireEvent.click(screen.getByRole("button", { name: "月給を直す" }));
    expect(apiRequest).toHaveBeenCalledWith(
      "PUT",
      "/api/operator/employees/employee/monthly-salary",
      { monthlySalaryYen: 200000 },
    );
    await vi.waitFor(() => expect(reload).toHaveBeenCalled());
    expect(screen.getByLabelText("星川工房株式会社の上限（円）")).toBeTruthy();
    expect(
      (
        screen.getByLabelText(
          "星川工房株式会社の上限（円）",
        ) as HTMLInputElement
      ).value,
    ).toBe("72,000円");
  });

  it("saves the selected AI from each employee cost row and reloads the report", async () => {
    resources.set("/api/operator/costs", {
      month: "2026-12",
      employees: [
        {
          employeeId: "employee",
          employeeName: "高橋健一",
          tenantId: "tenant",
          tenantName: "星川工房株式会社",
          occupationName: "経理",
          costYen: 82000,
          monthlySalaryYen: 110000,
          ratio: 0.82,
          overThreshold: true,
          aiModel: "gpt-6-luna",
          causeTasks: [],
        },
      ],
      tenants: [],
      benefitDeficitTotalYen: 0,
      notices: [],
    });
    render(<OperatorCostPage />);

    const select = screen.getByLabelText(
      "高橋健一の使う AI",
    ) as HTMLSelectElement;
    expect(select.value).toBe("gpt-6-luna");
    expect(screen.getByRole("option", { name: "自動" })).toBeTruthy();
    expect(screen.getByRole("option", { name: "gpt-6.1-terra" })).toBeTruthy();
    fireEvent.change(select, { target: { value: "claude-sonnet-5.6" } });

    expect(apiRequest).toHaveBeenCalledWith(
      "PUT",
      "/api/operator/employees/employee/ai-model",
      { aiModel: "claude-sonnet-5.6" },
    );
    await vi.waitFor(() => expect(reload).toHaveBeenCalled());
  });

  it("only routes operator screens to SuperAdmin and moves tenant screens under operator paths", async () => {
    apiRequest.mockImplementation(async (method: string, path: string) =>
      method === "GET" && path === "/api/auth/session" ? admin : null,
    );
    window.history.replaceState(null, "", "/operator/consultations");
    render(<App />);
    expect(
      await screen.findByRole("heading", { name: "社員からの相談" }),
    ).toBeTruthy();
    cleanup();
    apiRequest.mockImplementation(async (method: string, path: string) =>
      method === "GET" && path === "/api/auth/session" ? tenantUser : null,
    );
    window.history.replaceState(null, "", "/operator/consultations");
    render(<App />);
    expect(
      screen.queryByRole("heading", { name: "社員からの相談" }),
    ).toBeNull();
    cleanup();
    apiRequest.mockImplementation(async (method: string, path: string) =>
      method === "GET" && path === "/api/auth/session" ? admin : null,
    );
    window.history.replaceState(null, "", "/operator/tenants");
    render(<App />);
    expect(await screen.findByRole("heading", { name: "会社" })).toBeTruthy();
  });

  it("lets the operator select a benefit start month and the target employee, then applies it per tenant", async () => {
    resources.set("/api/admin/tenants", {
      items: [
        {
          id: "tenant",
          name: "星川工房株式会社",
          status: "active",
          userCount: 1,
          createdAt: new Date().toISOString(),
        },
      ],
    });
    resources.set("/api/operator/tenants/tenant/benefit", {
      benefit: null,
      employees: [
        { id: "employee-1", name: "オープン系エンジニア 1" },
        { id: "employee-2", name: "カスタマーサポート 1" },
      ],
    });
    render(<TenantListPage />);
    expect(await screen.findByText("星川工房株式会社")).toBeTruthy();
    const startMonth = screen.getByLabelText("星川工房株式会社の特典開始月");
    fireEvent.change(startMonth, { target: { value: "2027-01" } });
    const target = screen.getByLabelText("星川工房株式会社の特典の対象 AI社員");
    expect((target as HTMLSelectElement).value).toBe("employee-1");
    fireEvent.change(target, { target: { value: "employee-2" } });
    fireEvent.click(screen.getByRole("button", { name: "特典を付ける" }));
    await vi.waitFor(() =>
      expect(apiRequest).toHaveBeenCalledWith(
        "PUT",
        "/api/operator/tenants/tenant/benefit",
        { startMonth: "2027-01", employeeId: "employee-2" },
      ),
    );
  });

  it("shows the server benefit period immediately and clears an earlier failure", async () => {
    resources.set("/api/admin/tenants", {
      items: [
        {
          id: "tenant",
          name: "星川工房株式会社",
          status: "active",
          userCount: 1,
          createdAt: new Date().toISOString(),
        },
      ],
    });
    resources.set("/api/operator/tenants/tenant/benefit", {
      benefit: null,
    });
    apiRequest
      .mockRejectedValueOnce(new ApiError(409, "cap"))
      .mockImplementationOnce(async () => {
        const response = {
          benefit: {
            startMonth: "2027-02",
            endMonth: "2027-07",
            monthlyCapYen: 72000,
          },
        };
        resources.set("/api/operator/tenants/tenant/benefit", response);
        return response;
      });
    render(<TenantListPage />);
    await screen.findByText("星川工房株式会社");
    const startMonth = screen.getByLabelText("星川工房株式会社の特典開始月");
    fireEvent.change(startMonth, { target: { value: "2027-01" } });
    fireEvent.click(screen.getByRole("button", { name: "特典を付ける" }));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "特典を付けられる会社は 10 社までです",
    );
    fireEvent.change(startMonth, { target: { value: "2027-02" } });
    fireEvent.click(screen.getByRole("button", { name: "特典を付ける" }));
    await vi.waitFor(() =>
      expect(screen.getByText("適用中：2027-02〜2027-07")).toBeTruthy(),
    );
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows the benefit cap message when the server rejects the tenth tenant", async () => {
    resources.set("/api/admin/tenants", {
      items: [
        {
          id: "tenant",
          name: "星川工房株式会社",
          status: "active",
          userCount: 1,
          createdAt: new Date().toISOString(),
        },
      ],
    });
    resources.set("/api/operator/tenants/tenant/benefit", {
      benefit: null,
    });
    apiRequest.mockRejectedValue(new ApiError(409, "cap"));
    render(<TenantListPage />);
    await screen.findByText("星川工房株式会社");
    fireEvent.change(screen.getByLabelText("星川工房株式会社の特典開始月"), {
      target: { value: "2027-01" },
    });
    fireEvent.click(screen.getByRole("button", { name: "特典を付ける" }));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "特典を付けられる会社は 10 社までです",
    );
  });
});
