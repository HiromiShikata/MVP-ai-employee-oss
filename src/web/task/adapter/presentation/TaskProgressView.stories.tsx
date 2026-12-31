import type { Meta, StoryObj } from "@storybook/react-vite";

import { TaskProgressView } from "./TaskProgressView";

const steps = [
  {
    id: "step-1",
    position: 1,
    instruction: "不具合を再現して原因を調べる",
    state: "done" as const,
  },
  {
    id: "step-2",
    position: 2,
    instruction: "並び順を直して検査を足す",
    state: "current" as const,
  },
  {
    id: "step-3",
    position: 3,
    instruction: "画面で確かめて成果を届ける",
    state: "waiting" as const,
  },
];

const meta = {
  title: "TaskProgressView",
  component: TaskProgressView,
  args: {
    asOf: "",
    onAsOfChange: () => {},
    progress: { steps, remainingMinutes: 120, result: null },
  },
} satisfies Meta<typeof TaskProgressView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const PastMoment: Story = {
  args: {
    asOf: "2026-12-30T10:00",
    progress: { steps, remainingMinutes: null, result: null },
  },
};
export const NoSteps: Story = {
  args: { progress: { steps: [], remainingMinutes: null, result: null } },
};
