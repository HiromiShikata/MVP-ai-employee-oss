import type { Meta, StoryObj } from "@storybook/react-vite";

import { EmployeeTimeline } from "./EmployeeTimeline";
import { storyOverview } from "./storyEmployees";

const meta = {
  title: "EmployeeTimeline",
  component: EmployeeTimeline,
} satisfies Meta<typeof EmployeeTimeline>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { args: { rows: storyOverview.timeline } };
