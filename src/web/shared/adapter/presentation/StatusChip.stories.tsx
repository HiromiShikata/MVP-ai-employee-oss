import type { Meta, StoryObj } from "@storybook/react-vite";

import { StatusChip } from "./StatusChip";

const meta = {
  title: "StatusChip",
  component: StatusChip,
} satisfies Meta<typeof StatusChip>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Working: Story = { args: { tone: "working", label: "作業中" } };
export const Consulting: Story = {
  args: { tone: "consulting", label: "相談中" },
};
export const Stopped: Story = { args: { tone: "stopped", label: "停止中" } };
export const Delivered: Story = {
  args: { tone: "delivered", label: "納品済み" },
};
export const Neutral: Story = { args: { tone: "neutral", label: "待機中" } };
