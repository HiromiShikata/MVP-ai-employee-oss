import type { OperatorCostView } from "../../domain/cost";

export const storyCostReport: OperatorCostView = {
  month: "2026-12",
  tenantCapAvailable: true,
  employees: [
    {
      employeeId: "accounting",
      employeeName: "高橋健一",
      tenantId: "demo-tenant",
      tenantName: "星川工房株式会社",
      occupationName: "経理",
      costYen: 82000,
      monthlySalaryYen: 110000,
      aiModel: "gpt-6-luna",
      ratio: 0.82,
      overThreshold: true,
      causeTasks: [
        {
          taskId: "invoice",
          taskTypeName: "請求書確認",
          title: "12 月分の請求書を注文と突き合わせる",
          createdAt: "2027-01-02T09:30:00.000Z",
          costYen: 52000,
        },
        {
          taskId: "expense",
          taskTypeName: "経費の仕訳",
          title: null,
          createdAt: "2027-01-03T09:30:00.000Z",
          costYen: 18000,
        },
      ],
    },
    {
      employeeId: "engineer",
      employeeName: "高橋健一",
      tenantId: "demo-tenant",
      tenantName: "星川工房株式会社",
      occupationName: "オープン系エンジニア",
      costYen: 45000,
      monthlySalaryYen: 280000,
      aiModel: null,
      ratio: 0.15,
      overThreshold: false,
      causeTasks: [],
    },
  ],
  tenants: [
    {
      tenantId: "demo-tenant",
      tenantName: "星川工房株式会社",
      costYen: 127000,
      monthlyCapYen: 72000,
    },
  ],
  benefitDeficitTotalYen: 12000,
  notices: [],
};
