import type { Meta, StoryObj } from "@storybook/react-vite";

import { EmployeeDetailView } from "./EmployeeDetailView";
import { storyDetail } from "./storyEmployees";

const meta = {
  title: "EmployeeDetailView",
  component: EmployeeDetailView,
} satisfies Meta<typeof EmployeeDetailView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  args: {
    detail: storyDetail,
    now: new Date("2026-12-30T01:36:00.000Z"),
    canRequest: true,
    canManage: true,
  },
};
