import type { Meta, StoryObj } from "@storybook/react-vite";

import { TaskSearchBox } from "./TaskSearchBox";

const meta = {
  title: "TaskSearchBox",
  component: TaskSearchBox,
  args: { query: "", onChange: () => {} },
} satisfies Meta<typeof TaskSearchBox>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const Filled: Story = { args: { query: "不具合" } };
