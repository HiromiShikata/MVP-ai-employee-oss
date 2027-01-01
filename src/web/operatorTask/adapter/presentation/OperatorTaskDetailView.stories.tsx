import type { Meta, StoryObj } from "@storybook/react-vite";

import { OperatorTaskDetailView } from "./OperatorTaskDetailView";

const meta = {
  title: "OperatorTaskDetailView",
  component: OperatorTaskDetailView,
} satisfies Meta<typeof OperatorTaskDetailView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    task: {
      taskId: "task-1",
      tenantName: "星川工房株式会社",
      employeeName: "AI 花子",
      taskTypeName: "請求書確認",
      title: "請求書を確認する",
      createdAt: "2027-01-02T09:30:00.000Z",
      costYen: 12345,
      consulted: true,
    },
  },
};
