import type { OperatorOccupation } from "../../domain/occupation";

export const storyOccupations: OperatorOccupation[] = [
  {
    id: "accounting",
    name: "経理",
    monthlySalaryYen: 110000,
    taskTypes: [
      {
        id: "invoice-check",
        name: "請求書確認",
        checks: ["金額が注文と一致する", "振込期限が記載されている"],
      },
      { id: "expense", name: "経費の仕訳", checks: ["勘定科目がある"] },
    ],
  },
  {
    id: "engineer",
    name: "オープン系エンジニア",
    monthlySalaryYen: 280000,
    taskTypes: [],
  },
];
