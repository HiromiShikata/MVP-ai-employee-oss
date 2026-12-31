import type { Meta, StoryObj } from "@storybook/react-vite";

import { EmployeeStateTag } from "./EmployeeStateTag";

const meta = {
  title: "EmployeeStateTag",
  component: EmployeeStateTag,
} satisfies Meta<typeof EmployeeStateTag>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Working: Story = { args: { state: "working" } };
export const Consulting: Story = { args: { state: "consulting" } };
export const Held: Story = { args: { state: "held" } };
export const Idle: Story = { args: { state: "idle" } };
export const Retired: Story = { args: { state: "retired" } };
